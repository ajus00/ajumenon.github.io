import Foundation

enum Severity: String, Codable, CaseIterable, Identifiable {
    case mild, moderate, severe
    var id: String { rawValue }
    var label: String { rawValue.capitalized }
}

enum Verdict: String, Codable {
    case danger, caution, unknown, safe
    var rank: Int {
        switch self {
        case .danger: return 0
        case .caution: return 1
        case .unknown: return 2
        case .safe: return 3
        }
    }
    var title: String {
        switch self {
        case .danger: return "Not safe"
        case .caution: return "Caution"
        case .unknown: return "Not sure"
        case .safe: return "Looks safe"
        }
    }
    var symbol: String {
        switch self {
        case .danger: return "exclamationmark.triangle.fill"
        case .caution: return "exclamationmark.circle.fill"
        case .unknown: return "questionmark.circle.fill"
        case .safe: return "checkmark.seal.fill"
        }
    }
}

struct Product: Codable, Hashable {
    var barcode = ""
    var name = ""
    var brand = ""
    var ingredientsText = ""
    var allergensTags: [String] = []
    var tracesTags: [String] = []
    var imageURL: String = ""

    var hasData: Bool {
        !ingredientsText.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || !allergensTags.isEmpty || !tracesTags.isEmpty
    }
}

struct Finding: Hashable, Identifiable {
    enum Kind { case contains, mayContain }
    let allergenID: String
    let name: String
    let severity: Severity
    let kind: Kind
    let evidence: [String]
    var id: String { allergenID }
}

struct AnalysisResult {
    let verdict: Verdict
    let findings: [Finding]
    let message: String
}

struct Profile: Codable, Identifiable, Hashable {
    var id = UUID()
    var name: String
    /// allergen id (or "custom:<term>") -> severity
    var allergens: [String: Severity] = [:]
    var medication = ""
    var contact = ""
    var notes = ""
}

struct HistoryEntry: Codable, Identifiable {
    var id = UUID()
    var product: Product
    var date = Date()
    var results: [String: Verdict]   // person name -> verdict
    var worst: Verdict { results.values.min { $0.rank < $1.rank } ?? .unknown }
}
