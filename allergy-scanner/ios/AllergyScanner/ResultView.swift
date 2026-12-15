import SwiftUI

struct ResultView: View {
    @EnvironmentObject var store: AppStore
    let product: Product

    var body: some View {
        let results = store.results(for: product)
        let worst = results.min { a, b in a.1.verdict.rank < b.1.verdict.rank }
        VStack(alignment: .leading, spacing: 16) {
            HStack(spacing: 14) {
                if let url = URL(string: product.imageURL), !product.imageURL.isEmpty {
                    AsyncImage(url: url) { $0.resizable().scaledToFit() } placeholder: { Color(.secondarySystemFill) }
                        .frame(width: 60, height: 60).clipShape(RoundedRectangle(cornerRadius: 12))
                }
                VStack(alignment: .leading) {
                    Text(product.name).font(.title3.bold())
                    Text([product.brand, product.barcode].filter { !$0.isEmpty }.joined(separator: " · "))
                        .font(.footnote).foregroundStyle(.secondary)
                }
            }
            if let worst {
                let person = worst.0, r = worst.1
                VStack(alignment: .leading, spacing: 10) {
                    Image(systemName: r.verdict.symbol).font(.system(size: 36))
                    Text(r.verdict.title).font(.largeTitle.bold())
                    Text((results.count > 1 ? person.name + ": " : "") + r.message)
                }
                .foregroundStyle(.white).padding(22).frame(maxWidth: .infinity, alignment: .leading)
                .background(r.verdict.color.gradient, in: RoundedRectangle(cornerRadius: 24))
                .accessibilityElement(children: .combine)
            }
            ForEach(Array(results.enumerated()), id: \.offset) { item in
                let person = item.element.0, r = item.element.1
                if results.count > 1 {
                    HStack { Text(person.name).bold(); Spacer(); Text(r.verdict.title).foregroundStyle(r.verdict.color) }
                }
                ForEach(r.findings) { f in
                    HStack {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(f.name).bold() + Text("  \(f.severity.rawValue)").foregroundColor(.secondary).font(.footnote)
                            Text("Found: " + f.evidence.map { $0.replacingOccurrences(of: "en:", with: "") }.joined(separator: ", "))
                                .font(.footnote).foregroundStyle(.secondary)
                        }
                        Spacer()
                        Text(f.kind == .contains ? "Contains" : "May contain").font(.footnote.bold())
                            .padding(.horizontal, 10).padding(.vertical, 4)
                            .background((f.kind == .contains ? Color.red : Color.orange).opacity(0.15), in: Capsule())
                            .foregroundStyle(f.kind == .contains ? .red : .orange)
                    }
                    .padding(14).background(Color(.secondarySystemBackground), in: RoundedRectangle(cornerRadius: 14))
                }
            }
            if !product.ingredientsText.isEmpty {
                DisclosureGroup("Ingredients") { Text(product.ingredientsText).font(.callout).foregroundStyle(.secondary) }
            }
            if !product.barcode.isEmpty, let url = URL(string: "https://world.openfoodfacts.org/product/\(product.barcode)") {
                Link("Open product page", destination: url)
            }
            Text("Always read the label. Product data can be wrong or out of date.").font(.footnote).foregroundStyle(.secondary)
        }
    }
}

extension Verdict {
    var color: Color {
        switch self {
        case .danger: return .red
        case .caution: return .orange
        case .safe: return .green
        case .unknown: return .gray
        }
    }
}
