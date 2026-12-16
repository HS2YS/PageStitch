import Foundation
import SafariServices
import os

final class SafariWebExtensionHandler: NSObject, NSExtensionRequestHandling {
    private static let logger = Logger(
        subsystem: PageStitchConfig.extensionBundleIdentifier,
        category: "NativeMessaging"
    )

    func beginRequest(with context: NSExtensionContext) {
        let request = context.inputItems.first as? NSExtensionItem
        let payload = request?.userInfo?[SFExtensionMessageKey] as? [String: Any] ?? [:]
        let commandName = payload["command"] as? String ?? "unknown"
        Self.logger.debug("Handling native command: \(commandName, privacy: .public)")

        let router = NativeMessageRouter()
        let result = router.handle(payload)

        let response = NSExtensionItem()
        response.userInfo = [SFExtensionMessageKey: result]
        context.completeRequest(returningItems: [response], completionHandler: nil)
    }
}
