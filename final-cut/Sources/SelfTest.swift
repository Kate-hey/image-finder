import AppKit

/// `ImageFinder --selftest <query> <folder>`: searches each source for real, downloads one image,
/// and checks both pasteboard forms. Final Cut itself is not involved. A source that refuses the
/// request (rate limit) is reported, and the run passes when at least one source works.
enum SelfTest {
    static func run(query: String, output: URL) -> Never {
        do {
            guard let scripts = Bundle.main.resourceURL?.appendingPathComponent("js") else { throw FinderError("No js folder") }
            let engine = try SearchEngine(scripts: scripts)
            let downloader = Downloader(engine: engine, folder: output)
            var passed = 0
            for source in engine.sources {
                do {
                    let page = try wait { engine.search(source: source.key, query: query, completion: $0) }
                    print("\(source.label): \(page.items.count) results, more: \(page.more), failed: \(page.failed)")
                    guard let item = page.items.first else { continue }
                    let image = try wait { downloader.download(item, completion: $0) }
                    print("  saved \(image.file.lastPathComponent) \(image.width)x\(image.height)")
                    try checkPasteboard(image, item)
                    let xml = FinalCutPasteboard.fcpxml(for: image, item: item)
                    try xml.write(to: output.appendingPathComponent("\(source.key).fcpxml"), atomically: true, encoding: .utf8)
                    passed += 1
                } catch {
                    print("\(source.label): \(error.localizedDescription)")
                }
            }
            print("SELFTEST \(passed > 0 ? "PASS" : "FAIL"): \(passed) of \(engine.sources.count) sources")
            exit(passed > 0 ? 0 : 1)
        } catch {
            print("SELFTEST FAIL: \(error.localizedDescription)")
            exit(1)
        }
    }

    private static func checkPasteboard(_ image: DownloadedImage, _ item: ImageResult) throws {
        let board = NSPasteboard.withUniqueName()
        defer { board.releaseGlobally() }
        board.clearContents()
        board.writeObjects([FinalCutPasteboard.writer(for: image, item: item, as: .file)])
        let urls = board.readObjects(forClasses: [NSURL.self], options: [.urlReadingFileURLsOnly: true]) as? [URL]
        guard urls?.first?.standardizedFileURL == image.file.standardizedFileURL else { throw FinderError("File drag data is wrong") }
        board.clearContents()
        board.writeObjects([FinalCutPasteboard.writer(for: image, item: item, as: .fcpxml)])
        for type in FinalCutPasteboard.types {
            guard let xml = board.string(forType: type) else { throw FinderError("No data for \(type.rawValue)") }
            _ = try XMLDocument(xmlString: xml)
        }
        print("  file and FCPXML pasteboard data OK")
    }

    private static func wait<T>(_ start: (@escaping (Result<T, Error>) -> Void) -> Void) throws -> T {
        var result: Result<T, Error>?
        start { result = $0 }
        let limit = Date().addingTimeInterval(90)
        while result == nil, Date() < limit { RunLoop.main.run(until: Date().addingTimeInterval(0.05)) }
        guard let result else { throw FinderError("Timed out") }
        return try result.get()
    }
}
