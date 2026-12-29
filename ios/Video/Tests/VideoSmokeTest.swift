#if DEBUG
import AVFoundation
import Foundation
import ImageIO
import UniformTypeIdentifiers

// Entirely local fixture. Generate two solid GIF frames and silent PCM,
// then inspect the encoded tracks and pixels without starting a player.
enum VideoSmokeTest {
    private struct Failure: LocalizedError {
        let errorDescription: String?
        init(_ message: String) { errorDescription = message }
    }

    @MainActor
    static func run() async throws -> String {
        let options = Data(#"{"type":"image/gif","zoom":"1.5","x":"1","y":"0"}"#.utf8)
        let loop = try await prepareLoop(background: makeGIF(), optionsJSON: options)
        defer { try? FileManager.default.removeItem(at: loop) }
        let media = AVURLAsset(url: loop)
        let sound = try await media.loadTracks(withMediaType: .audio)
        let duration = try await media.load(.duration)
        guard sound.isEmpty, abs(duration.seconds - 0.4) < 0.01 else { throw Failure("Invalid silent loop") }

        let timing = Data("""
        {"title":"Test video","text":"hey","id":"14","words":[{"word":"hey","startTime":0,"endTime":0.68}],
         "tags":{"artist":"Local singer","title":"Test video","comment":"Test credit"},
         "credit":"voice: Local singer","spb":0.5,"mood":"happy","duration":1.2}
        """.utf8)
        var progress = 0.0
        let result = try await exportVideo(
            wav: silence(), timingJSON: timing, optionsJSON: Data(#"{"type":"video/mp4"}"#.utf8),
            background: Data(contentsOf: loop), progress: { progress = $0 })
        defer { try? FileManager.default.removeItem(at: result) }
        guard progress == 1 else { throw Failure("Missing completion callback") }
        return try await verify(result)
    }

    private static func verify(_ url: URL) async throws -> String {
        let asset = AVURLAsset(url: url)
        guard let audio = try await asset.loadTracks(withMediaType: .audio).first,
              let video = try await asset.loadTracks(withMediaType: .video).first
        else { throw Failure("Missing soundtrack or picture") }
        let (size, fps, formats) = try await video.load(.naturalSize, .nominalFrameRate, .formatDescriptions)
        let (sound, range) = try await audio.load(.formatDescriptions, .timeRange)
        guard size == CGSize(width: 480, height: 480), abs(fps - 30) < 0.1,
              formats.first?.mediaSubType == .h264,
              let format = sound.first, format.mediaSubType == .mpeg4AAC,
              format.audioStreamBasicDescription?.mSampleRate == 44100,
              abs(range.duration.seconds - 1.2) < 0.01 else { throw Failure("Unexpected track format") }
        let bytes = try Data(contentsOf: url)
        for tag in ["Test video", "Local singer", "Test credit"] {
            guard bytes.range(of: Data(tag.utf8)) != nil else { throw Failure("Missing tag \(tag)") }
        }

        let reader = try AVAssetReader(asset: asset)
        let output = AVAssetReaderTrackOutput(track: video, outputSettings: [
            kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA,
        ])
        reader.add(output)
        guard reader.startReading() else { throw reader.error ?? Failure("Could not decode MP4") }
        var count = 0
        while let sample = output.copyNextSampleBuffer() {
            guard let buffer = sample.imageBuffer else { throw Failure("Empty video frame") }
            if [3, 9, 15, 30].contains(count) { try verifyPixels(buffer, frame: count) }
            count += 1
        }
        guard reader.status == .completed, count == 36 else { throw Failure("Expected 36 frames, got \(count)") }
        return "36 frames, 480×480 H.264 at 30 fps, 44.1 kHz AAC, GIF loop, lyrics, end card and singer credit"
    }

    private static func verifyPixels(_ buffer: CVPixelBuffer, frame: Int) throws {
        CVPixelBufferLockBaseAddress(buffer, .readOnly)
        defer { CVPixelBufferUnlockBaseAddress(buffer, .readOnly) }
        let stride = CVPixelBufferGetBytesPerRow(buffer)
        guard let data = CVPixelBufferGetBaseAddress(buffer)?.assumingMemoryBound(to: UInt8.self)
        else { throw Failure("Unreadable video frame") }
        let sample = 12 * stride + 12 * 4
        let red = data[sample + 2], blue = data[sample]
        if frame < 30 && (frame == 9 ? blue <= red : red <= blue) {
            throw Failure("Background out of sync at frame \(frame)")
        }
        var ink = 0
        for y in 100..<380 {
            for x in 60..<420 {
                if data[y * stride + 4 * x + 1] > 220 { ink += 1 }
            }
        }
        if ink < 100 { throw Failure("Missing text at frame \(frame)") }
    }

    private static func makeGIF() throws -> Data {
        let bytes = NSMutableData()
        guard let target = CGImageDestinationCreateWithData(bytes, UTType.gif.identifier as CFString, 2, nil),
              let canvas = CGContext(data: nil, width: 32, height: 24, bitsPerComponent: 8, bytesPerRow: 0,
                                     space: CGColorSpaceCreateDeviceRGB(),
                                     bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)
        else { throw Failure("Could not start GIF") }
        for r: CGFloat in [1, 0] {
            canvas.setFillColor(red: r, green: 0, blue: 1 - r, alpha: 1)
            canvas.fill(CGRect(x: 0, y: 0, width: 32, height: 24))
            guard let image = canvas.makeImage() else { throw Failure("Could not draw GIF") }
            let timing = [kCGImagePropertyGIFDictionary: [kCGImagePropertyGIFDelayTime: 0.2]]
            CGImageDestinationAddImage(target, image, timing as CFDictionary)
        }
        guard CGImageDestinationFinalize(target) else { throw Failure("Could not finish GIF") }
        return bytes as Data
    }

    private static func silence() -> Data {
        let length = 52920 * 2 // 1.2 seconds, 44.1 kHz mono PCM16
        var data = Data()
        func write(_ number: Int, _ width: Int = 4) {
            for n in 0..<width { data.append(UInt8(truncatingIfNeeded: number >> (8 * n))) }
        }
        data.append(contentsOf: "RIFF".utf8)
        write(36 + length)
        data.append(contentsOf: "WAVEfmt ".utf8)
        write(16)
        write(1, 2)
        write(1, 2)
        write(44100)
        write(88200)
        write(2, 2)
        write(16, 2)
        data.append(contentsOf: "data".utf8)
        write(length)
        data.append(Data(count: length))
        return data
    }
}
#endif
