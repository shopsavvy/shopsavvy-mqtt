import { ShopSavvyDataAPI, type ProductWithOffers } from "@shopsavvy/sdk"

let client: ShopSavvyDataAPI | null = null

export function getClient({ apiKey }: { apiKey: string }): ShopSavvyDataAPI {
  if (!client) {
    client = new ShopSavvyDataAPI({ apiKey })
  }
  return client
}

export interface ProductPriceData {
  productId: string
  title: string
  lowestPrice: number | null
  currency: string
  retailer: string | null
  availability: string | null
  offerCount: number
  url: string | null
  timestamp: string
}

export async function fetchProductPrices({ apiKey, productIds }: {
  apiKey: string
  productIds: string[]
}): Promise<ProductPriceData[]> {
  const api = getClient({ apiKey })
  const response = await api.getCurrentOffersBatch(productIds)
  const products: ProductWithOffers[] = response.data ?? []

  return products.map(product => {
    const offers = (product.offers ?? []).filter(o => o.price && o.price > 0)
    const bestOffer = offers.sort((a, b) => (a.price ?? Infinity) - (b.price ?? Infinity))[0]

    return {
      productId: product.shopsavvy,
      title: product.title,
      lowestPrice: bestOffer?.price ?? null,
      currency: bestOffer?.currency ?? "USD",
      retailer: bestOffer?.retailer ?? null,
      availability: bestOffer?.availability ?? null,
      offerCount: offers.length,
      url: bestOffer?.URL ?? null,
      timestamp: new Date().toISOString(),
    }
  })
}
