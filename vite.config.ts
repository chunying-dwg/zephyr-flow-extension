import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"

// Hai điểm vào: trang editor (HTML) và service worker. Service worker phải có tên cố định
// `background.js` vì manifest trỏ thẳng vào đó. `public/manifest.json` được chép nguyên sang dist/.
export default defineConfig({
  base: "./",
  plugins: [react()],
  build: {
    outDir: "dist",
    emptyOutDir: true,
    target: "es2022",
    rollupOptions: {
      input: {
        editor: "editor.html",
        background: "src/background.ts",
      },
      output: {
        entryFileNames: (chunk) =>
          chunk.name === "background" ? "background.js" : "assets/[name]-[hash].js",
      },
    },
  },
})
