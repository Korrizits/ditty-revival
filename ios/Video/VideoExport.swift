import AVFoundation
import CoreImage
import Foundation
import WebKit

// The bridge supplies the exact preview take. Do not sing a second take or
// play either source through the phone's audio session while exporting.
@MainActor
func exportVideo(wav: Data, timingJSON: Data, optionsJSON: Data, background: Data?,
                 progress: @escaping @MainActor (Double) -> Void) async throws -> URL {
    let options = try JSONDecoder().decode([String: String].self, from: optionsJSON)
    var type = options["type"] ?? ""
    var media = background
    // The editor normally supplies the prepared loop. A direct export can
    // also include the source WebM, which needs the same local conversion.
    if type == "video/webm", let background {
        let file = try await prepareLoop(background: background, optionsJSON: optionsJSON)
        defer { try? FileManager.default.removeItem(at: file) }
        media = try Data(contentsOf: file, options: .mappedIfSafe)
        type = "video/mp4"
    }
    let canvas = VideoCanvas()
    let scene = try await canvas.prepare(timingJSON: timingJSON, options: options, hasBackground: media != nil)
    return try await VideoExport().encode(
        take: VideoTake(wav: wav, canvas: canvas, scene: scene), media: media,
        type: type, crop: VideoCrop([:]), progress: progress)
}

@MainActor
func prepareLoop(background: Data, optionsJSON: Data) async throws -> URL {
    let options = try JSONDecoder().decode([String: String].self, from: optionsJSON)
    let type = options["type"] ?? ""
    let crop = try VideoCrop(options)
    if type == "video/webm" {
        let clip = WebMClip()
        defer { clip.close() }
        do {
            let scene = try await clip.prepare(background, crop: crop)
            return try await VideoExport().encode(
                take: VideoTake(wav: nil, canvas: clip.canvas, scene: scene),
                media: nil, type: type, crop: crop, progress: { _ in })
        } catch is WKError {
            throw VideoError.badMedia
        }
    }
    return try await VideoExport().encode(
        take: nil, media: background, type: type, crop: crop, progress: { _ in })
}

private struct VideoTake {
    let wav: Data?
    let canvas: VideoCanvas
    let scene: VideoScene
}

// Own the readers and writer on a separate executor. Only drawing lyrics in
// WebKit and reporting progress need to cross back to the UI thread.
private actor VideoExport {
    func encode(take: VideoTake?, media: Data?, type: String, crop: VideoCrop,
                progress: @escaping @MainActor (Double) -> Void) async throws -> URL {
        let root = FileManager.default.temporaryDirectory
        let name = "ditty-" + UUID().uuidString
        let folder = root.appendingPathComponent(name, isDirectory: true)
        let file = root.appendingPathComponent(name + ".mp4")
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        defer { try? FileManager.default.removeItem(at: folder) }

        try Task.checkCancellation()
        var background: VideoBackground?
        if let media {
            background = try await VideoBackground.open(data: media, type: type, crop: crop, folder: folder)
        }
        let size: CGSize
        let duration: Double
        if let scene = take?.scene {
            size = scene.size
            duration = scene.duration
        } else if let background {
            size = crop.dimensions(of: try background.frame(at: 0))
            duration = background.duration
        } else {
            throw VideoError.badMedia
        }
        let fps = take?.scene.fps ?? 30
        let count = frameCount(seconds: duration, fps: fps)
        let writer = try AVAssetWriter(outputURL: file, fileType: .mp4)
        do {
            writer.shouldOptimizeForNetworkUse = true
            writer.metadata = metadata(take?.scene.tags ?? [:])
            let picture = try VideoTrack(writer, size, fps, matrix: take?.scene.matrix ?? [])
            var audio: Soundtrack?
            if let wav = take?.wav { audio = try await Soundtrack(writer, wav, folder) }
            guard writer.startWriting() else { throw writer.error ?? VideoError.failed }
            writer.startSession(atSourceTime: .zero)
            for index in 0..<count {
                try Task.checkCancellation()
                let png = try await take?.canvas.image(frame: index)
                try await waitForInput(writer) {
                    try audio?.pump()
                    return picture.input.isReadyForMoreMediaData
                }
                try autoreleasepool {
                    let pts = CMTime(value: Int64(index), timescale: Int32(fps))
                    let backdrop = try background.map { source in
                        // A trimmed loop can end between frame boundaries. Seek
                        // on the exact duration like the editor's preview clock.
                        let time = (pts.seconds + 1e-7).truncatingRemainder(dividingBy: source.duration)
                        return crop.fit(try source.frame(at: time), into: size)
                    }
                    try picture.append(png: png, over: backdrop, at: pts)
                }
                if index % 5 == 0 { await progress(Double(index) / Double(count)) }
            }
            picture.input.markAsFinished()
            if let audio {
                try await waitForInput(writer) {
                    try audio.pump()
                    return audio.finished
                }
            }
            // The last frame may be partial. Use the song's sample clock for
            // the end of the session rather than padding the audio to a beat.
            writer.endSession(atSourceTime: CMTime(seconds: duration, preferredTimescale: 44100))
            await writer.finishWriting()
            try Task.checkCancellation()
            guard writer.status == .completed else { throw writer.error ?? VideoError.failed }
            await progress(1)
            return file
        } catch {
            let failure = writer.error ?? error
            if writer.status == .writing { writer.cancelWriting() }
            try? FileManager.default.removeItem(at: file)
            throw failure
        }
    }

    private func frameCount(seconds: Double, fps: Int) -> Int {
        max(1, Int(ceil(seconds * Double(fps) - 1e-7)))
    }

    private func waitForInput(_ writer: AVAssetWriter, _ ready: () throws -> Bool) async throws {
        let deadline = ContinuousClock.now + .seconds(15)
        while true {
            try Task.checkCancellation()
            guard writer.status == .writing else { throw writer.error ?? VideoError.failed }
            if try ready() { return }
            guard ContinuousClock.now < deadline else { throw VideoError.timeout }
            try await Task.sleep(for: .milliseconds(3))
        }
    }

    private func metadata(_ tags: [String: String]) -> [AVMetadataItem] {
        // For .mp4 the writer maps these fields to titl, perf and dscp.
        // iTunesMetadataUserComment is silently discarded for this file type.
        let items: [(String, AVMetadataIdentifier)] = [
            ("title", .iTunesMetadataSongName), ("artist", .iTunesMetadataArtist),
            ("comment", .commonIdentifierDescription),
        ]
        return items.compactMap { key, identifier in
            guard let text = tags[key], !text.isEmpty else { return nil }
            let item = AVMutableMetadataItem()
            item.identifier = identifier
            item.value = text as NSString
            item.dataType = kCMMetadataBaseDataType_UTF8 as String
            return item
        }
    }
}

private final class VideoTrack {
    let input: AVAssetWriterInput
    private let pixels: AVAssetWriterInputPixelBufferAdaptor
    private let context: CIContext
    private let colors: [String: CIVector]

    init(_ writer: AVAssetWriter, _ size: CGSize, _ fps: Int, matrix: [[Double]]) throws {
        guard (2...960).contains(size.width), (2...960).contains(size.height)
        else { throw VideoError.badMedia }
        let width = Int(size.width), height = Int(size.height)
        let settings: [String: Any] = [
            AVVideoCodecKey: AVVideoCodecType.h264, AVVideoWidthKey: width, AVVideoHeightKey: height,
            AVVideoCompressionPropertiesKey: [
                AVVideoAverageBitRateKey: max(3_200_000, width * height * 9),
                AVVideoExpectedSourceFrameRateKey: fps, AVVideoMaxKeyFrameIntervalKey: fps,
                AVVideoAllowFrameReorderingKey: false,
            ] as [String: Any],
        ]
        input = AVAssetWriterInput(mediaType: .video, outputSettings: settings)
        pixels = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: input, sourcePixelBufferAttributes: [
            kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA,
            kCVPixelBufferWidthKey as String: width, kCVPixelBufferHeightKey as String: height,
            kCVPixelBufferIOSurfacePropertiesKey as String: [:] as [String: Any],
        ])
        guard writer.canAdd(input) else { throw VideoError.failed }
        writer.add(input)

        // The web preview applies its matrix to the already-composited frame
        // in sRGB. Keep Core Image out of linear-light space for those weights.
        let srgb = CGColorSpace(name: CGColorSpace.sRGB)!
        context = CIContext(options: [.workingColorSpace: srgb, .outputColorSpace: srgb, .cacheIntermediates: false])
        if matrix.count == 3, matrix.allSatisfy({ $0.count == 3 }) {
            let rows = matrix.map { CIVector(x: $0[0], y: $0[1], z: $0[2], w: 0) }
            colors = ["inputRVector": rows[0], "inputGVector": rows[1], "inputBVector": rows[2]]
        } else {
            colors = [:]
        }
    }

    func append(png: Data?, over background: CIImage?, at time: CMTime) throws {
        var frame: CIImage
        if let png {
            guard let lyrics = CIImage(data: png) else { throw VideoError.badFrame }
            frame = background.map { lyrics.composited(over: $0) } ?? lyrics
        } else if let background {
            frame = background
        } else {
            throw VideoError.badFrame
        }
        if !colors.isEmpty { frame = frame.applyingFilter("CIColorMatrix", parameters: colors) }
        var allocated: CVPixelBuffer?
        guard let pool = pixels.pixelBufferPool,
              CVPixelBufferPoolCreatePixelBuffer(nil, pool, &allocated) == kCVReturnSuccess,
              let buffer = allocated else { throw VideoError.failed }
        context.render(frame, to: buffer)
        guard pixels.append(buffer, withPresentationTime: time) else { throw VideoError.failed }
    }
}

private final class Soundtrack {
    private let input: AVAssetWriterInput
    private let reader: AVAssetReader
    private let output: AVAssetReaderTrackOutput
    private(set) var finished = false

    init(_ writer: AVAssetWriter, _ wav: Data, _ folder: URL) async throws {
        let file = folder.appendingPathComponent("take.wav")
        try wav.write(to: file)
        let asset = AVURLAsset(url: file)
        guard let track = try await asset.loadTracks(withMediaType: .audio).first else { throw VideoError.badAudio }
        reader = try AVAssetReader(asset: asset)
        output = AVAssetReaderTrackOutput(track: track, outputSettings: [AVFormatIDKey: kAudioFormatLinearPCM])
        guard reader.canAdd(output) else { throw VideoError.badAudio }
        reader.add(output)
        guard reader.startReading() else { throw reader.error ?? VideoError.badAudio }
        input = AVAssetWriterInput(mediaType: .audio, outputSettings: [
            AVFormatIDKey: kAudioFormatMPEG4AAC, AVSampleRateKey: 44100,
            AVNumberOfChannelsKey: 1, AVEncoderBitRateKey: 160000,
        ])
        guard writer.canAdd(input) else { throw VideoError.badAudio }
        writer.add(input)
    }

    // Drain only while the writer accepts audio. It may need more picture
    // frames before it can interleave the next AAC packet, or vice versa.
    func pump() throws {
        guard !finished else { return }
        while input.isReadyForMoreMediaData {
            guard let sample = output.copyNextSampleBuffer() else {
                guard reader.status == .completed else { throw reader.error ?? VideoError.badAudio }
                input.markAsFinished()
                finished = true
                return
            }
            guard input.append(sample) else { throw VideoError.badAudio }
        }
    }
}
