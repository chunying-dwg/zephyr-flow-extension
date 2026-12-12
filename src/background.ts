// Service worker: bấm icon extension thì mở (hoặc đưa lên trước) cửa sổ editor.
// Service worker có thể bị Chrome tắt bất cứ lúc nào nên id cửa sổ được giữ
// trong chrome.storage.session thay vì biến toàn cục.

const EDITOR_WINDOW_KEY = "editorWindowId"

async function openEditor(): Promise<void> {
  const stored = await chrome.storage.session.get(EDITOR_WINDOW_KEY)
  const windowId: unknown = stored[EDITOR_WINDOW_KEY]

  if (typeof windowId === "number") {
    try {
      await chrome.windows.update(windowId, { focused: true })
      return
    } catch {
      // Cửa sổ đã đóng — mở cái mới bên dưới.
    }
  }

  const win = await chrome.windows.create({
    url: chrome.runtime.getURL("editor.html"),
    type: "popup",
    width: 1280,
    height: 800,
  })
  if (win?.id !== undefined) {
    await chrome.storage.session.set({ [EDITOR_WINDOW_KEY]: win.id })
  }
}

chrome.action.onClicked.addListener(() => {
  void openEditor()
})
