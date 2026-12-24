import AppKit

/// How an image is offered to Final Cut Pro. Tested in Final Cut 13.0.1: a dragged file is not
/// accepted and a dragged FCPXML clip is. Copying the file and pasting works.
enum HandOff {
    case file      // the file itself: used for Copy
    case fcpxml    // a clip that points at the file and carries the title and credit: used for drags
}

enum FinalCutPasteboard {
    static let version = "1.10"
    static let types: [NSPasteboard.PasteboardType] = [
        .init("com.apple.finalcutpro.xml.v1-10"),
        .init("com.apple.finalcutpro.xml")
    ]

    static func writer(for image: DownloadedImage, item: ImageResult, as mode: HandOff) -> NSPasteboardWriting {
        switch mode {
        case .file:
            return image.file as NSURL
        case .fcpxml:
            let entry = NSPasteboardItem()
            let xml = fcpxml(for: image, item: item)
            for type in types { entry.setString(xml, forType: type) }
            return entry
        }
    }

    /// Writes an FCPXML file that puts the image in an event named "Image Finder". Opening the
    /// file with Final Cut Pro imports it into a library.
    static func libraryFile(for image: DownloadedImage, item: ImageResult) throws -> URL {
        let file = FileManager.default.temporaryDirectory.appendingPathComponent("Image Finder import.fcpxml")
        try fcpxml(for: image, item: item, event: "Image Finder").write(to: file, atomically: true, encoding: .utf8)
        return file
    }

    /// One still image as a 4 second clip. With `event`, the clip sits in an event of that name.
    static func fcpxml(for image: DownloadedImage, item: ImageResult, event: String? = nil) -> String {
        let title = escape(item.title)
        let credit = escape([item.title, item.author, item.license, item.source, item.pageUrl]
            .filter { !$0.isEmpty }.joined(separator: " | "))
        let open = event.map { "<event name=\"" + escape($0) + "\">" } ?? ""
        let close = event == nil ? "" : "</event>"
        return """
        <?xml version="1.0" encoding="UTF-8"?>
        <!DOCTYPE fcpxml>
        <fcpxml version="\(version)">
            <resources>
                <format id="r1" name="FFVideoFormatRateUndefined" width="\(image.width)" height="\(image.height)"/>
                <asset id="r2" name="\(title)" start="0s" duration="0s" hasVideo="1" format="r1">
                    <media-rep kind="original-media" src="\(escape(image.file.absoluteString))"/>
                </asset>
            </resources>
            \(open)
            <clip name="\(title)" duration="4s">
                <note>\(credit)</note>
                <video ref="r2" offset="0s" start="0s" duration="4s"/>
            </clip>
            \(close)
        </fcpxml>
        """
    }

    static func escape(_ text: String) -> String {
        // Control characters are not allowed in XML 1.0 even when escaped.
        let clean = String(String.UnicodeScalarView(text.unicodeScalars.filter { $0.value >= 32 || $0 == "\n" || $0 == "\t" }))
        return clean
            .replacingOccurrences(of: "&", with: "&amp;")
            .replacingOccurrences(of: "<", with: "&lt;")
            .replacingOccurrences(of: ">", with: "&gt;")
            .replacingOccurrences(of: "\"", with: "&quot;")
    }
}
