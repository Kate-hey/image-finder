import CoreImage
import Foundation
import ImageIO
import Vision

/// "Cut out": removes the background with the subject detection built into macOS 14 and later.
/// Nothing is downloaded and the image does not leave the Mac.
enum Cutout {
    static var isAvailable: Bool {
        if #available(macOS 14.0, *) { return true }
        return false
    }

    /// The main subjects of the image on a transparent background. With `trim`, cropped to them.
    /// Slow for large images: call it off the main thread.
    static func make(from file: URL, trim: Bool) throws -> CGImage {
        guard #available(macOS 14.0, *) else { throw FinderError("Cut out needs macOS 14 or later") }
        return try subjects(in: try upright(file), trim: trim)
    }

    /// The image with its EXIF rotation applied, so the cutout is the right way up.
    private static func upright(_ file: URL) throws -> CGImage {
        guard let source = CGImageSourceCreateWithURL(file as CFURL, nil),
              let properties = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any],
              let width = properties[kCGImagePropertyPixelWidth] as? Int,
              let height = properties[kCGImagePropertyPixelHeight] as? Int else {
            throw FinderError("Could not read \(file.lastPathComponent)")
        }
        let options: [CFString: Any] = [
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceCreateThumbnailWithTransform: true,
            kCGImageSourceThumbnailMaxPixelSize: max(width, height)
        ]
        guard let image = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary) else {
            throw FinderError("Could not read \(file.lastPathComponent)")
        }
        return image
    }

    @available(macOS 14.0, *)
    private static func subjects(in image: CGImage, trim: Bool) throws -> CGImage {
        let handler = VNImageRequestHandler(cgImage: image, options: [:])
        let request = VNGenerateForegroundInstanceMaskRequest()
        try handler.perform([request])
        guard let found = request.results?.first, !found.allInstances.isEmpty else {
            throw FinderError("No object was found in this image")
        }
        let buffer = try found.generateMaskedImage(ofInstances: found.allInstances, from: handler,
                                                   croppedToInstancesExtent: trim)
        let picture = CIImage(cvPixelBuffer: buffer)
        guard let cutout = CIContext().createCGImage(picture, from: picture.extent) else {
            throw FinderError("Could not make the cutout image")
        }
        return cutout
    }
}
