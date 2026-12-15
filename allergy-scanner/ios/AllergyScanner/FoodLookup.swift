import Foundation

/// Product lookup in the free Open Food Facts database.
enum FoodLookup {
    enum LookupError: LocalizedError {
        case offline
        var errorDescription: String? { "Could not reach the product database. Check your connection." }
    }

    private struct Response: Decodable {
        let status: Int
        let product: OFFProduct?
    }
    private struct OFFProduct: Decodable {
        let product_name: String?
        let brands: String?
        let ingredients_text: String?
        let ingredients_text_en: String?
        let allergens_tags: [String]?
        let traces_tags: [String]?
        let image_front_small_url: String?
    }

    static func product(barcode: String) async throws -> Product? {
        let fields = "product_name,brands,ingredients_text,ingredients_text_en,allergens_tags,traces_tags,image_front_small_url"
        guard let url = URL(string: "https://world.openfoodfacts.org/api/v2/product/\(barcode).json?fields=\(fields)") else { return nil }
        var req = URLRequest(url: url, timeoutInterval: 12)
        req.setValue("AllergyScanner/1.0 (iOS)", forHTTPHeaderField: "User-Agent")
        let data: Data, response: URLResponse
        do { (data, response) = try await URLSession.shared.data(for: req) } catch { throw LookupError.offline }
        let code = (response as? HTTPURLResponse)?.statusCode ?? 0
        guard code == 200 || code == 404 else { throw LookupError.offline }
        guard let r = try? JSONDecoder().decode(Response.self, from: data), r.status == 1, let p = r.product else { return nil }
        let ingredients = (p.ingredients_text_en?.isEmpty == false ? p.ingredients_text_en : p.ingredients_text) ?? ""
        return Product(barcode: barcode, name: p.product_name?.isEmpty == false ? p.product_name! : "Unnamed product",
                       brand: p.brands ?? "", ingredientsText: ingredients,
                       allergensTags: p.allergens_tags ?? [], tracesTags: p.traces_tags ?? [],
                       imageURL: p.image_front_small_url ?? "")
    }
}
