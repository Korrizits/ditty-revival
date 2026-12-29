import AVFoundation
import CoreImage
import ImageIO

// The editor stores x/y as fractions of the pixels outside the square after
// zooming. Core Image starts at the bottom, while the editor starts at the top.
struct VideoCrop {
    let x, y, zoom, start, length: Double
    let overview: Bool

    init(_ options: [String: String]) throws {
        func number(_ key: String, _ fallback: Double, _ range: ClosedRange<Double>) throws -> Double {
            guard let text = options[key] else { return fallback }
            guard let value = Double(text), range.contains(value) else { throw VideoError.badCrop }
            return value
        }
        x = try number("x", 0.5, 0...1)
        y = try number("y", 0.5, 0...1)
        zoom = try number("zoom", 1, 1...3)
        start = try number("start", 0, 0...86400)
        length = try number("length", 20, 0.03...20)
        overview = options["view"] == "full"
    }

    func dimensions(of image: CIImage) -> CGSize {
        guard overview else { return CGSize(width: 480, height: 480) }
        let size = image.extent.size
        let ratio = 960 / max(size.width, size.height)
        func even(_ length: CGFloat) -> CGFloat { max(2, floor(length * ratio / 2) * 2) }
        return CGSize(width: even(size.width), height: even(size.height))
    }

    func fit(_ image: CIImage, into output: CGSize) -> CIImage {
        let bounds = image.extent
        let side = min(bounds.width, bounds.height) / zoom
        let rect = overview ? bounds : CGRect(
            x: bounds.minX + (bounds.width - side) * x, y: bounds.minY + (bounds.height - side) * (1 - y),
            width: side, height: side)
        let transform = CGAffineTransform(scaleX: output.width / rect.width, y: output.height / rect.height)
            .translatedBy(x: -rect.minX, y: -rect.minY)
        return image.clampedToExtent().transformed(by: transform).cropped(to: CGRect(origin: .zero, size: output))
    }
}

// Never hold the entire clip in memory. Animated images retain one decoded
// frame and the video reader keeps only its current frame and one lookahead.
enum VideoBackground {
    case image(PictureSequence)
    case movie(MovieSequence)

    static func open(data: Data, type: String, crop: VideoCrop, folder: URL) async throws -> VideoBackground {
        if type.hasPrefix("image/") { return .image(try PictureSequence(data, crop)) }
        let ext: String
        switch type {
        case "video/quicktime": ext = "mov"
        case "video/mp4": ext = "mp4"
        default: throw VideoError.badMedia
        }
        let file = folder.appendingPathComponent("background." + ext)
        try data.write(to: file)
        return .movie(try await MovieSequence(file, crop))
    }

    var duration: Double {
        switch self {
        case .image(let source): return source.duration
        case .movie(let source): return source.range.duration.seconds
        }
    }

    func frame(at seconds: Double) throws -> CIImage {
        switch self {
        case .image(let source): return try source.frame(at: seconds)
        case .movie(let source): return try source.frame(at: seconds)
        }
    }
}

final class PictureSequence {
    private let source: CGImageSource
    private let start: Double
    private let ends: [Double]
    private var cached: (index: Int, image: CIImage)?
    let duration: Double

    init(_ data: Data, _ crop: VideoCrop) throws {
        guard let source = CGImageSourceCreateWithData(data as CFData, nil),
              let info = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any],
              let width = info[kCGImagePropertyPixelWidth] as? Double,
              let height = info[kCGImagePropertyPixelHeight] as? Double,
              width > 0, height > 0, width * height <= 64_000_000 else { throw VideoError.badMedia }
        self.source = source
        start = crop.start
        let count = CGImageSourceGetCount(source)
        var times: [Double] = []
        var elapsed: Double = 0
        if count > 1 {
            for index in 0..<count {
                let info = CGImageSourceCopyPropertiesAtIndex(source, index, nil) as? [CFString: Any]
                let properties = info?[kCGImagePropertyGIFDictionary] as? [CFString: Any]
                let delay = properties?[kCGImagePropertyGIFUnclampedDelayTime] as? Double
                    ?? properties?[kCGImagePropertyGIFDelayTime] as? Double ?? 0.1
                elapsed += delay < 0.011 ? 0.1 : delay
                times.append(elapsed)
                if elapsed >= start + crop.length { break }
            }
        }
        ends = times
        duration = count > 1 ? min(elapsed - start, crop.length) : crop.length
        guard duration > 0 else { throw VideoError.badCrop }
    }

    func frame(at seconds: Double) throws -> CIImage {
        let index = ends.firstIndex { $0 > start + seconds + 1e-7 } ?? max(0, ends.count - 1)
        if let cached, cached.index == index { return cached.image }
        let options: [CFString: Any] = [
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceCreateThumbnailWithTransform: true,
            kCGImageSourceThumbnailMaxPixelSize: 3072,
            kCGImageSourceShouldCache: false,
        ]
        guard let pixels = CGImageSourceCreateThumbnailAtIndex(source, index, options as CFDictionary)
        else { throw VideoError.badMedia }
        let image = CIImage(cgImage: pixels)
        cached = (index, image)
        return image
    }
}

final class MovieSequence {
    private let asset: AVURLAsset
    private let track: AVAssetTrack
    private let orientation: CGAffineTransform
    private var reader: AVAssetReader?
    private var output: AVAssetReaderTrackOutput?
    private var next: CMSampleBuffer?
    private var current: CIImage?
    private var lastTime = -1.0
    let range: CMTimeRange

    init(_ file: URL, _ crop: VideoCrop) async throws {
        // Ignore references to external files, even for a local QuickTime movie.
        let asset = AVURLAsset(url: file, options: [
            AVURLAssetReferenceRestrictionsKey: AVAssetReferenceRestrictions.forbidAll.rawValue,
        ])
        guard let track = try await asset.loadTracks(withMediaType: .video).first
        else { throw VideoError.badMedia }
        let (times, matrix) = try await track.load(.timeRange, .preferredTransform)
        let duration = min(crop.length, times.duration.seconds - crop.start)
        guard times.duration.seconds.isFinite, duration >= 1.0 / 60000 else { throw VideoError.badCrop }
        self.asset = asset
        self.track = track
        range = CMTimeRange(
            start: times.start + CMTime(seconds: crop.start, preferredTimescale: 60000),
            duration: CMTime(seconds: duration, preferredTimescale: 60000))
        // File display matrices use top-down coordinates. Flip both coordinate
        // systems, then let VideoCrop.fit handle the resulting nonzero origin.
        orientation = CGAffineTransform(a: matrix.a, b: -matrix.b, c: -matrix.c, d: matrix.d, tx: 0, ty: 0)
    }

    private func rewind() throws {
        reader?.cancelReading()
        let reader = try AVAssetReader(asset: asset)
        let output = AVAssetReaderTrackOutput(track: track, outputSettings: [
            kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_420YpCbCr8BiPlanarVideoRange,
        ])
        output.alwaysCopiesSampleData = false
        guard reader.canAdd(output) else { throw VideoError.badMedia }
        reader.add(output)
        reader.timeRange = range
        guard reader.startReading() else { throw reader.error ?? VideoError.badMedia }
        self.reader = reader
        self.output = output
        current = nil
        next = nil
    }

    func frame(at seconds: Double) throws -> CIImage {
        if reader == nil || seconds < lastTime { try rewind() }
        lastTime = seconds
        while let sample = next ?? output?.copyNextSampleBuffer() {
            if current != nil && sample.presentationTimeStamp.seconds > range.start.seconds + seconds + 1e-7 {
                next = sample
                break
            }
            next = nil
            if let buffer = sample.imageBuffer {
                current = CIImage(cvPixelBuffer: buffer).transformed(by: orientation)
            }
        }
        if let error = reader?.error { throw error }
        guard let current else { throw VideoError.badMedia }
        return current
    }
}
