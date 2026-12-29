import Foundation
import JavaScriptCore

extension AudioKernels {
    static func installEffects(in js: JSContext) {
        let section: @convention(block) (JSValue, Int32, Bool, JSValue) -> Bool = { samples, length, wide, params in
            guard var state = doubles(params), state.count == 10, state[3] != 0 else { return false }
            let ok: Bool?
            if wide {
                ok = buffer(samples, kJSTypedArrayTypeFloat64Array) { (target: UnsafeMutableBufferPointer<Double>) in
                    filter(target, Int(length), &state)
                }
            } else {
                ok = buffer(samples, kJSTypedArrayTypeFloat32Array) { (target: UnsafeMutableBufferPointer<Float>) in
                    filter(target, Int(length), &state)
                }
            }
            guard ok == true else { return false }
            return buffer(params, kJSTypedArrayTypeFloat64Array) { (p: UnsafeMutableBufferPointer<Double>) in
                guard p.count == 10 else { return false }
                for i in 6..<10 { p[i] = state[i] }
                return true
            } ?? false
        }
        let room: @convention(block) (JSValue, Double, JSValue) -> Bool = { samples, mix, delays in
            guard let d = doubles(delays), d.count == 6, d.allSatisfy({ $0 >= 1 && $0 <= 16384 }) else {
                return false
            }
            return buffer(samples, kJSTypedArrayTypeFloat32Array) { (out: UnsafeMutableBufferPointer<Float>) in
                reverb(out, mix, d.map(Int.init))
                return true
            } ?? false
        }
        let hall: @convention(block) (JSValue, JSValue, JSValue, JSValue, JSValue, Double, Double) -> Bool = {
            samples, sizes, gain, input, polarity, damping, diffusion in
            guard let lengths = doubles(sizes), lengths.count == 12,
                  lengths.allSatisfy({ $0 >= 1 && $0 <= 16384 && $0.rounded() == $0 }),
                  let feedback = doubles(gain), feedback.count == 8,
                  let level = doubles(input), level.count == 8,
                  let signs = doubles(polarity), signs.count == 8,
                  (0...1).contains(damping), (0...1).contains(diffusion) else { return false }
            return buffer(samples, kJSTypedArrayTypeFloat64Array) { (x: UnsafeMutableBufferPointer<Double>) in
                hallReturn(x, lengths.map(Int.init), feedback, level, signs, damping, diffusion)
                return true
            } ?? false
        }
        let limiter: @convention(block) (JSValue, Int32, Double, Double) -> Bool = { samples, look, ceiling, release in
            guard (1...44100).contains(look), ceiling > 0, (0...1).contains(release) else { return false }
            return buffer(samples, kJSTypedArrayTypeFloat32Array) { (out: UnsafeMutableBufferPointer<Float>) in
                guard out.count <= 2_000_000 else { return false }
                limit(out, Int(look), ceiling, release)
                return true
            } ?? false
        }
        let base64: @convention(block) (JSValue) -> String? = { wav in
            buffer(wav, kJSTypedArrayTypeUint8Array) { (bytes: UnsafeMutableBufferPointer<UInt8>) in
                Data(bytes: bytes.baseAddress!, count: bytes.count).base64EncodedString()
            }
        }
        js.setObject(section, forKeyedSubscript: "__dittySection" as NSString)
        js.setObject(room, forKeyedSubscript: "__dittyRoom" as NSString)
        js.setObject(hall, forKeyedSubscript: "__dittyHall" as NSString)
        js.setObject(limiter, forKeyedSubscript: "__dittyLimit" as NSString)
        js.setObject(base64, forKeyedSubscript: "__dittyWAV" as NSString)
    }

    // The shared biquad computes coefficients and provides the current
    // history. Retain double precision between successive 4096-frame blocks.
    private static func filter<T: BinaryFloatingPoint>(_ samples: UnsafeMutableBufferPointer<T>,
                                                        _ count: Int, _ p: inout [Double]) -> Bool {
        guard (0...samples.count).contains(count) else { return false }
        let b0 = p[0], b1 = p[1], b2 = p[2], a0 = p[3], a1 = p[4], a2 = p[5]
        var x1 = p[6], x2 = p[7], y1 = p[8], y2 = p[9]
        for i in 0..<count {
            let x = Double(samples[i])
            let y = (b0*x + b1*x1 + b2*x2 - a1*y1 - a2*y2) / a0
            samples[i] = T(y)
            (x2,x1,y2,y1) = (x1,x,y1,y)
        }
        (p[6],p[7],p[8],p[9]) = (x1,x2,y1,y2)
        return true
    }

    // Match hall.js, including Float rounding in each delay line. Process
    // the four independent allpasses in sequence on the prefiltered signal.
    private static func hallReturn(_ samples: UnsafeMutableBufferPointer<Double>, _ lengths: [Int],
                                   _ gains: [Double], _ levels: [Double], _ signs: [Double],
                                   _ damping: Double, _ diffusion: Double) {
        for length in lengths.prefix(4) {
            var line = [Float](repeating: 0, count: length)
            var at = 0
            for i in samples.indices {
                let y = Double(line[at]) - diffusion * samples[i]
                line[at] = Float(samples[i] + diffusion * y)
                samples[i] = y
                at += 1
                if at == length { at = 0 }
            }
        }

        // Pack the eight feedback lines together. Read the entire vector
        // before writing any of its reflected values back into the lines.
        var start = [Int](), end = [Int]()
        for length in lengths.suffix(8) {
            start.append(end.last ?? 0)
            end.append((end.last ?? 0) + length)
        }
        var delays = [Float](repeating: 0, count: end[7])
        var cursor = start
        var echo = [Double](repeating: 0, count: 8)
        for i in samples.indices {
            var sum = 0.0, wet = 0.0
            for k in 0..<8 {
                let x = Double(delays[cursor[k]])
                echo[k] = x + (echo[k] - x) * damping
                sum += echo[k]
                wet += x * signs[k]
            }
            for k in 0..<8 {
                delays[cursor[k]] = Float(samples[i] * levels[k] + gains[k] * (sum * 0.25 - echo[k]))
                cursor[k] += 1
                if cursor[k] == end[k] { cursor[k] = start[k] }
            }
            samples[i] = wet
        }
    }

    // Process the four damped combs one at a time before the two allpasses.
    // Keep a Float delay line and a Double accumulator like vocalfx.js.
    private static func reverb(_ samples: UnsafeMutableBufferPointer<Float>, _ mix: Double, _ delays: [Int]) {
        var wet = [Double](repeating: 0, count: samples.count)
        for length in delays.prefix(4) {
            var line = [Float](repeating: 0, count: length)
            var index = 0, low = 0.0
            for i in samples.indices {
                let y = Double(line[index])
                low = y*0.6 + low*0.4
                line[index] = Float(Double(samples[i]) + low*0.72)
                wet[i] += y*0.25
                index += 1
                if index == length { index = 0 }
            }
        }
        for length in delays.suffix(2) {
            var line = [Float](repeating: 0, count: length)
            var index = 0
            for i in samples.indices {
                let y = Double(line[index])
                line[index] = Float(wet[i] + y*0.5)
                wet[i] = y - wet[i]*0.5
                index += 1
                if index == length { index = 0 }
            }
        }
        for i in samples.indices {
            samples[i] = Float(Double(samples[i]) * (1-mix) + wet[i]*mix*2)
        }
    }

    // The portable limiter uses a sliding minimum followed by a boxcar
    // average. Write the prefix sum directly to avoid a second gain buffer.
    private static func limit(_ samples: UnsafeMutableBufferPointer<Float>, _ look: Int,
                              _ ceiling: Double, _ release: Double) {
        let n = samples.count
        var need = [Float](repeating: 1, count: n)
        for i in 0..<n {
            let peak = abs(Double(samples[i]))
            if peak > ceiling { need[i] = Float(ceiling/peak) }
        }
        var queue = [Int32](repeating: 0, count: n), head = 0, tail = 0, next = 0
        var sum = [Double](repeating: 0, count: n+1)
        for i in 0..<n {
            let upper = min(n-1, i+look)
            while next <= upper {
                while tail > head && need[Int(queue[tail-1])] >= need[next] { tail -= 1 }
                queue[tail] = Int32(next)
                tail += 1
                next += 1
            }
            while Int(queue[head]) < i-look { head += 1 }
            sum[i+1] = sum[i] + Double(need[Int(queue[head])])
        }
        var gain = 1.0
        for i in 0..<n {
            let a = max(0, i-look), b = min(n, i+look+1)
            let smooth = (sum[b]-sum[a]) / Double(b-a)
            gain = smooth < gain ? smooth : gain + (smooth-gain)*release
            samples[i] = Float(Double(samples[i]) * min(gain, Double(need[i])))
        }
    }
}
