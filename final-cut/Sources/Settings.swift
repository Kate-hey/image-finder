import Foundation

/// What the panel remembers between launches. The app and the Final Cut extension are separate
/// programs to macOS, so each keeps its own copy.
enum Settings {
    private static let store = UserDefaults.standard

    static var source: String {
        get { store.string(forKey: "source") ?? "all" }
        set { store.set(newValue, forKey: "source") }
    }

    /// Key of the thumbnail size ("XS" to "XXL"), or "" for the default.
    static var thumb: String {
        get { store.string(forKey: "thumb") ?? "" }
        set { store.set(newValue, forKey: "thumb") }
    }

    /// Largest download width in pixels; 0 is the original file.
    static var maxWidth: Int {
        get { store.object(forKey: "maxWidth") == nil ? 3840 : store.integer(forKey: "maxWidth") }
        set { store.set(newValue, forKey: "maxWidth") }
    }

    static var trim: Bool {
        get { store.object(forKey: "trim") == nil ? true : store.bool(forKey: "trim") }
        set { store.set(newValue, forKey: "trim") }
    }

    static var transparentOnly: Bool {
        get { store.bool(forKey: "transparentOnly") }
        set { store.set(newValue, forKey: "transparentOnly") }
    }

    static var braveKey: String {
        get { store.string(forKey: "braveKey") ?? "" }
        set { store.set(newValue, forKey: "braveKey") }
    }

    /// Security-scoped bookmark of the custom download folder; nil for ~/Movies/Image Finder.
    static var folderBookmark: Data? {
        get { store.data(forKey: "folderBookmark") }
        set { store.set(newValue, forKey: "folderBookmark") }
    }
}
