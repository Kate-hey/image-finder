import AppKit

// The container app. On its own it is a normal window with the same panel; macOS also needs it installed to register the Final Cut extension it carries.
final class AppDelegate: NSObject, NSApplicationDelegate {
    private var window: NSWindow?

    func applicationDidFinishLaunching(_ notification: Notification) {
        let window = NSWindow(contentViewController: FinderViewController())
        window.title = "Image Finder for Final Cut Pro (test build 1.1.0)"
        window.styleMask = [.titled, .closable, .miniaturizable, .resizable]
        window.contentMinSize = NSSize(width: 460, height: 420)
        window.setContentSize(NSSize(width: 620, height: 640))
        window.level = .floating            // stays above Final Cut while dragging
        window.center()
        window.makeKeyAndOrderFront(nil)
        self.window = window
        NSApp.activate(ignoringOtherApps: true)
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }
}

/// Command-V, Command-A and so on only work in the search field when the menu exists.
func makeMenu() -> NSMenu {
    let main = NSMenu()
    let app = NSMenu()
    app.addItem(withTitle: "Quit Image Finder", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
    let edit = NSMenu(title: "Edit")
    edit.addItem(withTitle: "Cut", action: #selector(NSText.cut(_:)), keyEquivalent: "x")
    edit.addItem(withTitle: "Copy", action: #selector(NSText.copy(_:)), keyEquivalent: "c")
    edit.addItem(withTitle: "Paste", action: #selector(NSText.paste(_:)), keyEquivalent: "v")
    edit.addItem(withTitle: "Select All", action: #selector(NSText.selectAll(_:)), keyEquivalent: "a")
    for menu in [app, edit] {
        let item = NSMenuItem()
        item.submenu = menu
        main.addItem(item)
    }
    return main
}

let app = NSApplication.shared
if let flag = CommandLine.arguments.firstIndex(of: "--selftest") {
    let rest = CommandLine.arguments.dropFirst(flag + 1)
    SelfTest.run(query: rest.first ?? "lighthouse", output: URL(fileURLWithPath: rest.dropFirst().first ?? NSTemporaryDirectory()))
} else if let flag = CommandLine.arguments.firstIndex(of: "--matchtest") {
    let rest = Array(CommandLine.arguments.dropFirst(flag + 1))
    SelfTest.match(queries: Array(rest.dropFirst()), output: URL(fileURLWithPath: rest.first ?? NSTemporaryDirectory()))
} else if let flag = CommandLine.arguments.firstIndex(of: "--switchtest") {
    app.setActivationPolicy(.regular)
    SelfTest.switching(query: CommandLine.arguments.dropFirst(flag + 1).first ?? "lighthouse")
} else if let flag = CommandLine.arguments.firstIndex(of: "--snapshot") {
    app.setActivationPolicy(.regular)
    SelfTest.snapshot(output: URL(fileURLWithPath: CommandLine.arguments.dropFirst(flag + 1).first ?? NSTemporaryDirectory()))
} else {
    let delegate = AppDelegate()
    app.delegate = delegate
    app.setActivationPolicy(.regular)
    app.mainMenu = makeMenu()
    app.run()
}
