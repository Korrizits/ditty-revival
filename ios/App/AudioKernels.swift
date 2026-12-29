import Accelerate
import Foundation
import JavaScriptCore

// JavaScriptCore on a phone runs the inner sample loops in an interpreter.
// Keep the score, model, phonemes, envelopes and mix settings in the shared
// engine. Only synchronous blocks of numeric work cross this private bridge.
enum AudioKernels {
    static func install(in js: JSContext) {
        installMix(in: js)
        installEffects(in: js)
        installInstrument(in: js)
        let dense: @convention(block) (JSValue, JSValue, JSValue, JSValue, Bool) -> Bool = {
            input, weights, bias, output, activate in
            guard let x = floats(input), let w = floats(weights), let b = floats(bias),
                  !b.isEmpty, !w.isEmpty, w.count % b.count == 0 else { return false }
            let width = w.count / b.count
            guard x.count % width == 0 else { return false }
            return write(output, count: x.count / width * b.count) { target in
                linear(x, w, b, activate, target)
            }
        }
        let pulse: @convention(block) (JSValue, JSValue, JSValue, JSValue, JSValue, JSValue, UInt32, JSValue) -> Bool = {
            pitches, amplitudes, phases, offsets, air, bands, seed, output in
            guard let hz = floats(pitches), !hz.isEmpty, let levels = floats(amplitudes),
                  let phase = doubles(phases), let bias = floats(offsets), bias.count == levels.count,
                  let hiss = floats(air), let centers = doubles(bands),
                  !centers.isEmpty, levels.count % hz.count == 0, hiss.count == hz.count * centers.count,
                  hz.allSatisfy({ $0.isFinite && $0 > 0 && $0 < 22050 }) else { return false }
            let order = levels.count / hz.count
            guard (1...96).contains(order), phase.count == order * order,
                  let setup = vDSP_create_fftsetupD(10, FFTRadix(kFFTRadix2)) else { return false }
            defer { vDSP_destroy_fftsetupD(setup) }
            return write(output, count: sample(hz.count)) { target in
                sing(hz, levels, phase, bias, order, target)
                noise(hiss, centers, seed, setup, target)
            }
        }
        js.setObject(dense, forKeyedSubscript: "__dittyDense" as NSString)
        js.setObject(pulse, forKeyedSubscript: "__dittyPulse" as NSString)
    }

    // JavaScriptCore only guarantees the address until the next API call.
    // Copy the inputs, then finish writing the result before reentering JS.
    static func buffer<T, R>(_ value: JSValue, _ type: JSTypedArrayType,
                             _ body: (UnsafeMutableBufferPointer<T>) -> R) -> R? {
        guard let ctx = value.context?.jsGlobalContextRef, let object = value.jsValueRef,
              JSValueGetTypedArrayType(ctx, object, nil) == type else { return nil }
        let count = JSObjectGetTypedArrayLength(ctx, object, nil)
        let offset = JSObjectGetTypedArrayByteOffset(ctx, object, nil)
        guard count > 0, count <= 20_000_000, offset % MemoryLayout<T>.stride == 0,
              let raw = JSObjectGetTypedArrayBytesPtr(ctx, object, nil) else { return nil }
        let start = raw.advanced(by: offset).assumingMemoryBound(to: T.self)
        return body(UnsafeMutableBufferPointer(start: start, count: count))
    }

    static func floats(_ value: JSValue) -> [Float]? {
        buffer(value, kJSTypedArrayTypeFloat32Array) { Array($0) }
    }

    static func doubles(_ value: JSValue) -> [Double]? {
        buffer(value, kJSTypedArrayTypeFloat64Array) { Array($0) }
    }

    static func write(_ value: JSValue, count: Int, _ body: (UnsafeMutableBufferPointer<Float>) -> Void) -> Bool {
        buffer(value, kJSTypedArrayTypeFloat32Array) { (target: UnsafeMutableBufferPointer<Float>) in
            guard target.count == count else { return false }
            body(target)
            return true
        } ?? false
    }

    // Match the network's Float32 store after each product. Added products
    // round once, even in the first (sparse) layer of one-hot phone codes.
    static func linear(_ x: [Float], _ weights: [Float], _ bias: [Float], _ activate: Bool,
                       _ out: UnsafeMutableBufferPointer<Float>) {
        let cols = bias.count, rows = weights.count / bias.count
        for frame in 0..<(x.count / rows) {
            let start = frame * cols
            for j in 0..<cols { out[start+j] = bias[j] }
            for k in 0..<rows {
                let v = x[frame*rows+k]
                if v == 0 { continue }
                let base = k * cols
                for j in 0..<cols {
                    out[start+j] = out[start+j].addingProduct(v, weights[base+j])
                }
            }
            if activate {
                for j in start..<(start+cols) where out[j] < 0 { out[j] = Float(Double(out[j]) * 0.07) }
            }
        }
    }

    // 200 frames per second at 44,100 samples per second. Never accumulate
    // the fractional hop, especially on the long vowel at the end of a clip.
    static func sample(_ frame: Int) -> Int { (frame * 441 + 1) / 2 }
    private static let tau = 2 * Double.pi

    private static func sing(_ pitch: [Float], _ levels: [Float], _ phases: [Double],
                             _ bias: [Float], _ order: Int,
                             _ out: UnsafeMutableBufferPointer<Float>) {
        var logs = [Double](repeating: 0, count: order)
        var current = [Double](repeating: 0, count: order * 2), next = current
        func pulse(_ f: Int, _ result: inout [Double]) {
            let start = f * order
            for j in 0..<order { logs[j] = log(max(0.0001, Double(levels[start+j]))) }
            for j in 0..<order {
                var angle = 0.0
                for k in 0..<order { angle += phases[j*order+k] * logs[k] }
                angle += Double(bias[start+j])
                let fade = min(1, max(0, (18500 - Double(pitch[f]) * Double(j+1)) / 1900))
                let scale = sqrt(2.0) * Double(levels[start+j]) * fade
                result[2*j] = scale * cos(angle)
                result[2*j+1] = scale * sin(angle)
            }
        }
        pulse(0, &current)
        var phase = 0.0
        for f in pitch.indices {
            let ahead = min(f+1, pitch.count-1)
            pulse(ahead, &next)
            let start = sample(f), stop = sample(f+1)
            let hz = Double(pitch[f]), delta = Double(pitch[ahead]) - hz
            let count = Int(min(Double(order), 18500 / min(hz, Double(pitch[ahead]))))
            for i in start..<stop {
                let u = Double(i-start) / Double(stop-start)
                let c = cos(phase), s = sin(phase)
                var re = c, im = s, y = 0.0
                for k in 0..<count {
                    let j = 2*k
                    let a = current[j] + u * (next[j] - current[j])
                    let b = current[j+1] + u * (next[j+1] - current[j+1])
                    y += re*a - im*b
                    (re, im) = (re*c - im*s, im*c + re*s)
                }
                out[i] = Float(y)
                phase += (hz + delta*u) * tau / 44100
                if phase >= tau { phase -= tau }
            }
            swap(&current, &next)
        }
    }

    // Match the seeded complex spectrum in pulse.js. Accelerate's complex
    // inverse transform is unnormalized, so divide each grain by its length.
    private static func noise(_ levels: [Float], _ bands: [Double], _ seed: UInt32, _ setup: FFTSetupD,
                              _ out: UnsafeMutableBufferPointer<Float>) {
        let size = 1024, n = bands.count
        var state: UInt32 = seed == 0 ? 1 : seed
        func random() -> Double {
            state ^= state << 13
            state ^= state >> 17
            state ^= state << 5
            return Double(state) / 2147483648 - 1
        }
        let edges = [75] + bands + [17500]
        let gain = sqrt(3.0 * 1024 * 44100 / 400)
        let window = (0..<size).map { 0.5 - 0.5 * cos(tau * Double($0) / Double(size-1)) }
        var wave = [Float](repeating: 0, count: out.count+size), power = wave
        var real = [Double](repeating: 0, count: size), imag = real
        var envelope = [Double](repeating: 0, count: n+2)
        real.withUnsafeMutableBufferPointer { re in
            imag.withUnsafeMutableBufferPointer { im in
                var split = DSPDoubleSplitComplex(realp: re.baseAddress!, imagp: im.baseAddress!)
                for f in 0..<(levels.count/n) {
                    let center = sample(f)
                    for k in 0..<n { envelope[k+1] = Double(levels[f*n+k]) }
                    var j = 0
                    re[0] = 0
                    im[0] = 0
                    re[size/2] = 0
                    im[size/2] = 0
                    for k in 1..<(size/2) {
                        let hz = Double(k) * 44100 / Double(size)
                        var a = 0.0, b = 0.0
                        if hz > edges[0] && hz < edges[n+1] {
                            while j < n && edges[j+1] < hz { j += 1 }
                            let u = (hz - edges[j]) / (edges[j+1] - edges[j])
                            let amplitude = gain * (envelope[j] + (envelope[j+1] - envelope[j]) * u)
                            a = amplitude * random()
                            b = amplitude * random()
                        }
                        re[k] = a
                        im[k] = b
                        re[size-k] = a
                        im[size-k] = -b
                    }
                    vDSP_fft_zipD(setup, &split, 1, 10, FFTDirection(FFT_INVERSE))
                    for k in 0..<size {
                        wave[center+k] = Float(Double(wave[center+k]) + re[k] * window[k] / Double(size))
                        power[center+k] = Float(Double(power[center+k]) + window[k] * window[k])
                    }
                }
            }
        }
        for i in out.indices {
            let j = i + size/2
            out[i] = Float(Double(out[i]) + Double(wave[j]) / sqrt(max(0.001, Double(power[j]))))
        }
    }
}
