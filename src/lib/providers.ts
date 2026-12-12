// Các nhà cung cấp sinh ảnh/video. Mỗi hãng có khóa API riêng và bộ model riêng (xem `gen-models.ts`); không còn dịch vụ trung gian.
// Thêm hãng mới = thêm một dòng ở đây + một `KeySlot` (storage.ts) + một client (như kling.ts / gemini.ts) + model ở gen-models.ts.

export const PROVIDER_IDS = ["kling", "gemini"] as const
export type ProviderId = (typeof PROVIDER_IDS)[number]

export type ProviderInfo = { id: ProviderId; label: string }

export const PROVIDERS: readonly ProviderInfo[] = [
  { id: "kling", label: "Kling AI" },
  { id: "gemini", label: "Google Gemini" },
]

export function isProviderId(value: unknown): value is ProviderId {
  return typeof value === "string" && (PROVIDER_IDS as readonly string[]).includes(value)
}

export function providerLabel(id: ProviderId): string {
  return PROVIDERS.find((provider) => provider.id === id)?.label ?? id
}
