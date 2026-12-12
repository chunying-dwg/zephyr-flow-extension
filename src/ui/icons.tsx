import type { ReactNode, SVGProps } from "react"

export type IconName =
  | "plus"
  | "pointer"
  | "hand"
  | "play"
  | "stop"
  | "undo"
  | "redo"
  | "image"
  | "media"
  | "text"
  | "sparkle"
  | "trash"
  | "open"
  | "newFile"
  | "reset"
  | "save"
  | "saveAs"
  | "copy"
  | "arrange"
  | "key"
  | "sun"
  | "moon"
  | "upload"
  | "download"
  | "caretDown"
  | "agent"
  | "close"
  | "eye"
  | "eyeOff"
  | "globe"
  | "loader"
  | "link"
  | "power"
  | "history"
  | "paste"

// Icon đặc: mặc định tô kín bằng `currentColor` (kế thừa màu chữ), không viền.
// Phần cần nét (đuôi mũi tên, tia nắng, dây nối) khai báo riêng bằng LINE; góc nhọn cần bo thì dùng ROUND.
const LINE: SVGProps<SVGPathElement> = {
  fill: "none",
  stroke: "currentColor",
  strokeLinecap: "round",
  strokeLinejoin: "round",
}
const ROUND: SVGProps<SVGPathElement> = {
  stroke: "currentColor",
  strokeLinejoin: "round",
}

const SHAPES: Record<IconName, ReactNode> = {
  plus: (
    <path d="M10 4.5a1 1 0 011-1h2a1 1 0 011 1V10h5.5a1 1 0 011 1v2a1 1 0 01-1 1H14v5.5a1 1 0 01-1 1h-2a1 1 0 01-1-1V14H4.5a1 1 0 01-1-1v-2a1 1 0 011-1H10z" />
  ),
  pointer: <path {...ROUND} strokeWidth={1.6} d="M5 3l14 7.5-6.2 1.9L10.5 19z" />,
  // Công cụ kéo vùng làm việc: mũi tên bốn hướng.
  hand: (
    <path
      {...ROUND}
      strokeWidth={1.2}
      d="M12 2l4 4h-3v5h5V8l4 4-4 4v-3h-5v5h3l-4 4-4-4h3v-5H6v3l-4-4 4-4v3h5V6H8z"
    />
  ),
  play: <path {...ROUND} strokeWidth={1.6} d="M7 4.5l12 7.5-12 7.5z" />,
  // Dừng: hình vuông đặc, bo góc bằng nét viền (cùng cách vẽ với `play`).
  stop: <path {...ROUND} strokeWidth={1.6} d="M6.5 6.5h11v11h-11z" />,
  undo: (
    <>
      <path d="M3 10l6-6v12z" />
      <path {...LINE} strokeWidth={3} d="M7.5 10H14a5.5 5.5 0 010 11h-4" />
    </>
  ),
  redo: (
    <>
      <path d="M21 10l-6-6v12z" />
      <path {...LINE} strokeWidth={3} d="M16.5 10H10a5.5 5.5 0 000 11h4" />
    </>
  ),
  // Ảnh: khung đặc, mặt trời và núi là phần khoét.
  image: (
    <path
      fillRule="evenodd"
      d="M5 3h14a2 2 0 012 2v14a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2zM8.5 6.7a1.9 1.9 0 100 3.8 1.9 1.9 0 000-3.8zM5.2 18.2l4.3-5 3 3.2 2.4-2.6 3.9 4.4z"
    />
  ),
  // Cổng "ảnh hoặc video": máy quay, để phân biệt với icon ảnh tĩnh ở tiêu đề node.
  media: (
    <>
      <rect x="2" y="6" width="14" height="12" rx="2.5" />
      <path d="M17.5 10.4l3.7-2.5a.8.8 0 011.3.7v6.8a.8.8 0 01-1.3.7l-3.7-2.5z" />
    </>
  ),
  text: <path d="M4 4h16v4h-1.5V6h-5v12H15v2H9v-2h1.5V6h-5v2H4z" />,
  sparkle: (
    <path
      {...ROUND}
      strokeWidth={1.2}
      d="M12 3l2.4 6.6L21 12l-6.6 2.4L12 21l-2.4-6.6L3 12l6.6-2.4z"
    />
  ),
  trash: (
    <>
      <path d="M9.5 3h5l.8 1.5H20a1 1 0 010 2H4a1 1 0 010-2h4.7z" />
      <path
        fillRule="evenodd"
        d="M5.4 9h13.2l-.8 10.3a2 2 0 01-2 1.7H8.2a2 2 0 01-2-1.7zM9.2 11.5V18h1.6v-6.5zM13.2 11.5V18h1.6v-6.5z"
      />
    </>
  ),
  open: (
    <path d="M3 7a2 2 0 012-2h4.2a2 2 0 011.5.7L12 7h7a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2z" />
  ),
  // Dự án mới: trang giấy gập góc, dấu cộng khoét ở giữa.
  newFile: (
    <path
      fillRule="evenodd"
      d="M6 2h8.2a2 2 0 011.4.6l3.8 3.8a2 2 0 01.6 1.4V20a2 2 0 01-2 2H6a2 2 0 01-2-2V4a2 2 0 012-2zM11 11h2v2.5h2.5v2H13V18h-2v-2.5H8.5v-2H11z"
    />
  ),
  // Đặt lại: mũi tên vòng ngược chiều kim đồng hồ (khác mũi tên gập của Hoàn tác).
  reset: (
    <>
      <path {...LINE} strokeWidth={3} d="M4.5 12.65A7.5 7.5 0 106.7 6.7" />
      <path d="M4.72 4.72l3.96 3.96-4.81.85z" />
    </>
  ),
  // Đĩa mềm: khung đặc, ô che và nhãn là phần khoét.
  save: (
    <path
      fillRule="evenodd"
      d="M5 3h11.2a2 2 0 011.4.6l2.8 2.8a2 2 0 01.6 1.4V19a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2zM7 5h8v3.5H7zM7 13h10v6H7z"
    />
  ),
  // Lưu thành: đĩa mềm có dấu cộng khoét ở giữa (bản lưu mới).
  saveAs: (
    <path
      fillRule="evenodd"
      d="M5 3h11.2a2 2 0 011.4.6l2.8 2.8a2 2 0 01.6 1.4V19a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2zM7 5h8v3.5H7zM11 12.5h2v2h2v2h-2v2h-2v-2H9v-2h2z"
    />
  ),
  copy: (
    <>
      <path d="M5.5 3h8A2.5 2.5 0 0116 5.5V6H8.5A2.5 2.5 0 006 8.5V16h-.5A2.5 2.5 0 013 13.5v-8A2.5 2.5 0 015.5 3z" />
      <rect x="8.5" y="8.5" width="12.5" height="12.5" rx="2.5" />
    </>
  ),
  // Agent: chip AI — thân chip bo tròn khoét chữ "AI", mỗi phía hai chân nối kết thúc bằng chấm tròn.
  agent: (
    <>
      <rect x="3.1" y="8.9" width="2.2" height="1.2" />
      <circle cx="2.1" cy="9.5" r="1.25" />
      <rect x="18.7" y="8.9" width="2.2" height="1.2" />
      <circle cx="21.9" cy="9.5" r="1.25" />
      <rect x="8.9" y="3.1" width="1.2" height="2.2" />
      <circle cx="9.5" cy="2.1" r="1.25" />
      <rect x="8.9" y="18.7" width="1.2" height="2.2" />
      <circle cx="9.5" cy="21.9" r="1.25" />
      <rect x="3.1" y="13.9" width="2.2" height="1.2" />
      <circle cx="2.1" cy="14.5" r="1.25" />
      <rect x="18.7" y="13.9" width="2.2" height="1.2" />
      <circle cx="21.9" cy="14.5" r="1.25" />
      <rect x="13.9" y="3.1" width="1.2" height="2.2" />
      <circle cx="14.5" cy="2.1" r="1.25" />
      <rect x="13.9" y="18.7" width="1.2" height="2.2" />
      <circle cx="14.5" cy="21.9" r="1.25" />
      <path
        fillRule="evenodd"
        d="M8.2 5h7.6A3.2 3.2 0 0119 8.2v7.6a3.2 3.2 0 01-3.2 3.2H8.2A3.2 3.2 0 015 15.8V8.2A3.2 3.2 0 018.2 5zM8.2 6.5a1.7 1.7 0 00-1.7 1.7v7.6a1.7 1.7 0 001.7 1.7h7.6a1.7 1.7 0 001.7-1.7V8.2a1.7 1.7 0 00-1.7-1.7z"
      />
      <path
        fillRule="evenodd"
        d="M7.95 15l2.15-6h1.3l2.15 6h-1.2l-.41-1.15H9.56L9.15 15zM10.2 12.6h1.1l-.55-1z"
      />
      <rect x="14.65" y="9" width="1.4" height="6" />
    </>
  ),
  close: <path {...LINE} strokeWidth={2.6} d="M6 6l12 12M18 6L6 18" />,
  // Sắp xếp: ba ô nối bằng đường gấp khúc (cột trái → cột phải).
  arrange: (
    <>
      <rect x="3" y="4" width="7" height="5.5" rx="1.5" />
      <rect x="3" y="14.5" width="7" height="5.5" rx="1.5" />
      <rect x="14" y="9.2" width="7" height="5.5" rx="1.5" />
      <path {...LINE} strokeWidth={2.2} d="M10 6.75h2.5v5.2H14M10 17.25h2.5v-5.3" />
    </>
  ),
  key: (
    <>
      <path fillRule="evenodd" d="M8 10a5 5 0 100 10 5 5 0 000-10zm0 3a2 2 0 110 4 2 2 0 010-4z" />
      <path {...LINE} strokeWidth={2.6} d="M11.5 11.5l9-9M17 6l3 3M14.5 8.5l2.2 2.2" />
    </>
  ),
  sun: (
    <>
      <circle cx="12" cy="12" r="4.6" />
      <path
        {...LINE}
        strokeWidth={2.2}
        d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"
      />
    </>
  ),
  upload: (
    <>
      <path {...ROUND} strokeWidth={1} d="M12 3l6.5 7.5H14V16h-4v-5.5H5.5z" />
      <path d="M4 16.5h2.5V19h11v-2.5H20V20a1.5 1.5 0 01-1.5 1.5h-13A1.5 1.5 0 014 20z" />
    </>
  ),
  // Mũi tên xổ xuống của ô chọn: tam giác đặc bo góc (thay cho dấu "v" mảnh của trình duyệt).
  caretDown: <path {...ROUND} strokeWidth={2} d="M6.5 9.5h11L12 16.5z" />,
  // Tải xuống: mũi tên chúc xuống khay (đối xứng với upload).
  download: (
    <>
      <path {...ROUND} strokeWidth={1} d="M12 16l-6.5-7.5H10V3h4v5.5h4.5z" />
      <path d="M4 16.5h2.5V19h11v-2.5H20V20a1.5 1.5 0 01-1.5 1.5h-13A1.5 1.5 0 014 20z" />
    </>
  ),
  moon: <path d="M20 14.5A8 8 0 019.5 4 8 8 0 1020 14.5z" />,
  // Mắt: viền hạnh nhân, đồng tử khoét lỗ rồi chấm tròn nhỏ ở giữa.
  eye: (
    <path
      fillRule="evenodd"
      d="M12 5c5 0 8.6 3.5 10 7-1.4 3.5-5 7-10 7S3.4 15.5 2 12c1.4-3.5 5-7 10-7zm0 3.2a3.8 3.8 0 100 7.6 3.8 3.8 0 000-7.6zm0 2.3a1.5 1.5 0 110 3 1.5 1.5 0 010-3z"
    />
  ),
  // Mắt gạch chéo: ẩn nội dung (nút Ẩn khóa).
  eyeOff: (
    <>
      <path
        fillRule="evenodd"
        d="M12 5c5 0 8.6 3.5 10 7-1.4 3.5-5 7-10 7S3.4 15.5 2 12c1.4-3.5 5-7 10-7zm0 3.2a3.8 3.8 0 100 7.6 3.8 3.8 0 000-7.6z"
      />
      <path {...LINE} strokeWidth={2.6} d="M4 4l16 16" />
    </>
  ),
  // Nút nguồn (bật/tắt node): vòng hở ở trên và một gạch đứng.
  power: (
    <>
      <path {...LINE} strokeWidth={2.4} d="M12 3.5v8" />
      <path {...LINE} strokeWidth={2.4} d="M7.2 6.6a7.5 7.5 0 109.6 0" />
    </>
  ),
  // Đường dẫn (video bằng URL): hai mắt xích nối nhau.
  link: (
    <path
      {...LINE}
      strokeWidth={2.4}
      d="M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1"
    />
  ),
  // Vòng chờ: vành mờ + cung sáng, quay bằng CSS (`.busy-spin`).
  loader: (
    <>
      <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth={3} opacity={0.25} />
      <path {...LINE} strokeWidth={3} d="M12 3a9 9 0 019 9" />
    </>
  ),
  // Quả địa cầu: nút đổi ngôn ngữ.
  globe: (
    <>
      <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth={2} />
      <path
        {...LINE}
        strokeWidth={2}
        d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3z"
      />
    </>
  ),
  // Dán: bảng kẹp giấy — thân viền nét, kẹp ở trên đặc.
  paste: (
    <>
      <path {...LINE} strokeWidth={2} d="M8 5H6.5a2 2 0 00-2 2v11.5a2 2 0 002 2h11a2 2 0 002-2V7a2 2 0 00-2-2H16" />
      <rect x="8" y="3" width="8" height="4.5" rx="1.5" />
    </>
  ),
  // Lịch sử: đồng hồ có cung tròn quay ngược chiều kim đồng hồ, đầu cung là mũi tên đặc chỉ vào chỗ hở.
  history: (
    <>
      <path {...LINE} strokeWidth={2.2} d="M5.11 10.7A7.5 7.5 0 1 0 9.94 4.95" />
      <path {...ROUND} strokeWidth={1} d="M6.93 6.04L10.9 7.58 8.98 2.32z" />
      <path {...LINE} strokeWidth={2} d="M12.5 8.3v4.2l3 1.8" />
    </>
  ),
}

/** Khung sát nét vẽ của từng icon `[x, y, rộng, cao]` trong hệ 24×24 (đã tính cả nét viền). Đo bằng ảnh, xem `icons.test.ts`. */
export const TIGHT_BOX: Partial<Record<IconName, readonly [number, number, number, number]>> = {
  plus: [3.5, 3.5, 17, 17],
  pointer: [4.2, 2.2, 15.6, 17.6],
  hand: [1.4, 1.4, 21.2, 21.2],
  play: [6.2, 3.7, 13.6, 16.6],
  stop: [5.7, 5.7, 12.6, 12.6],
  undo: [3, 4, 18, 18.5],
  redo: [3, 4, 18, 18.5],
  arrange: [3, 4, 18, 16],
  key: [3, 1.2, 18.8, 18.8],
  newFile: [4, 2, 16, 20],
  open: [3, 5, 18, 15],
  save: [3, 3, 18, 18],
  saveAs: [3, 3, 18, 18],
  history: [3.9, 1.83, 17.2, 18.78],
  reset: [3, 3.03, 17.98, 18.03],
  globe: [2, 2, 20, 20],
  sun: [1.4, 1.4, 21.2, 21.2],
  moon: [4.63, 4, 15.38, 15.38],
}

/** Bề rộng (px) mọi icon ở thanh công cụ khi dùng `fit`: icon nào cũng nhìn rộng bằng nhau, cao thấp theo hình dáng. */
export const FIT_WIDTH = 16

/**
 * Chỉnh riêng bề rộng của vài icon khi nhìn ảnh chụp thanh công cụ thấy lệch cảm nhận (mặc định mọi icon dùng `FIT_WIDTH`):
 * - `hand`: toàn nét mảnh nên trông nhẹ và nhỏ hơn các icon đặc → vẽ lớn hơn.
 * - `play`: mảng đặc, cao nhất thanh (tam giác) nên trông to hơn hẳn → vẽ nhỏ lại 2px.
 * - `pointer`: mũi tên chọn cũng là mảng đặc và cao → vẽ nhỏ lại 1px.
 */
export const FIT_WIDTH_BY_ICON: Partial<Record<IconName, number>> = {
  hand: 21,
  play: 14,
  pointer: 15,
}

/** Bề rộng vẽ của icon `fit`: `FIT_WIDTH`, trừ icon có trong `FIT_WIDTH_BY_ICON`. */
export function fitWidthOf(name: IconName): number {
  return FIT_WIDTH_BY_ICON[name] ?? FIT_WIDTH
}

/**
 * `fit`: cắt khung nhìn sát nét vẽ của icon (bảng `TIGHT_BOX`) rồi vẽ đúng `FIT_WIDTH` px bề rộng, nên các nút của thanh công cụ
 * không còn lệch nhau vì icon này chiếm 12/24 ô còn icon kia 20/24. Chỗ khác (menu, tiêu đề node…) vẫn dùng khung vuông 24×24 như cũ.
 */
export function Icon({ name, fit = false }: { name: IconName; fit?: boolean }) {
  const box = fit ? TIGHT_BOX[name] : undefined
  if (!box) {
    return (
      <svg className="icon" data-icon={name} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        {SHAPES[name]}
      </svg>
    )
  }
  const [x, y, w, h] = box
  const width = fitWidthOf(name)
  return (
    <svg
      className="icon icon--fit"
      data-icon={name}
      viewBox={`${x} ${y} ${w} ${h}`}
      width={width}
      height={Math.round(((width * h) / w) * 100) / 100}
      fill="currentColor"
      aria-hidden="true"
    >
      {SHAPES[name]}
    </svg>
  )
}
