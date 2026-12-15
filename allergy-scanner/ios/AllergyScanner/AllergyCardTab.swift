import SwiftUI

/// A card to show restaurant staff, teachers or carers.
struct AllergyCardTab: View {
    @EnvironmentObject var store: AppStore

    var body: some View {
        NavigationStack {
            ScrollView {
                if let p = store.active {
                    VStack(alignment: .leading, spacing: 16) {
                        Text("Food allergies").font(.subheadline).foregroundStyle(.secondary)
                        Text(p.name).font(.largeTitle.bold())
                        Text("Please make sure my food does not contain:")
                        ForEach(p.allergens.sorted { $0.key < $1.key }, id: \.key) { item in
                            HStack(alignment: .firstTextBaseline) {
                                Text("•")
                                Text(AllergenEngine.definition(for: item.key).name).font(.title2.bold())
                                Text("(\(item.value.rawValue))").foregroundStyle(.secondary)
                            }
                        }
                        Text("Shared pans, oil, knives and boards can also make me ill. Please tell me if you are unsure.")
                            .bold().foregroundStyle(.red).padding().frame(maxWidth: .infinity, alignment: .leading)
                            .background(Color.red.opacity(0.1), in: RoundedRectangle(cornerRadius: 12))
                        if !p.medication.isEmpty { Text("In an emergency: ").bold() + Text(p.medication + ". Call emergency services.") }
                        if !p.contact.isEmpty { Text("Emergency contact: ").bold() + Text(p.contact) }
                        if !p.notes.isEmpty { Text("Notes: ").bold() + Text(p.notes) }
                    }
                    .padding(24)
                    .background(Color(.systemBackground), in: RoundedRectangle(cornerRadius: 24))
                    .shadow(color: .black.opacity(0.15), radius: 20, y: 10)
                    .padding()
                }
            }
            .background(Color(.secondarySystemBackground))
            .navigationTitle("Allergy card")
            .toolbar {
                if let p = store.active {
                    ShareLink(item: cardText(p)) { Label("Share", systemImage: "square.and.arrow.up") }
                }
            }
        }
    }

    private func cardText(_ p: Profile) -> String {
        var s = "Food allergies: \(p.name)\nPlease make sure my food does not contain:\n"
        s += p.allergens.sorted { $0.key < $1.key }.map { "• \(AllergenEngine.definition(for: $0.key).name) (\($0.value.rawValue))" }.joined(separator: "\n")
        s += "\nShared pans, oil, knives and boards can also make me ill."
        if !p.medication.isEmpty { s += "\nIn an emergency: \(p.medication). Call emergency services." }
        if !p.contact.isEmpty { s += "\nEmergency contact: \(p.contact)" }
        return s
    }
}
