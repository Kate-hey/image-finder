import AppKit

final class ResultTile: NSCollectionViewItem {
    static let identifier = NSUserInterfaceItemIdentifier("ResultTile")
    static let accent = NSColor(srgbRed: 0.25, green: 0.78, blue: 0.88, alpha: 1)

    enum State { case idle, downloading, ready }

    private let picture = NSImageView()
    private let caption = NSTextField(labelWithString: "")
    private let badge = NSTextField(labelWithString: "")
    private var thumbTask: URLSessionDataTask?

    var state: State = .idle {
        didSet {
            switch state {
            case .idle: badge.stringValue = ""
            case .downloading: badge.stringValue = " Downloading "
            case .ready: badge.stringValue = " Ready to drag "
            }
            badge.isHidden = state == .idle
        }
    }

    override var isSelected: Bool {
        didSet { view.layer?.borderColor = isSelected ? Self.accent.cgColor : NSColor.clear.cgColor }
    }

    override func loadView() {
        view = NSView()
        view.wantsLayer = true
        view.layer?.cornerRadius = 4
        view.layer?.borderWidth = 2
        view.layer?.borderColor = NSColor.clear.cgColor
        view.layer?.backgroundColor = NSColor(white: 0.16, alpha: 1).cgColor

        picture.imageScaling = .scaleProportionallyUpOrDown
        picture.unregisterDraggedTypes()
        picture.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
        picture.setContentCompressionResistancePriority(.defaultLow, for: .vertical)
        caption.font = .systemFont(ofSize: 10)
        caption.textColor = .secondaryLabelColor
        caption.lineBreakMode = .byTruncatingTail
        caption.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
        badge.font = .boldSystemFont(ofSize: 9)
        badge.textColor = .black
        badge.drawsBackground = true
        badge.backgroundColor = Self.accent
        badge.isHidden = true

        for child in [picture, caption, badge] {
            child.translatesAutoresizingMaskIntoConstraints = false
            view.addSubview(child)
        }
        NSLayoutConstraint.activate([
            picture.topAnchor.constraint(equalTo: view.topAnchor, constant: 4),
            picture.leadingAnchor.constraint(equalTo: view.leadingAnchor, constant: 4),
            picture.trailingAnchor.constraint(equalTo: view.trailingAnchor, constant: -4),
            picture.bottomAnchor.constraint(equalTo: caption.topAnchor, constant: -3),
            caption.leadingAnchor.constraint(equalTo: view.leadingAnchor, constant: 6),
            caption.trailingAnchor.constraint(equalTo: view.trailingAnchor, constant: -6),
            caption.bottomAnchor.constraint(equalTo: view.bottomAnchor, constant: -4),
            badge.topAnchor.constraint(equalTo: view.topAnchor, constant: 6),
            badge.leadingAnchor.constraint(equalTo: view.leadingAnchor, constant: 6)
        ])
    }

    override func prepareForReuse() {
        super.prepareForReuse()
        thumbTask?.cancel()
        thumbTask = nil
        picture.image = nil
        state = .idle
    }

    func show(_ item: ImageResult, state: State, session: URLSession, agent: String) {
        caption.stringValue = item.title
        view.toolTip = "\(item.title)\n\(item.source)\n\(item.license)"
        self.state = state
        guard let url = URL(string: item.thumb) else { return }
        if url.isFileURL {               // a cutout made here: its thumbnail is the saved file
            picture.image = NSImage(contentsOf: url)
            return
        }
        var request = URLRequest(url: url)
        request.setValue(agent, forHTTPHeaderField: "User-Agent")
        var task: URLSessionDataTask?
        task = session.dataTask(with: request) { [weak self] data, _, _ in
            guard let data, let image = NSImage(data: data) else { return }
            DispatchQueue.main.async {
                guard let self, self.thumbTask === task else { return }
                self.picture.image = image
            }
        }
        thumbTask = task
        task?.resume()
    }
}
