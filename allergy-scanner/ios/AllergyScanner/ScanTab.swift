import SwiftUI
import PhotosUI

struct ScanTab: View {
    @EnvironmentObject var store: AppStore
    @State private var scanning = false
    @State private var typedCode = ""
    @State private var pasted = ""
    @State private var showPaste = false
    @State private var photo: PhotosPickerItem?
    @State private var product: Product?
    @State private var status: String?
    @State private var loading = false

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 20) {
                    peoplePicker
                    scannerBox
                    HStack {
                        Button { scanning.toggle() } label: {
                            Label(scanning ? "Stop camera" : "Start camera", systemImage: "camera")
                        }.buttonStyle(.borderedProminent).disabled(!ScannerView.isAvailable)
                        PhotosPicker(selection: $photo, matching: .images) { Label("Photo", systemImage: "photo") }
                            .buttonStyle(.bordered)
                        Button { showPaste = true } label: { Label("Paste", systemImage: "doc.on.clipboard") }
                            .buttonStyle(.bordered)
                    }
                    HStack {
                        TextField("Or type the barcode number", text: $typedCode)
                            .keyboardType(.numberPad).textFieldStyle(.roundedBorder)
                        Button("Check") { handle(typedCode) }.buttonStyle(.bordered)
                            .disabled(typedCode.filter(\.isNumber).count < 8)
                    }
                    if loading { ProgressView("Looking up product…").frame(maxWidth: .infinity) }
                    if let status { Text(status).foregroundStyle(.secondary) }
                    if let product { ResultView(product: product) }
                }
                .padding()
            }
            .navigationTitle("Scan food")
            .sheet(isPresented: $showPaste) { pasteSheet }
            .onChange(of: photo) { item in
                guard let item else { return }
                Task {
                    defer { photo = nil }
                    if let data = try? await item.loadTransferable(type: Data.self), let img = UIImage(data: data),
                       let code = await PhotoBarcodeReader.read(img) { handle(code) }
                    else { status = "No barcode or QR code found in that photo." }
                }
            }
        }
    }

    private var peoplePicker: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("Checking for").font(.subheadline).foregroundStyle(.secondary)
            ScrollView(.horizontal, showsIndicators: false) {
                HStack {
                    ForEach(store.profiles) { p in
                        chip(p.name, on: !store.checkEveryone && store.active?.id == p.id) {
                            store.checkEveryone = false; store.activeID = p.id
                        }
                    }
                    if store.profiles.count > 1 {
                        chip("Everyone", on: store.checkEveryone) { store.checkEveryone = true }
                    }
                }
            }
        }
    }

    private func chip(_ title: String, on: Bool, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(title).padding(.horizontal, 16).padding(.vertical, 10)
                .background(on ? Color.teal : Color(.secondarySystemFill), in: Capsule())
                .foregroundStyle(on ? .white : .primary)
        }.buttonStyle(.plain)
    }

    @ViewBuilder private var scannerBox: some View {
        ZStack {
            RoundedRectangle(cornerRadius: 20).fill(.black)
            if scanning {
                ScannerView { code in
                    scanning = false
                    handle(code)
                }
                .clipShape(RoundedRectangle(cornerRadius: 20))
            } else {
                VStack(spacing: 10) {
                    Image(systemName: "barcode.viewfinder").font(.system(size: 44))
                    Text(ScannerView.isAvailable ? "Tap Start camera and point at a barcode or QR code"
                         : "Camera scanning isn't available on this device. Use a photo or type the number.")
                        .multilineTextAlignment(.center).font(.subheadline)
                }.foregroundStyle(.gray).padding()
            }
        }
        .frame(height: 280)
    }

    private var pasteSheet: some View {
        NavigationStack {
            Form {
                Section("Ingredient list from the package") {
                    TextEditor(text: $pasted).frame(minHeight: 180)
                }
            }
            .navigationTitle("Check ingredients")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { showPaste = false } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Check") {
                        product = Product(name: "Pasted ingredients", ingredientsText: pasted)
                        status = nil; showPaste = false; notify()
                    }.disabled(pasted.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                }
            }
        }
    }

    private func handle(_ raw: String) {
        status = nil
        if let code = AllergenEngine.barcode(fromScan: raw) {
            Task { await lookup(code) }
        } else if raw.count > 15 && !raw.lowercased().hasPrefix("http") {
            product = Product(name: "Text from QR code", ingredientsText: raw); notify()
        } else {
            product = nil; status = "This code isn't a food barcode: \(raw)"
        }
    }

    private func lookup(_ code: String) async {
        loading = true; product = nil
        defer { loading = false }
        do {
            if let p = try await FoodLookup.product(barcode: code) {
                store.cache(p); show(p)
            } else {
                status = "Product \(code) isn't in Open Food Facts yet. Tap Paste to check the ingredient list instead."
            }
        } catch {
            if let p = store.cached(code) { status = "Offline: showing the saved copy."; show(p) }
            else { status = error.localizedDescription }
        }
    }

    private func show(_ p: Product) {
        product = p
        store.record(p, store.results(for: p))
        notify()
    }

    private func notify() {
        guard let product else { return }
        let worst = store.results(for: product).map { pair in pair.1.verdict }.min { a, b in a.rank < b.rank }
        let gen = UINotificationFeedbackGenerator()
        switch worst {
        case .danger: gen.notificationOccurred(.error)
        case .caution: gen.notificationOccurred(.warning)
        case .safe: gen.notificationOccurred(.success)
        default: break
        }
    }
}
