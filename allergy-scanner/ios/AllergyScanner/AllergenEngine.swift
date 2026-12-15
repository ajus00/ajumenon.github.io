import Foundation

/// Same rules as the Python and web apps, driven by allergens.json.
struct AllergenDefinition: Codable, Identifiable, Hashable {
    let id: String
    let name: String
    let offTags: [String]
    let keywords: [String]
    let exclude: [String]
    enum CodingKeys: String, CodingKey { case id, name, keywords, exclude, offTags = "off_tags" }
}

private struct AllergenDB: Codable {
    let traceMarkers: [String]
    let allergens: [AllergenDefinition]
    enum CodingKeys: String, CodingKey { case allergens, traceMarkers = "trace_markers" }
}

enum AllergenEngine {
    private static let db: AllergenDB = {
        guard let url = Bundle.main.url(forResource: "allergens", withExtension: "json"),
              let data = try? Data(contentsOf: url),
              let db = try? JSONDecoder().decode(AllergenDB.self, from: data)
        else { fatalError("allergens.json missing from the app bundle") }
        return db
    }()

    static var all: [AllergenDefinition] { db.allergens }

    static func definition(for id: String) -> AllergenDefinition {
        if let d = db.allergens.first(where: { $0.id == id }) { return d }
        let term = id.replacingOccurrences(of: "custom:", with: "").trimmingCharacters(in: .whitespaces).lowercased()
        return AllergenDefinition(id: id, name: term.prefix(1).uppercased() + term.dropFirst(),
                                  offTags: ["en:" + term.replacingOccurrences(of: " ", with: "-")],
                                  keywords: term.hasSuffix("s") ? [term] : [term, term + "s"], exclude: [])
    }

    /// Typed text -> a built-in allergen id when it is a known word, else "custom:<term>".
    static func id(forTyped text: String) -> String {
        let t = text.trimmingCharacters(in: .whitespaces).lowercased()
        return db.allergens.first(where: { $0.keywords.contains(t) || $0.name.lowercased() == t })?.id ?? "custom:" + t
    }

    static func normalize(_ s: String) -> String {
        s.lowercased().replacingOccurrences(of: "_", with: " ")
            .replacingOccurrences(of: "\\s+", with: " ", options: .regularExpression)
    }

    static func splitTraces(_ text: String) -> (main: String, traces: String) {
        let t = normalize(text)
        let first = db.traceMarkers.compactMap { t.range(of: $0)?.lowerBound }.min()
        guard let first else { return (t, "") }
        return (String(t[..<first]), String(t[first...]))
    }

    private static func regex(_ word: String) -> NSRegularExpression {
        try! NSRegularExpression(pattern: "(^|[^a-z])" + NSRegularExpression.escapedPattern(for: word) + "(?![a-z])")
    }

    static func findKeywords(_ input: String, keywords: [String], exclude: [String]) -> [String] {
        var text = input
        for ex in exclude.sorted(by: { $0.count > $1.count }) {
            let template = "$1" + String(repeating: " ", count: ex.count)
            text = regex(ex).stringByReplacingMatches(in: text, range: NSRange(text.startIndex..., in: text), withTemplate: template)
        }
        var hits: [String] = []
        for kw in keywords where !hits.contains(kw) {
            if regex(kw).firstMatch(in: text, range: NSRange(text.startIndex..., in: text)) != nil { hits.append(kw) }
        }
        return hits
    }

    static func analyze(_ p: Product, allergens: [String: Severity]) -> AnalysisResult {
        if allergens.isEmpty { return .init(verdict: .unknown, findings: [], message: "This person has no allergies saved yet.") }
        if !p.hasData { return .init(verdict: .unknown, findings: [], message: "No ingredient or allergen information for this product. Read the label.") }

        let (main, traces) = splitTraces(p.ingredientsText)
        let aTags = Set(p.allergensTags.map { $0.lowercased() })
        let tTags = Set(p.tracesTags.map { $0.lowercased() })
        var findings: [Finding] = []

        for (id, severity) in allergens.sorted(by: { $0.key < $1.key }) {
            let d = definition(for: id)
            let tagHit = d.offTags.filter { aTags.contains($0) }
            let wordHit = findKeywords(main, keywords: d.keywords, exclude: d.exclude)
            if !tagHit.isEmpty || !wordHit.isEmpty {
                findings.append(.init(allergenID: id, name: d.name, severity: severity, kind: .contains, evidence: tagHit + wordHit))
                continue
            }
            let tTagHit = d.offTags.filter { tTags.contains($0) }
            let tWordHit = findKeywords(traces, keywords: d.keywords, exclude: d.exclude)
            if !tTagHit.isEmpty || !tWordHit.isEmpty {
                findings.append(.init(allergenID: id, name: d.name, severity: severity, kind: .mayContain, evidence: tTagHit + tWordHit))
            }
        }

        let contains = findings.filter { $0.kind == .contains }
        let severeTraces = findings.filter { $0.kind == .mayContain && $0.severity == .severe }
        if !contains.isEmpty || !severeTraces.isEmpty {
            var parts: [String] = []
            if !contains.isEmpty { parts.append("Contains " + contains.map(\.name).joined(separator: ", ") + ".") }
            if !severeTraces.isEmpty { parts.append("May contain " + severeTraces.map(\.name).joined(separator: ", ") + " (marked severe).") }
            return .init(verdict: .danger, findings: findings, message: "Do not eat. " + parts.joined(separator: " "))
        }
        if !findings.isEmpty {
            return .init(verdict: .caution, findings: findings, message: "Caution. May contain " + findings.map(\.name).joined(separator: ", ") + ".")
        }
        if p.ingredientsText.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
            return .init(verdict: .unknown, findings: [], message: "No listed allergens match, but the ingredient list is missing. Check the label.")
        }
        return .init(verdict: .safe, findings: [], message: "No matching allergens found. Always double-check the label.")
    }

    /// Barcode digits from a scanned EAN/UPC or a GS1 Digital Link QR code (https://…/01/<GTIN>).
    static func barcode(fromScan raw: String) -> String? {
        let s = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        if s.range(of: "^(\\d{8}|\\d{12,14})$", options: .regularExpression) != nil { return s }
        for pattern in ["/01/(\\d{8,14})", "\\(01\\)(\\d{14})"] {
            let re = try! NSRegularExpression(pattern: pattern)
            if let m = re.firstMatch(in: s, range: NSRange(s.startIndex..., in: s)), let r = Range(m.range(at: 1), in: s) {
                var g = String(s[r])
                if g.count == 14 && g.hasPrefix("0") { g.removeFirst() }
                return g
            }
        }
        return nil
    }
}
