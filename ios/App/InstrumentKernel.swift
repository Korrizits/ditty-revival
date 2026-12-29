import Foundation
import JavaScriptCore

extension AudioKernels {
    // soundfont.js still chooses the sample, key, velocity, articulation,
    // loop, choke and envelope parameters. Render all notes in a part with
    // one borrow of the instrument data. Never copy the SoundFont per note.
    static func installInstrument(in js: JSContext) {
        let instrument: @convention(block) (JSValue, JSValue, JSValue, Int32) -> Bool = {
            data, events, output, count in
            guard count > 0, count <= 2_000_000, let params = doubles(events),
                  params.count % 38 == 0, params.allSatisfy(\.isFinite) else { return false }
            var mix = [Float](repeating: 0, count: Int(count))
            let rendered = buffer(data, kJSTypedArrayTypeInt16Array) { (source: UnsafeMutableBufferPointer<Int16>) in
                for offset in stride(from: 0, to: params.count, by: 38) {
                    let p = Array(params[offset..<(offset+38)])
                    guard play(p, source, &mix) else { return false }
                }
                return true
            }
            guard rendered == true else { return false }
            return write(output, count: mix.count) { target in
                mix.withUnsafeBufferPointer { target.baseAddress!.update(from: $0.baseAddress!, count: $0.count) }
            }
        }
        js.setObject(instrument, forKeyedSubscript: "__dittyInstrument" as NSString)
    }

    // Volume decay and release are measured per 100 dB. The modulation
    // envelope uses a linear sustain instead, and can move both pitch and cutoff.
    private static func play(_ p: [Double], _ data: UnsafeMutableBufferPointer<Int16>,
                             _ dst: inout [Float]) -> Bool {
        guard abs(p[0]) <= 2_000_000, p[1] >= 0, p[1] < Double(data.count-2),
              p[2] <= Double(data.count), p[12] > 0, p[13] == 16 else { return false }
        let at = Int(p[0]), end = p[2], loopStart = p[3], loopEnd = p[4], mode = p[5]
        let loops = (mode == 1 || mode == 3) && loopEnd > loopStart+1
        if loops && (loopStart < 0 || loopEnd > Double(data.count-2)) { return false }
        let off = p[6], cents = p[7], base = p[8], gain = p[9], cutoff = p[10], q = p[11], rate = p[12]
        let block = 16
        func volume(_ i: Double) -> Double {
            if i >= off { return p[20] * pow(10.0, -(1000 * (i-off) / p[19]) / 200) }
            if i < p[14] { return 0 }
            if i < p[14]+p[15] { return (i-p[14])/p[15] }
            if i < p[14]+p[15]+p[16] { return 1 }
            let decay = 1000 * (i-p[14]-p[15]-p[16]) / p[17]
            return pow(10.0, -min(p[18],decay)/200)
        }
        func modulation(_ i: Double) -> Double {
            if i >= off { return max(0, p[27] - (i-off)/p[26]) }
            if i < p[21] { return 0 }
            if i < p[21]+p[22] { return (i-p[21])/p[22] }
            if i < p[21]+p[22]+p[23] { return 1 }
            return max(p[25], 1 - (i-p[21]-p[22]-p[23])/p[24])
        }
        func lfo(_ i: Double, _ delay: Double, _ frequency: Double) -> Double {
            if i < delay { return 0 }
            let phase = (i-delay)*frequency + 0.25
            return 4 * abs(phase - floor(phase) - 0.5) - 1
        }
        var position = p[1], amp = volume(0)
        let adjustedPitch = p[32] != 0 || p[33] != 0 || p[34] != 0
        let fixed = base * exp2(cents / 1200)
        var x1 = 0.0, x2 = 0.0, y1 = 0.0, y2 = 0.0
        var b0 = 1.0, b1 = 0.0, a1 = 0.0, a2 = 0.0, previous = -1.0
        for i in stride(from: 0, to: dst.count-at, by: block) {
            let time = Double(i)
            if time >= off && amp < 0.000016 { break }
            let m = p[32] != 0 || p[35] != 0 ? modulation(time) : 0
            let ml = p[33] != 0 || p[36] != 0 || p[37] != 0 ? lfo(time,p[28],p[29]) : 0
            var next = volume(Double(i+block))
            if p[37] != 0 { next *= pow(10.0, p[37] * ml / 200) }
            var step = fixed
            if adjustedPitch {
                let vibrato = p[34] * lfo(time,p[30],p[31])
                step = base * exp2((cents + p[32]*m + p[33]*ml + vibrato) / 1200)
            }
            guard step > 0, step < 4096 else { return false }
            if cutoff >= 0 {
                let fc = max(1500,min(13500,cutoff + p[35]*m + p[36]*ml))
                if fc != previous {
                    let w = 2 * Double.pi * min(8.176 * exp2(fc/1200), rate * 0.45) / rate
                    let c = cos(w), alpha = sin(w)/(2*q), a0 = 1+alpha
                    b0 = (1-c)/2/a0
                    b1 = (1-c)/a0
                    a1 = -2*c/a0
                    a2 = (1-alpha)/a0
                    previous = fc
                }
            }
            for j in 0..<min(block,dst.count-at-i) {
                let ip = Int(position)
                guard ip >= 0, ip+2 < data.count else { return false }
                let t = position - Double(ip)
                // Four point Hermite interpolation at the fractional cursor.
                let x = Double(data[ip]), right = Double(data[ip+1])
                let c = (right - (ip > 0 ? Double(data[ip-1]) : 0)) * 0.5
                let v = x-right, w = c+v
                let a = w + v + (Double(data[ip+2]) - x) * 0.5
                var sample = (((a*t-(w+a))*t+c)*t+x) / 32768
                if cutoff >= 0 {
                    let low = b0*sample + b1*x1 + b0*x2 - a1*y1 - a2*y2
                    (x2,x1,y2,y1) = (x1,sample,y1,low)
                    sample = low
                }
                let index = at+i+j
                if index >= 0 {
                    let level = amp + (next-amp)*Double(j)/Double(block)
                    dst[index] = Float(Double(dst[index]) + sample * gain * level)
                }
                position += step
                if loops && (mode == 1 || Double(i+j) < off) {
                    while position >= loopEnd { position -= loopEnd-loopStart }
                } else if position >= end-2 { return true }
            }
            amp = next
        }
        return true
    }
}
