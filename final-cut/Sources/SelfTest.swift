import AppKit
import ImageIO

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

    /// `ImageFinder --snapshot <folder>`: drives the panel through a search, a preview, a download
    /// and a cutout, and saves a picture of it after each step. For checking the layout by eye.
    static func snapshot(output: URL) -> Never {
        let controller = FinderViewController()
        let window = NSWindow(contentViewController: controller)
        window.setContentSize(NSSize(width: 620, height: 720))
        window.makeKeyAndOrderFront(nil)
        func capture(_ name: String, after seconds: TimeInterval) {
            RunLoop.main.run(until: Date().addingTimeInterval(seconds))
            let view = controller.view
            if let picture = view.bitmapImageRepForCachingDisplay(in: view.bounds) {
                view.cacheDisplay(in: view.bounds, to: picture)
                try? picture.representation(using: .png, properties: [:])?
                    .write(to: output.appendingPathComponent(name + ".png"))
            }
            print("\(name): \(controller.statusText)")
        }
        controller.search(for: "lighthouse")
        capture("1-results", after: 15)
        controller.perform("select")
        capture("2-preview", after: 8)
        controller.perform("download")
        capture("3-downloaded", after: 20)
        controller.perform("cutout")
        capture("4-cutout", after: 30)
        controller.perform("settings")
        controller.perform("bigger")
        capture("5-settings", after: 2)
        window.setContentSize(NSSize(width: 460, height: 420))
        capture("6-smallest", after: 2)
        exit(0)
    }

    /// `ImageFinder --switchtest <query>`: runs a search in the panel, then changes the source
    /// again and again: after the results are in, while a search is still running, and around a
    /// switch to the Downloaded view. A grid that disagrees with its list stops the app, which
    /// fails the run. The source saved in the settings is put back at the end.
    static func switching(query: String) -> Never {
        let before = Settings.source
        let controller = FinderViewController()
        let window = NSWindow(contentViewController: controller)
        window.setContentSize(NSSize(width: 620, height: 720))
        window.makeKeyAndOrderFront(nil)
        var switches = 0, wrong = 0
        func spin(_ seconds: TimeInterval) { RunLoop.main.run(until: Date().addingTimeInterval(seconds)) }
        func settle(_ label: String) {
            let limit = Date().addingTimeInterval(25)
            while controller.isLoading, Date() < limit { spin(0.05) }
            spin(0.2)
            let same = controller.gridCount == controller.listCount
            if !same { wrong += 1 }
            print("\(label): \(controller.statusText) [grid \(controller.gridCount), list \(controller.listCount)]\(same ? "" : " MISMATCH")")
        }
        func change(to key: String) {
            controller.perform("source:" + key)
            switches += 1
        }
        let keys = controller.sourceKeys
        guard keys.count > 1 else {
            print("SWITCHTEST FAIL: fewer than two sources")
            exit(1)
        }
        change(to: keys[0])
        controller.search(for: query)
        settle("start \(keys[0])")
        // Every source to every other source, with the results in.
        for from in keys {
            for to in keys where to != from {
                change(to: from)
                settle("  \(from)")
                change(to: to)
                settle("\(from) to \(to)")
            }
        }
        // The same while the search before it is still running, at several delays.
        for delay in [0.0, 0.02, 0.1, 0.4, 1.0] {
            for key in keys {
                change(to: key)
                spin(delay)
            }
            change(to: keys[0])       // end on a source that needs no key, so the grid has images
            controller.perform("more")
            settle("quick switches, \(delay) s apart")
            controller.perform("more")
            change(to: keys[1])
            controller.perform("more")
            settle("more results asked for around a change")
        }
        // A source change right after a switch to the Downloaded view and back.
        for key in keys {
            controller.perform("saved")
            change(to: key)
            controller.perform("saved")
            controller.perform("saved")
            change(to: keys[0])
            settle("Downloaded view, then \(key)")
        }
        // A second page on top of the first, which is where the grid grows in place.
        change(to: keys[0])
        settle("back to \(keys[0])")
        let firstPage = controller.listCount
        controller.perform("more")
        settle("second page (\(firstPage) before)")
        Settings.source = before
        print("SWITCHTEST \(wrong == 0 ? "PASS" : "FAIL"): \(switches) source changes, \(wrong) with the grid out of step")
        exit(wrong == 0 ? 0 : 1)
    }

    /// `ImageFinder --matchtest <folder> <query>...`: for Internet Archive results of each query,
    /// downloads the image and compares it with the thumbnail the result showed, by pixels.
    /// Fails when the two pictures differ. A result that cannot be downloaded is counted and listed.
    static func match(queries: [String], output: URL) -> Never {
        do {
            guard let scripts = Bundle.main.resourceURL?.appendingPathComponent("js") else { throw FinderError("No js folder") }
            let engine = try SearchEngine(scripts: scripts)
            let downloader = Downloader(engine: engine, folder: output)
            var checked = 0
            var bad = 0
            var refused = 0
            for query in queries {
                let page = try wait { engine.search(source: "archive", query: query, completion: $0) }
                print("\(query): \(page.items.count) results")
                for item in page.items.prefix(40) {
                    do {
                        guard let address = URL(string: item.thumb) else { throw FinderError("No thumbnail address") }
                        var request = URLRequest(url: address)
                        request.setValue(engine.agent, forHTTPHeaderField: "User-Agent")
                        let thumb: Data = try wait { done in
                            engine.session.dataTask(with: request) { data, _, error in
                                DispatchQueue.main.async { done(data.map { .success($0) } ?? .failure(error ?? FinderError("No data"))) }
                            }.resume()
                        }
                        let image = try wait { downloader.download(item, completion: $0) }
                        guard let small = pixels(CGImageSourceCreateWithData(thumb as CFData, nil)),
                              let full = pixels(CGImageSourceCreateWithURL(image.file as CFURL, nil)) else {
                            throw FinderError("Could not read the thumbnail or the file")
                        }
                        let difference = zip(small, full).reduce(0.0) { $0 + abs(Double($1.0) - Double($1.1)) } / Double(small.count) / 255
                        checked += 1
                        let same = difference < 0.1
                        if !same { bad += 1 }
                        print(String(format: "  %@ %.3f %@ -> %@", same ? "same" : "DIFFERENT", difference, item.pageUrl, image.file.lastPathComponent))
                    } catch {
                        refused += 1
                        print("  NO DOWNLOAD \(item.pageUrl): \(error.localizedDescription)")
                    }
                }
            }
            print("MATCHTEST \(bad == 0 && checked > 0 ? "PASS" : "FAIL"): \(checked) compared, \(bad) wrong, \(refused) could not be downloaded")
            exit(bad == 0 && checked > 0 ? 0 : 1)
        } catch {
            print("MATCHTEST FAIL: \(error.localizedDescription)")
            exit(1)
        }
    }

    /// The picture squeezed to 24 by 24 on white, the right way up, as RGBA bytes.
    private static func pixels(_ source: CGImageSource?) -> [UInt8]? {
        let options: [CFString: Any] = [kCGImageSourceCreateThumbnailFromImageAlways: true,
                                        kCGImageSourceCreateThumbnailWithTransform: true,
                                        kCGImageSourceThumbnailMaxPixelSize: 96]
        guard let source, let image = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary) else { return nil }
        let side = 24
        var bytes = [UInt8](repeating: 0, count: side * side * 4)
        let drawn = bytes.withUnsafeMutableBytes { buffer -> Bool in
            guard let context = CGContext(data: buffer.baseAddress, width: side, height: side, bitsPerComponent: 8,
                                          bytesPerRow: side * 4, space: CGColorSpaceCreateDeviceRGB(),
                                          bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return false }
            context.setFillColor(CGColor(red: 1, green: 1, blue: 1, alpha: 1))
            context.fill(CGRect(x: 0, y: 0, width: side, height: side))
            context.interpolationQuality = .high
            context.draw(image, in: CGRect(x: 0, y: 0, width: side, height: side))
            return true
        }
        return drawn ? bytes : nil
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
