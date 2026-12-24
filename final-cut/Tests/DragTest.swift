import AppKit

// Drags a downloaded tile with real mouse events into a window of another process, the way a drag
// into Final Cut works. Built and run by Tests/run-drag-test.sh.
//   DragTest target <copy|generic>   a drop target that answers with that operation
//   DragTest source                  searches, downloads the first result, drags it

setvbuf(stdout, nil, _IOLBF, 0)

final class TargetView: NSView {
    var answer: NSDragOperation = .copy
    override func draggingEntered(_ info: NSDraggingInfo) -> NSDragOperation {
        let types = (info.draggingPasteboard.types ?? []).map(\.rawValue)
        print("TARGET entered: mask \(info.draggingSourceOperationMask.rawValue), types \(types)")
        return answer
    }
    override func draggingUpdated(_ info: NSDraggingInfo) -> NSDragOperation { answer }
    override func performDragOperation(_ info: NSDraggingInfo) -> Bool {
        // Final Cut takes the FCPXML clip and refuses a plain file, so only the clip passes here.
        let xml = info.draggingPasteboard.string(forType: .init("com.apple.finalcutpro.xml")) ?? ""
        print("TARGET DROPPED: \(xml.contains("<fcpxml") ? "FCPXML clip" : "no FCPXML")")
        return xml.contains("<fcpxml")
    }
}

func find<T: NSView>(_ type: T.Type, in view: NSView, where test: (T) -> Bool = { _ in true }) -> T? {
    if let match = view as? T, test(match) { return match }
    for child in view.subviews { if let match = find(type, in: child, where: test) { return match } }
    return nil
}

func labels(in view: NSView) -> [String] {
    ((view as? NSTextField).map { [$0.stringValue] } ?? []) + view.subviews.flatMap { labels(in: $0) }
}

/// Global point with the origin at the top left, as CGEvent wants it.
func screenPoint(of view: NSView) -> CGPoint {
    let frame = view.window!.convertToScreen(view.convert(view.bounds, to: nil))
    return CGPoint(x: frame.midX, y: NSScreen.screens[0].frame.height - frame.midY)
}

func waitFor(_ what: String, seconds: Double = 60, _ test: () -> Bool) {
    let limit = Date().addingTimeInterval(seconds)
    while !test() {
        if Date() > limit { print("SOURCE timed out: \(what)"); exit(1) }
        RunLoop.main.run(until: Date().addingTimeInterval(0.05))
    }
}

func post(_ type: CGEventType, _ point: CGPoint, clicks: Int64 = 1) {
    let event = CGEvent(mouseEventSource: nil, mouseType: type, mouseCursorPosition: point, mouseButton: .left)
    event?.setIntegerValueField(.mouseEventClickState, value: clicks)
    event?.post(tap: .cghidEventTap)
    usleep(30_000)
}

let app = NSApplication.shared
app.setActivationPolicy(.regular)
let arguments = CommandLine.arguments
let targetFrame = NSRect(x: 620, y: 200, width: 300, height: 300)

if arguments.count > 2, arguments[1] == "target" {
    let window = NSWindow(contentRect: targetFrame, styleMask: [.titled], backing: .buffered, defer: false)
    let view = TargetView()
    view.answer = arguments[2] == "generic" ? .generic : .copy
    view.registerForDraggedTypes([.init("com.apple.finalcutpro.xml")])
    window.contentView = view
    window.level = .floating
    window.orderFrontRegardless()
    app.run()
} else {
    print("SOURCE may post events: \(CGPreflightPostEventAccess())")
    let controller = FinderViewController()
    let window = NSWindow(contentViewController: controller)
    window.setFrame(NSRect(x: 40, y: 120, width: 540, height: 560), display: true)
    window.level = .floating
    window.makeKeyAndOrderFront(nil)
    app.finishLaunching()
    app.activate(ignoringOtherApps: true)

    controller.search(for: "lighthouse")
    let grid = find(NSCollectionView.self, in: controller.view)!
    waitFor("search") { grid.numberOfItems(inSection: 0) > 0 && !grid.visibleItems().isEmpty }
    let tile = grid.item(at: IndexPath(item: 0, section: 0))!.view
    let from = screenPoint(of: tile)
    let to = CGPoint(x: targetFrame.midX, y: NSScreen.screens[0].frame.height - targetFrame.midY)

    func act(_ steps: @escaping () -> Void) {
        var done = false
        Thread.detachNewThread { steps(); DispatchQueue.main.async { done = true } }
        // app.run, not a bare run loop, so events are delivered as in the real app.
        let timer = Timer(timeInterval: 0.05, repeats: true) { timer in
            guard done else { return }
            timer.invalidate()
            app.stop(nil)
            app.postEvent(NSEvent.otherEvent(with: .applicationDefined, location: .zero, modifierFlags: [], timestamp: 0,
                                             windowNumber: 0, context: nil, subtype: 0, data1: 0, data2: 0)!, atStart: false)
        }
        RunLoop.main.add(timer, forMode: .common)
        app.run()
    }

    act {
        for clicks in [Int64(1), 2] { post(.leftMouseDown, from, clicks: clicks); post(.leftMouseUp, from, clicks: clicks) }
        usleep(500_000)
    }
    waitFor("double-click download") { labels(in: controller.view).contains { $0.hasPrefix("Ready: ") } }
    print("SOURCE downloaded")

    let before = NSPasteboard(name: .drag).changeCount
    act {
        usleep(700_000)
        post(.leftMouseDown, from)
        for step in 1...40 {
            let t = CGFloat(step) / 40
            post(.leftMouseDragged, CGPoint(x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t))
        }
        for _ in 0..<10 { post(.leftMouseDragged, to) }
        post(.leftMouseUp, to)
        sleep(2)
    }
    print("SOURCE drag started: \(NSPasteboard(name: .drag).changeCount != before)")
    let accepted = labels(in: controller.view).contains("The drop was accepted.")
    print("SOURCE labels: \(labels(in: controller.view).suffix(3))")
    print(accepted ? "DRAG TEST PASS" : "DRAG TEST FAIL")
    exit(accepted ? 0 : 1)
}
