import AppKit

/// The whole panel: search bar, options, results grid, and a card for the selected image.
/// The same controller is the window of the app and the view of the Final Cut extension.
/// A click previews a result; nothing is saved until a double-click or one of the buttons.
class FinderViewController: NSViewController {
    private enum Mode { case search, downloads }
    private static let tileGap = 6

    private var engine: SearchEngine?
    private var downloader: Downloader?
    private var sources: [ImageSource] = []
    private var thumbSizes: [ThumbSize] = []
    private var thumbIndex = 0
    private var mode = Mode.search
    private var results: [ImageResult] = []
    private var saved: [ImageResult] = []                 // downloaded or cut out this session, newest first
    private var files: [String: DownloadedImage] = [:]
    private var downloading: Set<String> = []
    private var failed: Set<String> = []
    private var waiting: [String: [(DownloadedImage?) -> Void]] = [:]
    private var selectedItem: ImageResult?
    private var hasMore = false
    private var loading = false
    private var acting = false                            // Cut out or Add to library is running
    private var searchNumber = 0
    private var previewNumber = 0
    private var lastQuery = ""

    private let searchField = NSSearchField()
    private let searchButton = NSButton(title: "Search", target: nil, action: nil)
    private let sourceMenu = NSPopUpButton()
    private let savedButton = NSButton(title: "Downloaded (0)", target: nil, action: nil)
    private let settingsButton = NSButton(title: "Settings", target: nil, action: nil)
    private let transparentCheck = NSButton(checkboxWithTitle: "Transparent only", target: nil, action: nil)
    private let smallerButton = NSButton(title: "\u{2212}", target: nil, action: nil)
    private let biggerButton = NSButton(title: "+", target: nil, action: nil)
    private let sizeLabel = NSTextField(labelWithString: "M")

    private let sizeMenu = NSPopUpButton()
    private let folderLabel = NSTextField(labelWithString: "")
    private let chooseButton = NSButton(title: "Choose\u{2026}", target: nil, action: nil)
    private let resetButton = NSButton(title: "Use default", target: nil, action: nil)
    private let keyField = NSSecureTextField()
    private let saveKeyButton = NSButton(title: "Save key", target: nil, action: nil)
    private let getKeyButton = NSButton(title: "Get a free key", target: nil, action: nil)
    private let keyHelp = NSTextField(wrappingLabelWithString: "")
    private let trimCheck = NSButton(checkboxWithTitle: "Trim cutouts to the object", target: nil, action: nil)
    private var settingsBox = NSView()

    private let note = NSTextField(wrappingLabelWithString: "")
    private let grid = NSCollectionView()
    private let scroll = NSScrollView()

    private let preview = NSImageView()
    private var previewHeight: NSLayoutConstraint?
    private let titleLabel = NSTextField(labelWithString: "")
    private let closeButton = NSButton(title: "\u{00D7}", target: nil, action: nil)
    private let meta = NSTextField(labelWithString: "")
    private let downloadButton = NSButton(title: "Download", target: nil, action: nil)
    private let copyButton = NSButton(title: "Copy for Final Cut", target: nil, action: nil)
    private let libraryButton = NSButton(title: "Add to library", target: nil, action: nil)
    private let cutButton = NSButton(title: "Cut out", target: nil, action: nil)
    private let showButton = NSButton(title: "Show in Finder", target: nil, action: nil)
    private let pageButton = NSButton(title: "Source page", target: nil, action: nil)
    private var detailBox = NSView()
    private let status = NSTextField(labelWithString: "Ready.")

    private var shown: [ImageResult] { mode == .search ? results : saved }

    // MARK: Layout

    override func loadView() {
        view = NSView(frame: NSRect(x: 0, y: 0, width: 620, height: 640))
        view.appearance = NSAppearance(named: .darkAqua)
        view.wantsLayer = true
        view.layer?.backgroundColor = NSColor(white: 0.11, alpha: 1).cgColor

        searchField.placeholderString = "Search images"
        searchField.sendsWholeSearchString = true
        searchField.target = self
        searchField.action = #selector(startSearch)
        searchField.recentsAutosaveName = "ImageFinderRecentSearches"
        searchField.maximumRecents = 8
        searchField.searchMenuTemplate = recentsMenu()

        let layout = NSCollectionViewFlowLayout()
        layout.itemSize = NSSize(width: 138, height: 124)
        layout.minimumInteritemSpacing = CGFloat(Self.tileGap)
        layout.minimumLineSpacing = CGFloat(Self.tileGap)
        layout.sectionInset = NSEdgeInsets(top: 2, left: 2, bottom: 2, right: 2)
        grid.collectionViewLayout = layout
        grid.dataSource = self
        grid.delegate = self
        grid.isSelectable = true
        grid.backgroundColors = [.clear]
        grid.register(ResultTile.self, forItemWithIdentifier: ResultTile.identifier)
        grid.setDraggingSourceOperationMask(.copy, forLocal: false)
        let doubleClick = NSClickGestureRecognizer(target: self, action: #selector(doubleClicked(_:)))
        doubleClick.numberOfClicksRequired = 2
        doubleClick.delaysPrimaryMouseButtonEvents = false
        grid.addGestureRecognizer(doubleClick)

        scroll.documentView = grid
        scroll.hasVerticalScroller = true
        scroll.drawsBackground = false
        scroll.contentView.postsBoundsChangedNotifications = true
        // The scroll bar takes width when it appears: the tiles are sized again then.
        scroll.contentView.postsFrameChangedNotifications = true
        NotificationCenter.default.addObserver(self, selector: #selector(sizeTiles),
                                               name: NSView.frameDidChangeNotification, object: scroll.contentView)
        scroll.setContentHuggingPriority(NSLayoutConstraint.Priority(rawValue: 1), for: .vertical)
        scroll.setContentCompressionResistancePriority(.defaultLow, for: .vertical)
        NotificationCenter.default.addObserver(self, selector: #selector(scrolled),
                                               name: NSView.boundsDidChangeNotification, object: scroll.contentView)

        for label in [meta, status, folderLabel, sizeLabel, titleLabel, note] {
            label.font = .systemFont(ofSize: 11)
            label.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
        }
        for label in [meta, status, folderLabel, sizeLabel, titleLabel, note] {
            label.setContentHuggingPriority(.defaultHigh, for: .vertical)
        }
        searchField.setContentHuggingPriority(NSLayoutConstraint.Priority(rawValue: 100), for: .horizontal)
        for label in [meta, status, titleLabel] { label.lineBreakMode = .byTruncatingTail }
        folderLabel.lineBreakMode = .byTruncatingMiddle
        titleLabel.font = .boldSystemFont(ofSize: 12)
        for label in [meta, status, folderLabel, note] { label.textColor = .secondaryLabelColor }
        note.isHidden = true
        sizeLabel.alignment = .center

        let actions: [(NSButton, Selector)] = [
            (searchButton, #selector(startSearch)), (savedButton, #selector(toggleSaved)),
            (settingsButton, #selector(toggleSettings)), (transparentCheck, #selector(transparentChanged)),
            (smallerButton, #selector(smallerThumbs)), (biggerButton, #selector(biggerThumbs)),
            (chooseButton, #selector(chooseFolder)), (resetButton, #selector(resetFolder)),
            (saveKeyButton, #selector(saveKey)), (getKeyButton, #selector(openKeyPage)), (trimCheck, #selector(trimChanged)),
            (closeButton, #selector(closePreview)), (downloadButton, #selector(downloadSelected)),
            (copyButton, #selector(copySelected)), (libraryButton, #selector(addToLibrary)),
            (cutButton, #selector(cutOutSelected)), (showButton, #selector(showSelected)),
            (pageButton, #selector(openPage))
        ]
        for (button, action) in actions {
            button.target = self
            button.action = action
            button.controlSize = .small
            button.font = .systemFont(ofSize: 11)
        }
        for button in [savedButton, settingsButton] { button.setButtonType(.pushOnPushOff) }
        closeButton.isBordered = false
        closeButton.font = .systemFont(ofSize: 15)
        closeButton.toolTip = "Close the preview"
        smallerButton.toolTip = "Smaller thumbnails"
        biggerButton.toolTip = "Larger thumbnails"
        libraryButton.toolTip = "Import into a Final Cut library, in an event named Image Finder"
        cutButton.toolTip = Cutout.isAvailable ? "Remove the background and save a transparent PNG" : "Needs macOS 14 or later"
        copyButton.toolTip = "Copy, then press Option-V in Final Cut to connect it at the playhead"
        sourceMenu.target = self
        sourceMenu.action = #selector(sourceChanged)
        sizeMenu.target = self
        sizeMenu.action = #selector(sizeChanged)
        for menu in [sourceMenu, sizeMenu] {
            menu.controlSize = .small
            menu.font = .systemFont(ofSize: 11)
        }
        for (title, width) in [("Up to 1920 px", 1920), ("Up to 3840 px", 3840), ("Original", 0)] {
            sizeMenu.addItem(withTitle: title)
            sizeMenu.lastItem?.tag = width
        }
        keyField.placeholderString = "Paste key"
        keyField.controlSize = .small
        keyField.font = .systemFont(ofSize: 11)

        preview.imageScaling = .scaleProportionallyUpOrDown
        preview.unregisterDraggedTypes()
        preview.wantsLayer = true
        preview.layer?.backgroundColor = NSColor(white: 0.07, alpha: 1).cgColor
        preview.layer?.cornerRadius = 4
        preview.toolTip = "Double-click to download"
        preview.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
        preview.setContentCompressionResistancePriority(.defaultLow, for: .vertical)
        preview.setContentHuggingPriority(.defaultLow, for: .horizontal)
        let previewClick = NSClickGestureRecognizer(target: self, action: #selector(downloadSelected))
        previewClick.numberOfClicksRequired = 2
        preview.addGestureRecognizer(previewClick)
        // Below the priority that holds a window's size (500), so a short panel squeezes the
        // preview and does not push the window taller.
        let height = preview.heightAnchor.constraint(equalToConstant: 160)
        height.priority = NSLayoutConstraint.Priority(rawValue: 480)
        height.isActive = true
        previewHeight = height

        let thumbsLabel = NSTextField(labelWithString: "Thumbnails")
        thumbsLabel.font = .systemFont(ofSize: 11)
        thumbsLabel.textColor = .secondaryLabelColor
        sizeLabel.widthAnchor.constraint(equalToConstant: 28).isActive = true

        let top = row([searchField, searchButton, sourceMenu])
        let options = row([savedButton, settingsButton, transparentCheck, spacer(), thumbsLabel, smallerButton, sizeLabel, biggerButton])
        settingsBox = makeSettings()
        settingsBox.isHidden = true
        let head = row([titleLabel, spacer(), closeButton])
        let placing = row([downloadButton, copyButton, libraryButton, spacer()])
        let more = row([cutButton, showButton, pageButton, spacer()])
        let detail = column([preview, head, meta, placing, more])
        detail.isHidden = true
        detail.setHuggingPriority(.defaultHigh, for: .vertical)
        detailBox = detail
        let least = scroll.heightAnchor.constraint(greaterThanOrEqualToConstant: 90)
        least.priority = .defaultHigh

        let all = column([top, options, settingsBox, note, scroll, detail, status])
        all.spacing = 8
        all.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(all)
        NSLayoutConstraint.activate([
            all.topAnchor.constraint(equalTo: view.topAnchor, constant: 10),
            all.leadingAnchor.constraint(equalTo: view.leadingAnchor, constant: 10),
            all.trailingAnchor.constraint(equalTo: view.trailingAnchor, constant: -10),
            all.bottomAnchor.constraint(equalTo: view.bottomAnchor, constant: -10),
            least
        ])
        for wide in [top, options, settingsBox, note, scroll, detail] as [NSView] {
            wide.widthAnchor.constraint(equalTo: all.widthAnchor).isActive = true
        }
        for wide in [preview, head, placing, more] as [NSView] {
            wide.widthAnchor.constraint(equalTo: detail.widthAnchor).isActive = true
        }
        meta.widthAnchor.constraint(lessThanOrEqualTo: detail.widthAnchor).isActive = true
        status.widthAnchor.constraint(lessThanOrEqualTo: all.widthAnchor).isActive = true
    }

    private func row(_ views: [NSView]) -> NSStackView {
        let stack = NSStackView(views: views)
        stack.orientation = .horizontal
        stack.distribution = .fill
        stack.spacing = 6
        stack.setHuggingPriority(.defaultHigh, for: .vertical)
        return stack
    }

    private func column(_ views: [NSView]) -> NSStackView {
        let stack = NSStackView(views: views)
        stack.orientation = .vertical
        stack.alignment = .leading
        stack.distribution = .fill
        stack.spacing = 6
        return stack
    }

    private func spacer() -> NSView {
        let view = NSView()
        view.setContentHuggingPriority(NSLayoutConstraint.Priority(rawValue: 1), for: .horizontal)
        view.setContentCompressionResistancePriority(NSLayoutConstraint.Priority(rawValue: 1), for: .horizontal)
        return view
    }

    private func recentsMenu() -> NSMenu {
        let menu = NSMenu(title: "Recent searches")
        let title = menu.addItem(withTitle: "Recent searches", action: nil, keyEquivalent: "")
        title.tag = NSSearchField.recentsTitleMenuItemTag
        let recents = menu.addItem(withTitle: "", action: nil, keyEquivalent: "")
        recents.tag = NSSearchField.recentsMenuItemTag
        let clear = menu.addItem(withTitle: "Clear recent searches", action: nil, keyEquivalent: "")
        clear.tag = NSSearchField.clearRecentsMenuItemTag
        let none = menu.addItem(withTitle: "No recent searches", action: nil, keyEquivalent: "")
        none.tag = NSSearchField.noRecentsMenuItemTag
        return menu
    }

    private func makeSettings() -> NSView {
        func name(_ text: String) -> NSTextField {
            let label = NSTextField(labelWithString: text)
            label.font = .systemFont(ofSize: 11)
            return label
        }
        let folder = row([folderLabel, chooseButton, resetButton])
        let key = row([keyField, saveKeyButton])
        let table = NSGridView(views: [
            [name("Download size"), sizeMenu],
            [name("Save images to"), folder],
            [name("Cut out"), trimCheck],
            [name("Brave API key"), key]      // last, so the signup steps follow the key field
        ])
        table.rowSpacing = 6
        table.columnSpacing = 8
        table.column(at: 0).xPlacement = .trailing
        table.rowAlignment = .none
        table.yPlacement = .center
        keyField.widthAnchor.constraint(greaterThanOrEqualToConstant: 180).isActive = true
        keyHelp.font = .systemFont(ofSize: 11)
        keyHelp.textColor = .secondaryLabelColor
        keyHelp.isSelectable = false
        keyHelp.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
        let content = column([table, keyHelp, getKeyButton])
        keyHelp.widthAnchor.constraint(equalTo: content.widthAnchor).isActive = true

        let box = NSView()
        box.wantsLayer = true
        box.layer?.backgroundColor = NSColor(white: 0.16, alpha: 1).cgColor
        box.layer?.cornerRadius = 4
        content.translatesAutoresizingMaskIntoConstraints = false
        box.addSubview(content)
        NSLayoutConstraint.activate([
            content.topAnchor.constraint(equalTo: box.topAnchor, constant: 8),
            content.leadingAnchor.constraint(equalTo: box.leadingAnchor, constant: 8),
            content.trailingAnchor.constraint(equalTo: box.trailingAnchor, constant: -8),
            content.bottomAnchor.constraint(equalTo: box.bottomAnchor, constant: -8)
        ])
        return box
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        do {
            guard let scripts = Bundle(for: FinderViewController.self).resourceURL?.appendingPathComponent("js") else {
                throw FinderError("The search code is missing from the app")
            }
            let engine = try SearchEngine(scripts: scripts)
            self.engine = engine
            let downloader = Downloader(engine: engine, folder: try Downloader.customFolder() ?? Downloader.defaultFolder())
            downloader.maxWidth = Settings.maxWidth
            self.downloader = downloader

            sources = engine.sources
            for source in sources {
                sourceMenu.addItem(withTitle: source.label)
                sourceMenu.lastItem?.representedObject = source.key
            }
            if let index = sources.firstIndex(where: { $0.key == Settings.source }) { sourceMenu.selectItem(at: index) }
            thumbSizes = engine.thumbSizes
            thumbIndex = thumbSizes.firstIndex(where: { $0.key == Settings.thumb }) ?? engine.thumbDefault
            engine.setKey(Settings.braveKey)
        } catch {
            status.stringValue = error.localizedDescription
        }
        _ = sizeMenu.selectItem(withTag: Settings.maxWidth)
        keyField.stringValue = Settings.braveKey
        trimCheck.state = Settings.trim ? .on : .off
        transparentCheck.state = Settings.transparentOnly ? .on : .off
        showFolder()
        showKeyHelp()
        showSource()
        showThumbSize()
        updateButtons()
    }

    override func viewDidLayout() {
        super.viewDidLayout()
        sizeTiles()
        // A landscape box for the card width, capped so the results keep most of the panel.
        let wanted = max(100, min((view.bounds.width - 20) * 0.56, view.bounds.height * 0.28)).rounded()
        if let previewHeight, previewHeight.constant != wanted { previewHeight.constant = wanted }
    }

    // MARK: Options and settings

    private var sourceKey: String { sourceMenu.selectedItem?.representedObject as? String ?? "all" }
    private var source: ImageSource? { sources.first { $0.key == sourceKey } }

    /// The note and filter that belong to the chosen source.
    private func showSource(failures: [String] = []) {
        transparentCheck.isHidden = !(source?.supportsTransparent ?? false)
        engine?.setTransparentOnly(transparentCheck.state == .on, source: sourceKey)
        var text = source?.note ?? ""
        if source?.needsKey == true, Settings.braveKey.isEmpty {
            text = "Brave needs your own API key. Paste it under Settings. " + text
        }
        if !failures.isEmpty {
            text = "Not available: " + failures.joined(separator: "; ") + (text.isEmpty ? "" : "\n" + text)
        }
        note.stringValue = text
        note.isHidden = text.isEmpty
    }

    @objc private func sourceChanged() {
        Settings.source = sourceKey
        showSource()
        if source?.needsKey == true, Settings.braveKey.isEmpty {
            settingsButton.state = .on     // the key field and signup steps are there
            toggleSettings()
        }
        if !lastQuery.isEmpty {       // results from the previous source would be stale
            searchField.stringValue = lastQuery
            startSearch()
        }
    }

    @objc private func transparentChanged() {
        Settings.transparentOnly = transparentCheck.state == .on
        showSource()
        if !lastQuery.isEmpty {
            searchField.stringValue = lastQuery
            startSearch()
        }
    }

    @objc private func toggleSettings() {
        settingsBox.isHidden = settingsButton.state != .on
    }

    @objc private func sizeChanged() {
        Settings.maxWidth = sizeMenu.selectedTag()
        downloader?.maxWidth = Settings.maxWidth
        if let item = selectedItem { showMeta(item) }
    }

    @objc private func trimChanged() {
        Settings.trim = trimCheck.state == .on
    }

    @objc private func saveKey() {
        let key = keyField.stringValue.trimmingCharacters(in: .whitespacesAndNewlines)
        Settings.braveKey = key
        engine?.setKey(key)
        showKeyHelp()
        showSource()
        status.stringValue = key.isEmpty ? "Brave key removed." : "Brave key saved on this Mac."
    }

    /// Under the key field: how to get a key while none is saved, what uses its credit once one is.
    private func showKeyHelp() {
        let missing = Settings.braveKey.isEmpty
        let source = sources.first { $0.needsKey }
        keyHelp.stringValue = (missing ? source?.keySteps : source?.keyUse) ?? ""
        getKeyButton.isHidden = !missing
    }

    @objc private func openKeyPage() {
        guard let page = sources.first(where: { $0.needsKey })?.keyUrl, let url = URL(string: page) else { return }
        if !NSWorkspace.shared.open(url) { status.stringValue = "Could not open \(page)" }
    }

    private func showFolder() {
        folderLabel.stringValue = downloader?.folder.path ?? ""
        folderLabel.toolTip = folderLabel.stringValue
        resetButton.isEnabled = Settings.folderBookmark != nil
    }

    @objc private func chooseFolder() {
        let panel = NSOpenPanel()
        panel.canChooseDirectories = true
        panel.canChooseFiles = false
        panel.canCreateDirectories = true
        panel.prompt = "Save here"
        panel.message = "Choose the folder for downloaded images"
        let done: (NSApplication.ModalResponse) -> Void = { [weak self] response in
            guard let self, response == .OK, let url = panel.url else { return }
            do {
                Settings.folderBookmark = try url.bookmarkData(options: .withSecurityScope,
                                                               includingResourceValuesForKeys: nil, relativeTo: nil)
                self.downloader?.folder = url
                self.status.stringValue = "Images are now saved to \(url.path)."
            } catch {
                self.status.stringValue = "Could not use that folder. \(error.localizedDescription)"
            }
            self.showFolder()
        }
        // The app's window floats above other windows, so the panel is attached to it. Inside
        // Final Cut the view has no window of its own to attach to.
        if let window = view.window, Bundle.main.bundleURL.pathExtension != "appex" {
            panel.beginSheetModal(for: window, completionHandler: done)
        } else {
            panel.begin(completionHandler: done)
        }
    }

    @objc private func resetFolder() {
        Settings.folderBookmark = nil
        if let folder = try? Downloader.defaultFolder() { downloader?.folder = folder }
        showFolder()
    }

    private func showThumbSize() {
        guard thumbSizes.indices.contains(thumbIndex) else { return }
        sizeLabel.stringValue = thumbSizes[thumbIndex].key
        smallerButton.isEnabled = thumbIndex > 0
        biggerButton.isEnabled = thumbIndex < thumbSizes.count - 1
        sizeTiles()
    }

    private func stepThumbs(_ delta: Int) {
        guard !thumbSizes.isEmpty else { return }
        thumbIndex = max(0, min(thumbSizes.count - 1, thumbIndex + delta))
        Settings.thumb = thumbSizes[thumbIndex].key
        showThumbSize()
    }

    @objc private func smallerThumbs() { stepThumbs(-1) }
    @objc private func biggerThumbs() { stepThumbs(1) }

    /// Tiles fill each row evenly, with the Premiere panel's layout rule.
    @objc private func sizeTiles() {
        guard let engine, thumbSizes.indices.contains(thumbIndex),
              let layout = grid.collectionViewLayout as? NSCollectionViewFlowLayout else { return }
        // The rule gives every tile a gap; the last one in a row has none here.
        let width = scroll.contentSize.width - layout.sectionInset.left - layout.sectionInset.right + CGFloat(Self.tileGap)
        let tile = engine.tileWidth(for: width, min: thumbSizes[thumbIndex].min, gap: Self.tileGap)
        guard tile >= 40 else { return }
        let size = NSSize(width: tile, height: (tile * 0.75).rounded() + 33)
        if layout.itemSize != size {
            layout.itemSize = size
            layout.invalidateLayout()
        }
    }

    // MARK: Test hooks

    var statusText: String { status.stringValue }
    var sourceKeys: [String] { sources.map { $0.key } }
    var currentSource: String { sourceKey }
    var isLoading: Bool { loading }
    var gridCount: Int { grid.numberOfItems(inSection: 0) }
    var listCount: Int { shown.count }

    /// Steps the snapshot test takes in place of mouse clicks.
    func perform(_ step: String) {
        switch step {
        case "select":
            if let first = shown.first {
                grid.selectionIndexPaths = [IndexPath(item: 0, section: 0)]
                select(first)
            }
        case "settings":
            settingsButton.state = .on
            toggleSettings()
        case "download": downloadSelected()
        case "cutout": cutOutSelected()
        case "bigger": biggerThumbs()
        case "more": loadMore()
        case "saved":
            savedButton.state = savedButton.state == .on ? .off : .on
            toggleSaved()
        default:
            if step.hasPrefix("source:"), let index = sourceMenu.itemArray.firstIndex(where: {
                $0.representedObject as? String == String(step.dropFirst(7)) }) {
                sourceMenu.selectItem(at: index)
                sourceChanged()
            }
        }
    }

    // MARK: Search

    func search(for query: String) {
        searchField.stringValue = query
        startSearch()
    }

    @objc private func startSearch() {
        let query = searchField.stringValue.trimmingCharacters(in: .whitespacesAndNewlines)
        guard let engine, !query.isEmpty else { return }
        lastQuery = query
        searchNumber += 1
        let number = searchNumber
        results = []
        hasMore = false
        loading = true
        mode = .search
        savedButton.state = .off
        showSource()
        reloadGrid()
        status.stringValue = "Searching"
        engine.search(source: sourceKey, query: query) { [weak self] result in
            guard let self, number == self.searchNumber else { return }
            self.show(result)
        }
    }

    private func loadMore() {
        guard let engine, mode == .search, hasMore, !loading else { return }
        loading = true
        let number = searchNumber
        engine.more { [weak self] result in
            guard let self, number == self.searchNumber else { return }
            self.show(result)
        }
    }

    private func show(_ result: Result<ResultPage, Error>) {
        loading = false
        switch result {
        case .failure(let error):
            hasMore = false
            status.stringValue = "Search failed. \(error.localizedDescription)"
        case .success(let page):
            hasMore = page.more
            results += page.items
            // A full reload, not insertItems: when the grid still has a reload waiting (new search,
            // source change, view switch), it counts the list after the append, and an insert on top
            // of that count stops the app with "invalid number of items in section 0".
            if mode == .search, !page.items.isEmpty { reloadGrid() }
            if !page.failed.isEmpty { showSource(failures: page.failed) }
            status.stringValue = results.isEmpty ? "No results" : "\(results.count) results"
        }
    }

    @objc private func scrolled() {
        let visible = scroll.contentView.bounds
        if visible.height > 0, grid.frame.height > visible.height, visible.maxY > grid.frame.height - 200 { loadMore() }
    }

    @objc private func toggleSaved() {
        mode = savedButton.state == .on ? .downloads : .search
        reloadGrid()
        if mode == .downloads {
            status.stringValue = saved.isEmpty ? "Nothing downloaded yet in this session." : "\(saved.count) downloaded in this session."
        } else {
            status.stringValue = results.isEmpty ? "Ready." : "\(results.count) results"
        }
    }

    /// Redraws the grid for the current list and keeps the selected image selected when it is in it.
    private func reloadGrid() {
        grid.reloadData()
        if let item = selectedItem {
            if let index = shown.firstIndex(where: { $0.id == item.id }) {
                grid.selectionIndexPaths = [IndexPath(item: index, section: 0)]
            } else if files[item.id] == nil {
                closePreview()
            }
        }
        updateButtons()
    }

    /// Lists an image in the Downloaded view, newest first.
    private func addSaved(_ item: ImageResult) {
        guard !saved.contains(where: { $0.id == item.id }) else { return }
        saved.insert(item, at: 0)
        savedButton.title = "Downloaded (\(saved.count))"
        if mode == .downloads { reloadGrid() }
    }

    // MARK: Selected image

    private func isCutout(_ item: ImageResult) -> Bool { item.id.hasPrefix("cutout:") }

    private func select(_ item: ImageResult) {
        let changed = selectedItem?.id != item.id
        selectedItem = item
        detailBox.isHidden = false
        titleLabel.stringValue = item.title
        showMeta(item)
        if changed { loadPreview(item) }
        updateButtons()
        if let image = files[item.id] {
            status.stringValue = "Saved as \(image.file.lastPathComponent). Drag the tile into Final Cut, or copy and paste."
        } else if downloading.contains(item.id) {
            status.stringValue = "Downloading \(item.title)"
        } else {
            status.stringValue = "Previewing \(item.title). Double-click or press Download to save it."
        }
    }

    /// Author, license, source and pixel size. Before a download the size is the one the source
    /// lists for the original, which a download size limit can reduce; after it, the saved file's.
    private func showMeta(_ item: ImageResult) {
        var bits: [String] = []
        let size = ResultTile.sizeText(item, file: files[item.id])
        if !size.isEmpty {
            if files[item.id] != nil {
                bits.append("Saved at \(size)")
            } else if let limit = downloader?.maxWidth, limit > 0, item.width > limit {
                bits.append("\(size) original, download limit \(limit) px")
            } else {
                bits.append(size)
            }
        }
        bits += [item.author, item.license, item.source].filter { !$0.isEmpty }
        meta.stringValue = bits.joined(separator: "  |  ")
        meta.toolTip = meta.stringValue
    }

    @objc private func closePreview() {
        selectedItem = nil
        previewNumber += 1
        preview.image = nil
        detailBox.isHidden = true
        grid.deselectAll(nil)
        updateButtons()
    }

    /// Shows the thumbnail at once, then a larger image when the source has one. The larger image
    /// is only shown; nothing is written to disk.
    private func loadPreview(_ item: ImageResult) {
        previewNumber += 1
        let number = previewNumber
        preview.image = nil
        if let image = files[item.id] {
            preview.image = NSImage(contentsOf: image.file)
            return
        }
        guard let engine else { return }
        var large = false
        if let thumb = URL(string: item.thumb) {
            fetchImage(thumb) { [weak self] image in
                guard let self, number == self.previewNumber, !large else { return }
                self.preview.image = image
            }
        }
        engine.resolve(id: item.id, maxWidth: 960) { [weak self] result in
            guard let self, number == self.previewNumber, case .success(let url) = result,
                  url.absoluteString != item.thumb, engine.previewable(url) else { return }
            self.fetchImage(url) { [weak self] image in
                guard let self, number == self.previewNumber else { return }
                large = true
                self.preview.image = image
            }
        }
    }

    /// Calls back on the main thread, and only when the address gave an image.
    private func fetchImage(_ url: URL, completion: @escaping (NSImage) -> Void) {
        guard let engine, ["http", "https"].contains(url.scheme ?? "") else { return }
        var request = URLRequest(url: url)
        request.setValue(engine.agent, forHTTPHeaderField: "User-Agent")
        engine.session.dataTask(with: request) { data, _, _ in
            guard let data, let image = NSImage(data: data) else { return }
            DispatchQueue.main.async { completion(image) }
        }.resume()
    }

    private func updateButtons() {
        let item = selectedItem
        let ready = item.map { files[$0.id] != nil } ?? false
        let busy = item.map { downloading.contains($0.id) } ?? false
        let retry = item.map { failed.contains($0.id) } ?? false
        downloadButton.title = busy ? "Saving\u{2026}" : ready ? "Saved" : retry ? "Retry" : "Download"
        downloadButton.isEnabled = item != nil && !ready && !busy
        copyButton.isEnabled = item != nil
        libraryButton.isEnabled = item != nil && !acting
        cutButton.isEnabled = item.map { !isCutout($0) } ?? false
        if acting || !Cutout.isAvailable { cutButton.isEnabled = false }
        showButton.isEnabled = ready
        pageButton.isEnabled = !(item?.pageUrl.isEmpty ?? true)
    }

    @objc private func doubleClicked(_ gesture: NSClickGestureRecognizer) {
        guard let path = grid.indexPathForItem(at: gesture.location(in: grid)), shown.indices.contains(path.item) else { return }
        let item = shown[path.item]
        grid.selectionIndexPaths = [path]
        select(item)
        ensureFile(item)
    }

    @objc private func downloadSelected() {
        if let item = selectedItem { ensureFile(item) }
    }

    /// Downloads the full image once and calls back with it, or with nil when that failed. A file
    /// that was deleted or moved since is downloaded again.
    private func ensureFile(_ item: ImageResult, then completion: ((DownloadedImage?) -> Void)? = nil) {
        guard let downloader else { completion?(nil); return }
        if let image = files[item.id] {
            if FileManager.default.fileExists(atPath: image.file.path) { completion?(image); return }
            files[item.id] = nil
            if isCutout(item) {
                status.stringValue = "\(image.file.lastPathComponent) is no longer in the folder. Cut it out again from the original."
                refresh(item)
                completion?(nil)
                return
            }
        }
        if let completion { waiting[item.id, default: []].append(completion) }
        guard !downloading.contains(item.id) else { return }
        downloading.insert(item.id)
        failed.remove(item.id)
        engine?.pin(item.id)
        refresh(item)
        status.stringValue = "Downloading \(item.title)"
        downloader.download(item) { [weak self] result in
            guard let self else { return }
            self.downloading.remove(item.id)
            var image: DownloadedImage?
            switch result {
            case .success(let done):
                image = done
                self.files[item.id] = done
                self.addSaved(item)
                self.status.stringValue = "Ready: \(done.file.lastPathComponent). Drag it into Final Cut, or copy and paste."
                if self.selectedItem?.id == item.id, let picture = NSImage(contentsOf: done.file) {
                    self.previewNumber += 1          // a slower web preview must not replace the saved file
                    self.preview.image = picture
                }
            case .failure(let error):
                self.failed.insert(item.id)
                self.status.stringValue = "Could not download. \(error.localizedDescription)"
            }
            self.refresh(item)
            for waiter in self.waiting.removeValue(forKey: item.id) ?? [] { waiter(image) }
        }
    }

    private func state(of item: ImageResult) -> ResultTile.State {
        if files[item.id] != nil { return .ready }
        return downloading.contains(item.id) ? .downloading : .idle
    }

    private func refresh(_ item: ImageResult) {
        if let index = shown.firstIndex(where: { $0.id == item.id }),
           let tile = grid.item(at: IndexPath(item: index, section: 0)) as? ResultTile {
            tile.update(item, state: state(of: item), file: files[item.id])
        }
        if selectedItem?.id == item.id { showMeta(item) }
        updateButtons()
    }

    @objc private func copySelected() {
        guard let item = selectedItem else { return }
        ensureFile(item) { [weak self] image in
            guard let self, let image else { return }
            let pasteboard = NSPasteboard.general
            pasteboard.clearContents()
            let written = pasteboard.writeObjects([FinalCutPasteboard.writer(for: image, item: item, as: .file)])
            self.status.stringValue = written
                ? "Copied. In Final Cut, press Option-V to connect it at the playhead."
                : "Could not copy the image."
        }
    }

    /// The nearest thing to the Premiere panel's "Add to bin": Final Cut imports an FCPXML file
    /// that lists the image in an event named "Image Finder".
    @objc private func addToLibrary() {
        guard let item = selectedItem, !acting else { return }
        acting = true
        updateButtons()
        ensureFile(item) { [weak self] image in
            guard let self else { return }
            guard let image else { self.finishAction(); return }
            let workspace = NSWorkspace.shared
            guard let finalCut = ["com.apple.FinalCut", "com.apple.FinalCutTrial"]
                .compactMap({ workspace.urlForApplication(withBundleIdentifier: $0) }).first else {
                self.status.stringValue = "Final Cut Pro was not found on this Mac."
                self.finishAction()
                return
            }
            do {
                let file = try FinalCutPasteboard.libraryFile(for: image, item: item)
                self.status.stringValue = "Sending \(image.file.lastPathComponent) to Final Cut"
                workspace.open([file], withApplicationAt: finalCut, configuration: NSWorkspace.OpenConfiguration()) { _, error in
                    DispatchQueue.main.async {
                        self.status.stringValue = error.map { "Final Cut did not open the import. \($0.localizedDescription)" }
                            ?? "Sent to Final Cut. Look for the Image Finder event in your library."
                        self.finishAction()
                    }
                }
            } catch {
                self.status.stringValue = "Add to library failed. \(error.localizedDescription)"
                self.finishAction()
            }
        }
    }

    private func finishAction() {
        acting = false
        updateButtons()
    }

    @objc private func cutOutSelected() {
        guard let item = selectedItem, !acting, !isCutout(item) else { return }
        acting = true
        updateButtons()
        ensureFile(item) { [weak self] image in
            guard let self else { return }
            guard let image, let downloader = self.downloader else { self.finishAction(); return }
            self.status.stringValue = "Removing the background"
            let trim = Settings.trim
            DispatchQueue.global(qos: .userInitiated).async {
                let made = Result { try Cutout.make(from: image.file, trim: trim) }
                DispatchQueue.main.async {
                    do {
                        let cut = try downloader.saveCutout(try made.get(), of: image, item: item)
                        let entry = ImageResult(id: "cutout:" + cut.file.lastPathComponent, title: "\(item.title) (cutout)",
                                                source: item.source, sourceKey: item.sourceKey, thumb: cut.file.absoluteString,
                                                pageUrl: item.pageUrl, author: item.author, license: item.license,
                                                width: cut.width, height: cut.height)
                        self.files[entry.id] = cut
                        self.addSaved(entry)
                        // Show it where it can be dragged from.
                        self.mode = .downloads
                        self.savedButton.state = .on
                        self.selectedItem = nil
                        self.reloadGrid()
                        if let index = self.saved.firstIndex(where: { $0.id == entry.id }) {
                            self.grid.selectionIndexPaths = [IndexPath(item: index, section: 0)]
                        }
                        self.select(entry)
                        self.status.stringValue = "Cutout saved as \(cut.file.lastPathComponent). Drag it into Final Cut, or copy and paste."
                    } catch {
                        self.status.stringValue = "Cut out failed. \(error.localizedDescription)"
                    }
                    self.finishAction()
                }
            }
        }
    }

    @objc private func showSelected() {
        if let item = selectedItem, let image = files[item.id] {
            NSWorkspace.shared.activateFileViewerSelecting([image.file])
        }
    }

    @objc private func openPage() {
        if let item = selectedItem, let url = URL(string: item.pageUrl), ["http", "https"].contains(url.scheme) {
            NSWorkspace.shared.open(url)
        }
    }
}

extension FinderViewController: NSCollectionViewDataSource, NSCollectionViewDelegate {
    func collectionView(_ collectionView: NSCollectionView, numberOfItemsInSection section: Int) -> Int { shown.count }

    func collectionView(_ collectionView: NSCollectionView, itemForRepresentedObjectAt indexPath: IndexPath) -> NSCollectionViewItem {
        let tile = collectionView.makeItem(withIdentifier: ResultTile.identifier, for: indexPath)
        if let tile = tile as? ResultTile, let engine, shown.indices.contains(indexPath.item) {
            let item = shown[indexPath.item]
            tile.show(item, state: state(of: item), file: files[item.id], session: engine.session, agent: engine.agent)
        }
        return tile
    }

    func collectionView(_ collectionView: NSCollectionView, didSelectItemsAt indexPaths: Set<IndexPath>) {
        if let index = indexPaths.first?.item, shown.indices.contains(index) { select(shown[index]) }
    }

    func collectionView(_ collectionView: NSCollectionView, canDragItemsAt indexPaths: Set<IndexPath>, with event: NSEvent) -> Bool {
        let ready = indexPaths.allSatisfy { shown.indices.contains($0.item) && files[shown[$0.item].id] != nil }
        if !ready { status.stringValue = "Double-click to download the image first, then drag it." }
        return ready
    }

    func collectionView(_ collectionView: NSCollectionView, pasteboardWriterForItemAt indexPath: IndexPath) -> NSPasteboardWriting? {
        guard shown.indices.contains(indexPath.item) else { return nil }
        let item = shown[indexPath.item]
        return files[item.id].map { FinalCutPasteboard.writer(for: $0, item: item, as: .fcpxml) }
    }

    func collectionView(_ collectionView: NSCollectionView, draggingSession session: NSDraggingSession,
                        endedAt screenPoint: NSPoint, dragOperation operation: NSDragOperation) {
        status.stringValue = operation.isEmpty ? "The drop was not accepted." : "The drop was accepted."
    }
}
