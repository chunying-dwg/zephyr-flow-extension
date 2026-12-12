import type { MediaKind } from "../types"

// Ảnh mặc định của ô kết quả khi chưa có gì: khung có mặt trời và hai dãy núi. Chế độ video thêm nút phát.
// Chỉ dùng màu của giao diện (xem .art-* trong styles.css) nên tự đổi theo chế độ sáng/tối.
export function PreviewArt({ mode }: { mode: MediaKind }) {
  return (
    <svg className="preview-art" viewBox="0 0 120 90" aria-hidden="true">
      <rect className="art-frame" x="2" y="2" width="116" height="86" rx="10" />
      <circle className="art-sun" cx="38" cy="29" r="9" />
      <path
        className="art-far"
        d="M2 78L32 46l24 22 28-30 34 30v10a10 10 0 01-10 10H12A10 10 0 012 78z"
      />
      <path
        className="art-near"
        d="M2 78l26-16 22 14 24-18 44 20a10 10 0 01-10 10H12A10 10 0 012 78z"
      />
      {mode === "video" ? (
        <>
          <circle className="art-badge" cx="60" cy="45" r="16" />
          <path className="art-play" d="M55 36.5l16 8.5-16 8.5z" />
        </>
      ) : null}
    </svg>
  )
}
