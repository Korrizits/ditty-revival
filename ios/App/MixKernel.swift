import Foundation
import JavaScriptCore

extension AudioKernels {
    // Keep the envelope settings and the loudness gates in the shared
    // renderer. Only cross the bridge once per track or automation curve.
    static func installMix(in js: JSContext) {
        let sum: @convention(block) (JSValue, JSValue, Double, JSValue) -> Bool = {
            output, source, gain, modulation in
            guard let src = floats(source), gain.isFinite else { return false }
            let curve = modulation.isNull ? [] : floats(modulation)
            guard let curve else { return false }
            return buffer(output, kJSTypedArrayTypeFloat32Array) { (out: UnsafeMutableBufferPointer<Float>) in
                let n = min(out.count, src.count)
                if curve.isEmpty {
                    for i in 0..<n { out[i] = Float(Double(out[i]) + Double(src[i]) * gain) }
                } else {
                    guard curve.count >= n else { return false }
                    for i in 0..<n { out[i] = Float(Double(out[i]) + Double(src[i]) * gain * Double(curve[i])) }
                }
                return true
            } ?? false
        }
        let power: @convention(block) (JSValue, Int32, Bool) -> [Double]? = { samples, step, wide in
            guard (1...192000).contains(step) else { return nil }
            if wide {
                return buffer(samples, kJSTypedArrayTypeFloat64Array) { (x: UnsafeMutableBufferPointer<Double>) in
                    blockPower(x, Int(step))
                }
            }
            return buffer(samples, kJSTypedArrayTypeFloat32Array) { (x: UnsafeMutableBufferPointer<Float>) in
                blockPower(x, Int(step))
            }
        }
        let duck: @convention(block) (JSValue, JSValue, Double, Double, Double, Double) -> Bool = {
            backing, vocal, threshold, attack, release, depth in
            guard let lead = floats(vocal) else { return false }
            return buffer(backing, kJSTypedArrayTypeFloat32Array) { (x: UnsafeMutableBufferPointer<Float>) in
                var envelope = 0.0
                for i in x.indices {
                    let active = i < lead.count && abs(Double(lead[i])) > threshold
                    let level = active ? 1.0 : 0.0
                    let coeff = level > envelope ? attack : release
                    envelope = coeff * envelope + (1 - coeff) * level
                    x[i] = Float(Double(x[i]) * (1 - depth * envelope))
                }
                return true
            } ?? false
        }
        let automate: @convention(block) (JSValue, JSValue, Int32) -> Bool = { samples, values, step in
            guard let gain = doubles(values), !gain.isEmpty, step > 0 else { return false }
            return buffer(samples, kJSTypedArrayTypeFloat32Array) { (x: UnsafeMutableBufferPointer<Float>) in
                let last = Double(gain.count-1)
                for i in x.indices {
                    let t = max(0, min(last, Double(i) / Double(step) - 0.5))
                    let j = Int(t)
                    let amount = gain[j] + (gain[Int(ceil(t))] - gain[j]) * (t - Double(j))
                    x[i] = Float(Double(x[i]) * amount)
                }
                return true
            } ?? false
        }
        js.setObject(sum, forKeyedSubscript: "__dittySum" as NSString)
        js.setObject(power, forKeyedSubscript: "__dittyPower" as NSString)
        js.setObject(duck, forKeyedSubscript: "__dittyDuck" as NSString)
        js.setObject(automate, forKeyedSubscript: "__dittyGain" as NSString)
    }

    // Same order of accumulation as the portable mixer. Include only full
    // blocks, and keep the K-weighted mastering signal in double precision.
    private static func blockPower<T: BinaryFloatingPoint>(_ x: UnsafeMutableBufferPointer<T>,
                                                            _ step: Int) -> [Double] {
        var result = [Double](repeating: 0, count: x.count / step)
        for i in result.indices {
            var energy = 0.0
            for k in (i*step)..<((i+1)*step) {
                let value = Double(x[k])
                energy += value * value
            }
            result[i] = energy / Double(step)
        }
        return result
    }
}
