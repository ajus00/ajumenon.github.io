import SwiftUI

struct HistoryTab: View {
    @EnvironmentObject var store: AppStore

    var body: some View {
        NavigationStack {
            List {
                if store.history.isEmpty {
                    ContentUnavailableCompat()
                }
                ForEach(store.history) { h in
                    NavigationLink {
                        ScrollView { ResultView(product: h.product).padding() }.navigationTitle("Result")
                    } label: {
                        HStack(spacing: 12) {
                            Circle().fill(h.worst.color).frame(width: 12, height: 12)
                            VStack(alignment: .leading) {
                                Text(h.product.name).font(.headline)
                                Text(h.date.formatted(date: .abbreviated, time: .shortened) + " · " +
                                     h.results.sorted { $0.key < $1.key }.map { "\($0.key): \($0.value.title)" }.joined(separator: ", "))
                                    .font(.footnote).foregroundStyle(.secondary)
                            }
                        }
                    }
                }
                .onDelete { store.history.remove(atOffsets: $0) }
            }
            .navigationTitle("History")
            .toolbar { if !store.history.isEmpty { Button("Clear") { store.history.removeAll() } } }
        }
    }
}

private struct ContentUnavailableCompat: View {
    var body: some View {
        VStack(spacing: 8) {
            Image(systemName: "clock").font(.largeTitle)
            Text("No scans yet").font(.headline)
            Text("Products you scan appear here, re-checked against your current allergies.").font(.subheadline)
        }
        .foregroundStyle(.secondary).frame(maxWidth: .infinity).padding(.vertical, 40)
    }
}
