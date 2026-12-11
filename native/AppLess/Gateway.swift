import Foundation
import OpenUIIntelligentUI

struct Turn: Codable {
    let role: String
    let content: String
}

struct GatewayEvent: Decodable {
    let kind: String
    let text: String?
}

struct AppLessError: LocalizedError {
    let errorDescription: String?
    init(_ message: String) { errorDescription = message }
}

enum Gateway {
    static func endpoint(_ address: String) throws -> URL {
        guard let url = URL(string: address.trimmingCharacters(in: .whitespacesAndNewlines)),
              let host = url.host, url.user == nil, url.password == nil,
              url.query == nil, url.fragment == nil,
              url.scheme == "https" || (url.scheme == "http" && ["localhost", "127.0.0.1", "[::1]"].contains(host))
        else { throw AppLessError("Enter an HTTPS gateway URL, or use localhost in Simulator.") }
        return url.appendingPathComponent("screen")
    }

    @MainActor static func stream(_ messages: [Turn], address: String, receive: (GatewayEvent) -> Void) async throws {
        struct Request: Encodable {
            let messages: [Turn]
            let spec: String
        }
        var request = URLRequest(url: try endpoint(address))
        request.httpMethod = "POST"
        request.timeoutInterval = 120
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try JSONEncoder().encode(Request(messages: messages, spec: IntelligentUI.library.specJSON))
        let (bytes, response) = try await URLSession.shared.bytes(for: request)
        guard let http = response as? HTTPURLResponse, http.statusCode == 200 else {
            throw AppLessError("Gateway rejected the request (HTTP \((response as? HTTPURLResponse)?.statusCode ?? 0)).")
        }
        for try await line in bytes.lines where !line.isEmpty {
            try Task.checkCancellation()
            let event = try JSONDecoder().decode(GatewayEvent.self, from: Data(line.utf8))
            switch event.kind {
            case "done": return
            case "error": throw AppLessError(event.text ?? "Generation failed.")
            case "delta", "tool", "reset": receive(event)
            default: throw AppLessError("The gateway sent an unknown event.")
            }
        }
        throw AppLessError("The connection closed before the screen finished.")
    }
}
