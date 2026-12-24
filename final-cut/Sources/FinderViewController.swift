import AppKit

/// The whole panel: search bar, results grid, and a bar for the selected image.
/// The same controller is the window of the test app and the view of the Final Cut extension.
class FinderViewController: NSViewController {
    private var engine: SearchEngine?
    private var downloader: Downloader?
    private var results: [ImageResult] = []
    private var downloads: [String: DownloadedImage] = [:]
    private var downloading: Set<String> = []
    private var hasMore = false
    private var loading = false
    private var searchNumber = 0

    private let searchField = NSSearchField()
    private let sourceMenu = NSPopUpButton()
    private let grid = NSCollectionView()
    private let scroll = NSScrollView()
    private let detail = NSTextField(labelWithString: "Click selects, double-click downloads.")
    private let status = NSTextField(labelWithString: "")
    private let downloadButton = NSButton(title: "Download", target: nil, action: nil)
    private let copyButton = NSButton(title: "Copy for Final Cut", target: nil, action: nil)
    private let showButton = NSButton(title: "Show in Finder", target: nil, action: nil)
    private let pageButton = NSButton(title: "Source page", target: nil, action: nil)

    override func loadView() {
        view = NSView(frame: NSRect(x: 0, y: 0, width: 620, height: 640))
        view.appearance = NSAppearance(named: .darkAqua)
        view.wantsLayer = true
        view.layer?.backgroundColor = NSColor(white: 0.11, alpha: 1).cgColor

        searchField.placeholderString = "Search images"
        searchField.sendsWholeSearchString = true
        searchField.target = self
        searchField.action = #selector(startSearch)

        let layout = NSCollectionViewFlowLayout()
        layout.itemSize = NSSize(width: 138, height: 124)
        layout.minimumInteritemSpacing = 6
        layout.minimumLineSpacing = 6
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
        NotificationCenter.default.addObserver(self, selector: #selector(scrolled),
                                               name: NSView.boundsDidChangeNotification, object: scroll.contentView)

        for label in [detail, status] {
            label.font = .systemFont(ofSize: 11)
            label.lineBreakMode = .byTruncatingTail
            label.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
        }
        status.textColor = .secondaryLabelColor
        for (button, action) in [(downloadButton, #selector(downloadSelected)), (copyButton, #selector(copySelected)),
                                 (showButton, #selector(showSelected)), (pageButton, #selector(openPage))] {
            button.target = self
            button.action = action
            button.bezelStyle = .rounded
            button.controlSize = .small
            button.font = .systemFont(ofSize: 11)
        }

        let top = NSStackView(views: [searchField, sourceMenu])
        let buttons = NSStackView(views: [downloadButton, copyButton, showButton, pageButton])
        let column = NSStackView(views: [top, scroll, detail, buttons, status])
        column.orientation = .vertical
        column.alignment = .leading
        column.spacing = 8
        column.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(column)
        NSLayoutConstraint.activate([
            column.topAnchor.constraint(equalTo: view.topAnchor, constant: 10),
            column.leadingAnchor.constraint(equalTo: view.leadingAnchor, constant: 10),
            column.trailingAnchor.constraint(equalTo: view.trailingAnchor, constant: -10),
            column.bottomAnchor.constraint(equalTo: view.bottomAnchor, constant: -10),
            top.widthAnchor.constraint(equalTo: column.widthAnchor),
            scroll.widthAnchor.constraint(equalTo: column.widthAnchor),
            detail.widthAnchor.constraint(lessThanOrEqualTo: column.widthAnchor),
            status.widthAnchor.constraint(lessThanOrEqualTo: column.widthAnchor)
        ])
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        do {
            guard let scripts = Bundle(for: FinderViewController.self).resourceURL?.appendingPathComponent("js") else {
                throw FinderError("The search code is missing from the app")
            }
            let engine = try SearchEngine(scripts: scripts)
            self.engine = engine
            downloader = Downloader(engine: engine, folder: try Downloader.defaultFolder())
            for source in engine.sources {
                sourceMenu.addItem(withTitle: source.label)
                sourceMenu.lastItem?.representedObject = source.key
            }
        } catch {
            status.stringValue = error.localizedDescription
        }
        updateButtons()
    }

    // MARK: Search

    func search(for query: String) {
        searchField.stringValue = query
        startSearch()
    }

    @objc private func startSearch() {
        let query = searchField.stringValue.trimmingCharacters(in: .whitespacesAndNewlines)
        guard let engine, !query.isEmpty else { return }
        searchNumber += 1
        let number = searchNumber
        results = []
        downloads = [:]
        downloading = []
        hasMore = false
        loading = true
        grid.reloadData()
        updateButtons()
        status.stringValue = "Searching"
        engine.search(source: sourceMenu.selectedItem?.representedObject as? String ?? "all", query: query) { [weak self] result in
            guard let self, number == self.searchNumber else { return }
            self.show(result)
        }
    }

    private func loadMore() {
        guard let engine, hasMore, !loading else { return }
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
            let first = results.count
            results += page.items
            grid.insertItems(at: Set((first..<results.count).map { IndexPath(item: $0, section: 0) }))
            var text = results.isEmpty ? "No results" : "\(results.count) results"
            if !page.failed.isEmpty { text += ". Not available: " + page.failed.joined(separator: "; ") }
            status.stringValue = text
        }
    }

    @objc private func scrolled() {
        let visible = scroll.contentView.bounds
        if visible.height > 0, grid.frame.height > visible.height, visible.maxY > grid.frame.height - 200 { loadMore() }
    }

    // MARK: Selected image

    private var selected: ImageResult? {
        guard let index = grid.selectionIndexPaths.first?.item, results.indices.contains(index) else { return nil }
        return results[index]
    }

    private func updateButtons() {
        let item = selected
        let ready = item.map { downloads[$0.id] != nil } ?? false
        downloadButton.isEnabled = item.map { !ready && !downloading.contains($0.id) } ?? false
        copyButton.isEnabled = ready
        showButton.isEnabled = ready
        pageButton.isEnabled = !(item?.pageUrl.isEmpty ?? true)
        if let item {
            detail.stringValue = [item.title, item.author, item.license, item.source].filter { !$0.isEmpty }.joined(separator: " | ")
        } else {
            detail.stringValue = "Click selects, double-click downloads."
        }
    }

    @objc private func doubleClicked(_ gesture: NSClickGestureRecognizer) {
        guard let path = grid.indexPathForItem(at: gesture.location(in: grid)), results.indices.contains(path.item) else { return }
        grid.selectionIndexPaths = [path]
        updateButtons()
        download(results[path.item])
    }

    @objc private func downloadSelected() {
        if let item = selected { download(item) }
    }

    private func download(_ item: ImageResult) {
        guard let downloader, downloads[item.id] == nil, !downloading.contains(item.id) else { return }
        let number = searchNumber
        downloading.insert(item.id)
        refresh(item)
        status.stringValue = "Downloading \(item.title)"
        downloader.download(item) { [weak self] result in
            guard let self, number == self.searchNumber else { return }
            self.downloading.remove(item.id)
            switch result {
            case .success(let image):
                self.downloads[item.id] = image
                self.status.stringValue = "Ready: \(image.file.lastPathComponent). Drag it into Final Cut."
            case .failure(let error):
                self.status.stringValue = "Could not download. \(error.localizedDescription)"
            }
            self.refresh(item)
        }
    }

    private func state(of item: ImageResult) -> ResultTile.State {
        if downloads[item.id] != nil { return .ready }
        return downloading.contains(item.id) ? .downloading : .idle
    }

    private func refresh(_ item: ImageResult) {
        if let index = results.firstIndex(where: { $0.id == item.id }),
           let tile = grid.item(at: IndexPath(item: index, section: 0)) as? ResultTile {
            tile.state = state(of: item)
        }
        updateButtons()
    }

    @objc private func copySelected() {
        guard let item = selected, let image = downloads[item.id] else { return }
        let pasteboard = NSPasteboard.general
        pasteboard.clearContents()
        let written = pasteboard.writeObjects([FinalCutPasteboard.writer(for: image, item: item, as: .file)])
        status.stringValue = written
            ? "Copied. In Final Cut, press Option-V to connect it at the playhead."
            : "Could not copy the image."
    }

    @objc private func showSelected() {
        if let item = selected, let image = downloads[item.id] {
            NSWorkspace.shared.activateFileViewerSelecting([image.file])
        }
    }

    @objc private func openPage() {
        if let item = selected, let url = URL(string: item.pageUrl), ["http", "https"].contains(url.scheme) {
            NSWorkspace.shared.open(url)
        }
    }
}

extension FinderViewController: NSCollectionViewDataSource, NSCollectionViewDelegate {
    func collectionView(_ collectionView: NSCollectionView, numberOfItemsInSection section: Int) -> Int { results.count }

    func collectionView(_ collectionView: NSCollectionView, itemForRepresentedObjectAt indexPath: IndexPath) -> NSCollectionViewItem {
        let tile = collectionView.makeItem(withIdentifier: ResultTile.identifier, for: indexPath)
        if let tile = tile as? ResultTile, let engine {
            let item = results[indexPath.item]
            tile.show(item, state: state(of: item), session: engine.session, agent: engine.agent)
        }
        return tile
    }

    func collectionView(_ collectionView: NSCollectionView, didSelectItemsAt indexPaths: Set<IndexPath>) { updateButtons() }
    func collectionView(_ collectionView: NSCollectionView, didDeselectItemsAt indexPaths: Set<IndexPath>) { updateButtons() }

    func collectionView(_ collectionView: NSCollectionView, canDragItemsAt indexPaths: Set<IndexPath>, with event: NSEvent) -> Bool {
        let ready = indexPaths.allSatisfy { downloads[results[$0.item].id] != nil }
        if !ready { status.stringValue = "Double-click to download the image first, then drag it." }
        return ready
    }

    func collectionView(_ collectionView: NSCollectionView, pasteboardWriterForItemAt indexPath: IndexPath) -> NSPasteboardWriting? {
        let item = results[indexPath.item]
        return downloads[item.id].map { FinalCutPasteboard.writer(for: $0, item: item, as: .fcpxml) }
    }

    func collectionView(_ collectionView: NSCollectionView, draggingSession session: NSDraggingSession,
                        endedAt screenPoint: NSPoint, dragOperation operation: NSDragOperation) {
        status.stringValue = operation.isEmpty ? "The drop was not accepted." : "The drop was accepted."
    }
}
