import Foundation
import CryptoKit
import zlib

struct PhoneError: LocalizedError {
    let errorDescription: String?
    init(_ message: String) { errorDescription = message }
}

struct VoicePack: Decodable, Identifiable {
    let id, name, folder: String
    let releases: [VoiceRelease]
    var bytes: Int { releases.reduce(0) { $0 + $1.bytes } }
}

struct VoiceRelease: Decodable {
    struct Block: Decodable {
        let start, end: Int
        let digest: String
        var count: Int { end - start }
    }
    let url: URL
    let size: Int
    let blocks: [Block]
    let prefix: String
    let target: String
    let files: [String]
    var bytes: Int { blocks.reduce(0) { $0 + $1.count } }

    // Both network and Files imports pass through the same SHA-256 checks.
    // The archive may be sparse. Only access the ranges pinned in the app.
    func install(from archive: URL, in destination: URL) throws {
        let input = try FileHandle(forReadingFrom: archive)
        defer { try? input.close() }
        guard try input.seekToEnd() == size else { throw Self.changed }
        for part in blocks {
            try input.seek(toOffset: UInt64(part.start))
            var sha = SHA256()
            var left = part.count
            while left > 0 {
                try Task.checkCancellation()
                let data = try input.exact(min(1 << 20, left))
                sha.update(data: data)
                left -= data.count
            }
            let hex = sha.finalize().map { String(format: "%02x", $0) }.joined()
            guard hex == part.digest else { throw Self.changed }
        }

        // These pinned releases are small enough to use ordinary ZIP32.
        // Select only named files. Never extract paths or symlinks supplied
        // by the archive, even if an unused entry points outside the bank.
        let tail = min(65557, blocks.last?.count ?? 0)
        let end = try read(input, at: size - tail, count: tail)
        guard let footer = end.range(of: Data([0x50, 0x4b, 5, 6]), options: .backwards)?.lowerBound,
              footer + 22 <= end.count else { throw Self.invalid }
        let directory = try read(input, at: end.u32(footer + 16), count: end.u32(footer + 12))
        let expected = Set(files.map { prefix + $0 })
        let root = target.isEmpty ? destination : destination.appendingPathComponent(target)
        var found = Set<String>()
        var pos = 0
        while pos < directory.count {
            try Task.checkCancellation()
            guard pos + 46 <= directory.count, directory.u32(pos) == 0x02014b50 else { throw Self.invalid }
            let start = pos + 46, stop = start + directory.u16(pos + 28)
            let next = stop + directory.u16(pos + 30) + directory.u16(pos + 32)
            guard next <= directory.count else { throw Self.invalid }
            defer { pos = next }
            let name = String(decoding: directory[start..<stop], as: UTF8.self)
            guard expected.contains(name) else { continue }
            let relative = String(name.dropFirst(prefix.count))
            guard found.insert(name).inserted,
                  relative.split(separator: "/", omittingEmptySubsequences: false).allSatisfy({
                      !$0.isEmpty && $0 != "." && $0 != ".."
                  }) else { throw Self.invalid }
            let offset = directory.u32(pos + 42)
            let local = try read(input, at: offset, count: 30)
            let payload = offset + 30 + local.u16(26) + local.u16(28)
            let packed = directory.u32(pos + 20), size = directory.u32(pos + 24)
            let method = directory.u16(pos + 10)
            guard local.u32(0) == 0x04034b50, local.u16(8) == method, method == 0 || method == 8,
                  covered(payload, count: packed) else { throw Self.invalid }
            try input.seek(toOffset: UInt64(payload))
            let output = root.appendingPathComponent(relative)
            try FileManager.default.createDirectory(at: output.deletingLastPathComponent(), withIntermediateDirectories: true)
            try unpack(input, to: output, packed: packed, size: size, deflated: method == 8)
        }
        guard found == expected else { throw Self.invalid }
    }

    static let changed = PhoneError("This voice download is incomplete or has changed. Try again with the original release.")
    private static let invalid = PhoneError("The voice archive is missing required model files.")
    private func covered(_ start: Int, count: Int) -> Bool {
        blocks.contains { $0.start <= start && start + count <= $0.end }
    }

    private func read(_ input: FileHandle, at offset: Int, count: Int) throws -> Data {
        guard covered(offset, count: count) else { throw Self.invalid }
        try input.seek(toOffset: UInt64(offset))
        return try input.exact(count)
    }

    // Deflate to disk in bounded chunks. Even the largest acoustic model
    // never has to coexist in RAM with its compressed copy.
    private func unpack(_ input: FileHandle, to file: URL, packed: Int, size: Int, deflated: Bool) throws {
        try Data().write(to: file, options: .withoutOverwriting)
        let output = try FileHandle(forWritingTo: file)
        defer { try? output.close() }
        var stream = z_stream()
        if deflated {
            guard inflateInit2_(&stream, -MAX_WBITS, ZLIB_VERSION, Int32(MemoryLayout<z_stream>.size)) == Z_OK
            else { throw Self.invalid }
        }
        defer { if deflated { inflateEnd(&stream) } }
        let chunk = 256 * 1024
        var decoded = Data(count: chunk)
        var remaining = packed, written = 0, finished = false
        while remaining > 0 {
            try Task.checkCancellation()
            var source = try input.exact(min(chunk, remaining))
            remaining -= source.count
            if !deflated {
                try output.write(contentsOf: source)
                written += source.count
                continue
            }
            try source.withUnsafeMutableBytes { (source: UnsafeMutableRawBufferPointer) in
                stream.next_in = source.bindMemory(to: Bytef.self).baseAddress
                stream.avail_in = uInt(source.count)
                while stream.avail_in > 0 {
                    let before = stream.avail_in
                    let status = decoded.withUnsafeMutableBytes { (target: UnsafeMutableRawBufferPointer) -> Int32 in
                        stream.next_out = target.bindMemory(to: Bytef.self).baseAddress
                        stream.avail_out = uInt(chunk)
                        return inflate(&stream, Z_NO_FLUSH)
                    }
                    let produced = chunk - Int(stream.avail_out)
                    written += produced
                    guard status == Z_OK || status == Z_STREAM_END, written <= size,
                          produced > 0 || stream.avail_in < before else { throw Self.invalid }
                    if produced > 0 { try output.write(contentsOf: decoded.prefix(produced)) }
                    if status == Z_STREAM_END {
                        guard remaining == 0 && stream.avail_in == 0 else { throw Self.invalid }
                        finished = true
                    }
                }
            }
        }
        guard (!deflated || finished) && written == size else { throw Self.invalid }
    }
}

private extension FileHandle {
    func exact(_ count: Int) throws -> Data {
        guard let data = try read(upToCount: count), data.count == count else { throw VoiceRelease.changed }
        return data
    }
}
private extension Data {
    func u16(_ i: Int) -> Int { Int(self[i]) + (Int(self[i + 1]) << 8) }
    func u32(_ i: Int) -> Int { u16(i) + (u16(i + 2) << 16) }
}
