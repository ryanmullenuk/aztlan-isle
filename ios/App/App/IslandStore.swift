import Foundation
import StoreKit
import WebKit

/// The game's purchases: the Full Island (one non-consumable that opens every settlement stage
/// after Village) and pearl packs (consumables).
///
/// The game page asks through the "store" message handler and awaits the reply:
/// - `{ cmd: "state" | "buy" | "restore" }` answers `{ owned, price, message? }` (the Full Island);
/// - `{ cmd: "packs", ids }` answers `{ prices, grants }`: each pack's price, and any bought pack the
///   game hasn't confirmed yet;
/// - `{ cmd: "buyPack", id }` answers `{ grant: { tx, product } }` when bought (or `{ message }`);
/// - `{ cmd: "finish", tx }`: the game has added and saved the pack's pearls, so the App Store can
///   forget the transaction. Until then it comes back at every launch.
/// Purchases that arrive by themselves (Ask to Buy approved, a refund, a purchase on another
/// device) are pushed to the page through `window.aztlanStore(state)`.
/// Shared by the iPhone/iPad app and the Mac app (the same bundle ID, so one purchase covers both).
@MainActor
final class IslandStore: NSObject, WKScriptMessageHandlerWithReply {
    static let productID = "games.redhead.aztlanisle.fullisland"

    /// The page to tell about purchases that arrive by themselves.
    weak var webView: WKWebView?

    private var product: Product?
    private var owned = false
    private var updates: Task<Void, Never>?
    private var packs: [String: Product] = [:]
    /// Bought packs waiting for the game to add their pearls (by transaction ID).
    private var unconfirmed: [String: Transaction] = [:]

    private static func isPack(_ id: String) -> Bool { id.hasPrefix("games.redhead.aztlanisle.pearls.") }

    override init() {
        super.init()
        updates = Task { [weak self] in
            for await result in Transaction.updates {
                guard case .verified(let transaction) = result else { continue }
                if IslandStore.isPack(transaction.productID) {
                    // Refunded: nothing to add, and the App Store needn't offer it again.
                    if transaction.revocationDate != nil { await transaction.finish(); continue }
                    // Pearls: the game adds them first, then says to finish.
                    self?.pushGrant(transaction)
                    continue
                }
                await transaction.finish()
                await self?.refreshEntitlements()
                self?.push()
            }
        }
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage, replyHandler: @escaping @MainActor @Sendable (Any?, String?) -> Void) {
        let body = message.body as? [String: Any] ?? [:]
        let cmd = body["cmd"] as? String ?? "state"
        Task { @MainActor in
            switch cmd {
            case "packs":
                replyHandler(await self.loadPacks(body["ids"] as? [String] ?? []), nil)
                return
            case "buyPack":
                replyHandler(await self.buyPack(body["id"] as? String ?? ""), nil)
                return
            case "finish":
                await self.finish(body["tx"] as? String ?? "")
                replyHandler([String: Any](), nil)
                return
            default: break
            }
            var note: String?
            switch cmd {
            case "buy": note = await self.buy()
            case "restore": note = await self.restore()
            default: await self.load()
            }
            replyHandler(self.state(note), nil)
        }
    }

    private func state(_ message: String? = nil) -> [String: Any] {
        var s: [String: Any] = ["owned": owned]
        if let price = product?.displayPrice { s["price"] = price }
        if let message { s["message"] = message }
        return s
    }

    /// Tell the page (a purchase arrived, or was refunded).
    private func push() {
        guard let data = try? JSONSerialization.data(withJSONObject: state()),
              let json = String(data: data, encoding: .utf8) else { return }
        webView?.evaluateJavaScript("window.aztlanStore && window.aztlanStore(\(json))", completionHandler: nil)
    }

    // MARK: Pearl packs

    private func grant(_ t: Transaction) -> [String: Any] {
        let tx = String(t.id)
        unconfirmed[tx] = t
        return ["tx": tx, "product": t.productID]
    }

    /// A pack bought outside a purchase the game started (Ask to Buy approved): hand it over.
    private func pushGrant(_ t: Transaction) {
        guard let data = try? JSONSerialization.data(withJSONObject: ["grants": [grant(t)]]),
              let json = String(data: data, encoding: .utf8) else { return }
        webView?.evaluateJavaScript("window.aztlanStore && window.aztlanStore(\(json))", completionHandler: nil)
    }

    /// Each pack's price, and bought packs the game hasn't confirmed (a purchase interrupted last time).
    private func loadPacks(_ ids: [String]) async -> [String: Any] {
        if let found = try? await Product.products(for: ids) {
            for p in found { packs[p.id] = p }
        }
        var grants: [[String: Any]] = []
        for await result in Transaction.unfinished {
            guard case .verified(let t) = result, Self.isPack(t.productID) else { continue }
            if t.revocationDate != nil { await t.finish() } else { grants.append(grant(t)) }
        }
        var prices: [String: String] = [:]
        for (id, p) in packs { prices[id] = p.displayPrice }
        return ["prices": prices, "grants": grants]
    }

    private func buyPack(_ id: String) async -> [String: Any] {
        if packs[id] == nil, let p = try? await Product.products(for: [id]).first { packs[id] = p }
        guard let product = packs[id] else { return ["message": "The App Store isn't available right now. Please try again in a moment."] }
        do {
            switch try await product.purchase() {
            case .success(let verification):
                guard case .verified(let t) = verification else { return ["message": "The purchase couldn't be verified."] }
                return ["grant": grant(t)]
            case .pending:
                return ["message": "Your purchase is waiting for approval."]
            case .userCancelled:
                return [:]
            @unknown default:
                return [:]
            }
        } catch {
            return ["message": error.localizedDescription]
        }
    }

    /// The game has added and saved the pearls: the App Store can forget this purchase.
    private func finish(_ tx: String) async {
        if let t = unconfirmed.removeValue(forKey: tx) {
            await t.finish()
            return
        }
        for await result in Transaction.unfinished {
            if case .verified(let t) = result, String(t.id) == tx { await t.finish() }
        }
    }

    // MARK: Full Island

    private func load() async {
        if product == nil { product = try? await Product.products(for: [Self.productID]).first }
        await refreshEntitlements()
    }

    private func refreshEntitlements() async {
        var has = false
        for await result in Transaction.currentEntitlements {
            if case .verified(let t) = result, t.productID == Self.productID, t.revocationDate == nil { has = true }
        }
        owned = has
    }

    /// Buy it. Returns a line for the player, or nil (bought, or cancelled).
    private func buy() async -> String? {
        await load()
        if owned { return nil }
        guard let product else { return "The App Store isn't available right now. Please try again in a moment." }
        do {
            switch try await product.purchase() {
            case .success(let verification):
                if case .verified(let t) = verification { await t.finish() }
                await refreshEntitlements()
                return owned ? nil : "The purchase couldn't be confirmed. Please try Restore purchases."
            case .pending:
                return "Your purchase is waiting for approval."
            case .userCancelled:
                return nil
            @unknown default:
                return nil
            }
        } catch {
            return error.localizedDescription
        }
    }

    /// Restore an earlier purchase. Returns a line for the player only when something went wrong.
    private func restore() async -> String? {
        do {
            try await AppStore.sync()
        } catch {
            return error.localizedDescription
        }
        await load()
        return nil
    }
}
