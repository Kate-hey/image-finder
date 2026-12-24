import Foundation
import JavaScriptCore

struct ImageResult: Decodable {
    let id, title, source, sourceKey, thumb, pageUrl, author, license: String
    let width, height: Int
}

struct ResultPage: Decodable {
    let items: [ImageResult]
    let more: Bool
    let failed: [String]
}

struct ImageSource: Decodable {
    let key, label: String
}

struct FinderError: LocalizedError {
    let message: String
    init(_ message: String) { self.message = message }
    var errorDescription: String? { message }
}

/// Runs the Premiere panel's search code (src/providers.js, src/util.js) unchanged in JavaScriptCore.
/// Use from the main thread only.
final class SearchEngine {
    private let context: JSContext
    private let api: JSValue
    let agent: String
    let session: URLSession

    init(scripts: URL) throws {
        guard let context = JSContext() else { throw FinderError("JavaScriptCore did not start") }
        self.context = context

        for (name, file) in [("providersModule", "providers.js"), ("utilModule", "util.js")] {
            let code = try String(contentsOf: scripts.appendingPathComponent(file), encoding: .utf8)
            context.evaluateScript(
                "globalThis.\(name) = (function () { const module = { exports: {} };\n\(code)\nreturn module.exports; })();")
        }

        let configuration = URLSessionConfiguration.default
        configuration.timeoutIntervalForRequest = 30
        let session = URLSession(configuration: configuration)
        self.session = session

        let nativeFetch: @convention(block) (String, String, JSValue) -> Void = { address, headersJSON, callback in
            guard let url = URL(string: address) else {
                callback.call(withArguments: [0, "", "Bad address: \(address)"])
                return
            }
            var request = URLRequest(url: url)
            let headers = (try? JSONDecoder().decode([String: String].self, from: Data(headersJSON.utf8))) ?? [:]
            if let agent = headers["Api-User-Agent"] { request.setValue(agent, forHTTPHeaderField: "User-Agent") }
            for (key, value) in headers { request.setValue(value, forHTTPHeaderField: key) }
            session.dataTask(with: request) { data, response, error in
                DispatchQueue.main.async {
                    if let error {
                        callback.call(withArguments: [0, "", error.localizedDescription])
                        return
                    }
                    let status = (response as? HTTPURLResponse)?.statusCode ?? 0
                    let body = String(decoding: data ?? Data(), as: UTF8.self)
                    callback.call(withArguments: [status, body, NSNull()])
                }
            }.resume()
        }
        context.setObject(nativeFetch, forKeyedSubscript: "nativeFetch" as NSString)

        context.evaluateScript(
            try String(contentsOf: scripts.appendingPathComponent("bridge.js"), encoding: .utf8))
        if let exception = context.exception { throw FinderError("Search code did not load: \(exception)") }
        guard let api = context.objectForKeyedSubscript("ImageFinder"), api.isObject else {
            throw FinderError("Search code did not load")
        }
        self.api = api
        self.agent = api.forProperty("agent").toString()
    }

    var sources: [ImageSource] {
        let json = api.invokeMethod("sources", withArguments: []).toString() ?? "[]"
        return (try? JSONDecoder().decode([ImageSource].self, from: Data(json.utf8))) ?? []
    }

    func search(source: String, query: String, completion: @escaping (Result<ResultPage, Error>) -> Void) {
        api.invokeMethod("search", withArguments: [source, query, pageCallback(completion)])
    }

    func more(completion: @escaping (Result<ResultPage, Error>) -> Void) {
        api.invokeMethod("more", withArguments: [pageCallback(completion)])
    }

    func resolve(id: String, maxWidth: Int, completion: @escaping (Result<URL, Error>) -> Void) {
        let done = callback { result in
            completion(result.flatMap { text in
                guard let url = URL(string: text) else { return .failure(FinderError("Bad file address: \(text)")) }
                return .success(url)
            })
        }
        api.invokeMethod("resolve", withArguments: [id, maxWidth, done])
    }

    /// File extension the panel's own type check gives, or "" for a type it does not accept.
    func fileExtension(data: Data, contentType: String, url: URL) -> String {
        let head = data.prefix(64).map { Int($0) }
        return api.invokeMethod("fileExt", withArguments: [head, contentType, url.absoluteString]).toString() ?? ""
    }

    func fileName(title: String, sourceKey: String, ext: String) -> String {
        api.invokeMethod("fileName", withArguments: [title, sourceKey, ext]).toString() ?? "image\(ext)"
    }

    /// One line for CREDITS.txt, in the Premiere panel's format.
    func creditLine(for item: ImageResult, file: String) -> String {
        let credit = ["file": file, "title": item.title, "author": item.author, "license": item.license,
                      "source": item.source, "pageUrl": item.pageUrl]
        let json = (try? JSONEncoder().encode(credit)).map { String(decoding: $0, as: UTF8.self) } ?? "{}"
        return api.invokeMethod("creditLine", withArguments: [json]).toString() ?? file
    }

    private func pageCallback(_ completion: @escaping (Result<ResultPage, Error>) -> Void) -> Any {
        callback { result in
            completion(result.flatMap { text in
                Result { try JSONDecoder().decode(ResultPage.self, from: Data(text.utf8)) }
            })
        }
    }

    /// A JS function (error, text) that calls back into Swift.
    private func callback(_ handler: @escaping (Result<String, Error>) -> Void) -> Any {
        let block: @convention(block) (JSValue, JSValue) -> Void = { error, value in
            if error.isString {
                handler(.failure(FinderError(error.toString())))
            } else {
                handler(.success(value.toString()))
            }
        }
        return JSValue(object: block, in: context) as Any
    }
}
