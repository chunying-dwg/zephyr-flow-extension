// Quyền truy cập tên miền của video tham chiếu (chỉ khi model gửi video TRỰC TIẾP, tức Gemini Omni: extension phải tự tải video về).
//
// Trang của extension chỉ tải được URL tùy ý nếu có quyền truy cập tên miền đó (không thì bị chặn bởi CORS: nhiều chỗ lưu video không bật CORS).
// Thay vì xin quyền mọi trang web ngay khi cài, manifest chỉ khai `optional_host_permissions` và extension xin đúng tên miền của video vào lúc chạy,
// một lần cho mỗi tên miền (Chrome nhớ). Hộp thoại xin quyền chỉ hiện khi bấm Chạy (cần thao tác của người dùng). Không bao giờ xin quyền nếu model
// không cần tải video (Kling tự tải URL, extension không động tới).
// Phần xin quyền nhận `PermissionsApi` để kiểm thử bằng bản giả. Ngoài môi trường extension (không có chrome.permissions) thì bỏ qua, để fetch tự chịu quy tắc của trang.

export type PermissionsApi = {
  contains: (query: { origins: string[] }) => Promise<boolean>
  request: (query: { origins: string[] }) => Promise<boolean>
}

/** Mẫu quyền (match pattern) của tên miền chứa `url`: `https://host[:port]/*`. URL hỏng hoặc không phải http(s) thì null. */
export function originPattern(url: string): string | null {
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return null
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null
  return `${parsed.protocol}//${parsed.host}/*`
}

/** Các mẫu quyền của một danh sách URL, bỏ trùng, giữ thứ tự xuất hiện. */
export function originPatterns(urls: readonly string[]): string[] {
  const patterns: string[] = []
  for (const url of urls) {
    const pattern = originPattern(url)
    if (pattern !== null && !patterns.includes(pattern)) patterns.push(pattern)
  }
  return patterns
}

/** Chưa có (hoặc người dùng từ chối) quyền truy cập các tên miền này. `hosts` là `host[:port]` để hiện cho người dùng (không có đường dẫn / query). */
export class HostAccessError extends Error {
  constructor(readonly hosts: string[]) {
    super(`host access denied: ${hosts.join(", ")}`)
    this.name = "HostAccessError"
  }
}

function defaultApi(): PermissionsApi | undefined {
  return typeof chrome !== "undefined" && chrome.permissions ? chrome.permissions : undefined
}

/**
 * Bảo đảm extension có quyền tải các URL này; chưa có thì xin MỘT lần cho tất cả tên miền còn thiếu. Ném `HostAccessError` nếu bị từ chối
 * hoặc không xin được (Chrome chỉ cho xin ngay sau thao tác của người dùng).
 */
export async function ensureHostAccess(
  urls: readonly string[],
  api: PermissionsApi | undefined = defaultApi()
): Promise<void> {
  const patterns = originPatterns(urls)
  if (patterns.length === 0 || api === undefined) return
  const hosts = patterns.map((pattern) => new URL(pattern.replace("/*", "/")).host)
  try {
    if (await api.contains({ origins: patterns })) return
  } catch {
    // Không kiểm được thì thử xin luôn.
  }
  let granted = false
  try {
    granted = await api.request({ origins: patterns })
  } catch {
    granted = false
  }
  if (!granted) throw new HostAccessError(hosts)
}
