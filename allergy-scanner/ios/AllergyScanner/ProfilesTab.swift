import SwiftUI

struct ProfilesTab: View {
    @EnvironmentObject var store: AppStore
    @State private var newName = ""
    @State private var adding = false

    var body: some View {
        NavigationStack {
            List {
                Section {
                    ForEach(store.profiles) { p in
                        NavigationLink(value: p.id) {
                            VStack(alignment: .leading) {
                                Text(p.name).font(.headline)
                                Text(p.allergens.isEmpty ? "No allergies yet"
                                     : p.allergens.keys.map { AllergenEngine.definition(for: $0).name }.sorted().joined(separator: ", "))
                                    .font(.subheadline).foregroundStyle(.secondary).lineLimit(2)
                            }
                        }
                    }
                    .onDelete { idx in idx.map { store.profiles[$0] }.forEach(store.delete) }
                } footer: { Text("Add each person in your family. Scans can be checked for everyone at once.") }
            }
            .navigationTitle("Allergies")
            .navigationDestination(for: UUID.self) { id in ProfileEditor(id: id) }
            .toolbar { Button { adding = true } label: { Label("Add person", systemImage: "plus") } }
            .alert("Add a person", isPresented: $adding) {
                TextField("Name", text: $newName)
                Button("Add") { if !newName.isEmpty { _ = store.addProfile(named: newName); newName = "" } }
                Button("Cancel", role: .cancel) {}
            }
        }
    }
}

struct ProfileEditor: View {
    @EnvironmentObject var store: AppStore
    let id: UUID
    @State private var custom = ""

    private var binding: Binding<Profile> {
        Binding(get: { store.profiles.first { $0.id == id } ?? Profile(name: "") },
                set: { new in if let i = store.profiles.firstIndex(where: { $0.id == id }) { store.profiles[i] = new } })
    }

    var body: some View {
        let p = binding
        Form {
            Section("Name") { TextField("Name", text: p.name) }
            Section {
                ForEach(AllergenEngine.all) { a in row(id: a.id, name: a.name, p: p) }
            } header: { Text("Common allergens") } footer: { Text("Choose severe if even traces are dangerous. \"May contain\" warnings then show as Not safe.") }
            Section("Other allergies") {
                ForEach(p.wrappedValue.allergens.keys.filter { $0.hasPrefix("custom:") }.sorted(), id: \.self) { k in
                    row(id: k, name: AllergenEngine.definition(for: k).name, p: p)
                }
                HStack {
                    TextField("e.g. kiwi, coconut", text: $custom).onSubmit(addCustom)
                    Button("Add", action: addCustom).disabled(custom.isEmpty)
                }
            }
            Section("Emergency info (for the allergy card)") {
                TextField("Emergency medication, e.g. EpiPen in bag", text: p.medication)
                TextField("Emergency contact name and phone", text: p.contact)
                TextField("Notes for helpers", text: p.notes)
            }
        }
        .navigationTitle(p.wrappedValue.name)
    }

    private func row(id: String, name: String, p: Binding<Profile>) -> some View {
        let on = Binding(get: { p.wrappedValue.allergens[id] != nil },
                         set: { p.wrappedValue.allergens[id] = $0 ? .severe : nil })
        return VStack(alignment: .leading) {
            Toggle(name, isOn: on)
            if on.wrappedValue {
                Picker("Severity", selection: Binding(get: { p.wrappedValue.allergens[id] ?? .severe },
                                                      set: { p.wrappedValue.allergens[id] = $0 })) {
                    ForEach(Severity.allCases) { Text($0.label).tag($0) }
                }.pickerStyle(.segmented)
            }
        }
    }

    private func addCustom() {
        for t in custom.split(separator: ",").map({ $0.trimmingCharacters(in: .whitespaces) }) where !t.isEmpty {
            binding.wrappedValue.allergens[AllergenEngine.id(forTyped: t)] = .severe
        }
        custom = ""
    }
}
