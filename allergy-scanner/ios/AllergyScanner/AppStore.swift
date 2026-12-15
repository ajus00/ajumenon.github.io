import Foundation
import SwiftUI

/// Profiles, history and an offline product cache, saved as JSON in the app's Documents folder.
@MainActor
final class AppStore: ObservableObject {
    struct Saved: Codable {
        var profiles: [Profile]
        var activeID: UUID?
        var checkEveryone: Bool
        var history: [HistoryEntry]
        var cache: [String: Product]
    }

    @Published var profiles: [Profile] = [] { didSet { save() } }
    @Published var activeID: UUID? { didSet { save() } }
    @Published var checkEveryone = false { didSet { save() } }
    @Published var history: [HistoryEntry] = [] { didSet { save() } }
    private var cache: [String: Product] = [:]
    private var loading = true

    private let url = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
        .appendingPathComponent("allergy-scanner.json")

    init() {
        if let data = try? Data(contentsOf: url), let s = try? JSONDecoder().decode(Saved.self, from: data) {
            profiles = s.profiles; activeID = s.activeID; checkEveryone = s.checkEveryone
            history = s.history; cache = s.cache
        }
        loading = false
    }

    var needsOnboarding: Bool { profiles.isEmpty }

    var active: Profile? {
        get { profiles.first { $0.id == activeID } ?? profiles.first }
        set {
            guard let newValue, let i = profiles.firstIndex(where: { $0.id == newValue.id }) else { return }
            profiles[i] = newValue
        }
    }

    /// The people a scan is checked for.
    var targets: [Profile] { checkEveryone ? profiles : (active.map { [$0] } ?? []) }

    func addProfile(named name: String) -> Profile {
        let p = Profile(name: name)
        profiles.append(p)
        activeID = p.id
        return p
    }

    func delete(_ p: Profile) {
        profiles.removeAll { $0.id == p.id }
        if activeID == p.id { activeID = profiles.first?.id }
    }

    func results(for product: Product) -> [(Profile, AnalysisResult)] {
        targets.map { ($0, AllergenEngine.analyze(product, allergens: $0.allergens)) }
    }

    func record(_ product: Product, _ results: [(Profile, AnalysisResult)]) {
        guard !product.barcode.isEmpty else { return }
        history.removeAll { $0.product.barcode == product.barcode }
        history.insert(HistoryEntry(product: product, results: Dictionary(results.map { ($0.0.name, $0.1.verdict) }, uniquingKeysWith: { a, _ in a })), at: 0)
        if history.count > 100 { history.removeLast(history.count - 100) }
    }

    func cached(_ code: String) -> Product? { cache[code] }
    func cache(_ p: Product) { cache[p.barcode] = p; save() }

    private func save() {
        guard !loading else { return }
        let s = Saved(profiles: profiles, activeID: activeID, checkEveryone: checkEveryone, history: history, cache: cache)
        try? JSONEncoder().encode(s).write(to: url, options: .atomic)
    }
}
