import SwiftUI

@main
struct AllergyScannerApp: App {
    @StateObject private var store = AppStore()

    var body: some Scene {
        WindowGroup {
            ContentView()
                .environmentObject(store)
                .tint(.teal)
        }
    }
}

struct ContentView: View {
    @EnvironmentObject var store: AppStore

    var body: some View {
        TabView {
            ScanTab().tabItem { Label("Scan", systemImage: "barcode.viewfinder") }
            ProfilesTab().tabItem { Label("Allergies", systemImage: "person.2") }
            HistoryTab().tabItem { Label("History", systemImage: "clock") }
            AllergyCardTab().tabItem { Label("Card", systemImage: "person.text.rectangle") }
        }
        .sheet(isPresented: .constant(store.needsOnboarding)) {
            OnboardingView().interactiveDismissDisabled()
        }
    }
}

struct OnboardingView: View {
    @EnvironmentObject var store: AppStore
    @State private var name = ""

    var body: some View {
        VStack(spacing: 20) {
            Spacer()
            Image(systemName: "checkmark.shield").font(.system(size: 64)).foregroundStyle(.teal)
            Text("Know before you eat").font(.largeTitle.bold()).multilineTextAlignment(.center)
            Text("Tell the app what you're allergic to, then scan food packages to get warned.")
                .multilineTextAlignment(.center).foregroundStyle(.secondary)
            TextField("Your name", text: $name).textFieldStyle(.roundedBorder).padding(.top)
            Button {
                _ = store.addProfile(named: name.trimmingCharacters(in: .whitespaces).isEmpty ? "Me" : name)
            } label: { Text("Continue").frame(maxWidth: .infinity) }
            .buttonStyle(.borderedProminent).controlSize(.large)
            Spacer()
            Text("Next, pick your allergies in the Allergies tab.").font(.footnote).foregroundStyle(.secondary)
        }
        .padding(28)
    }
}
