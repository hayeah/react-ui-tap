import { join } from "node:path";
import { app, BrowserWindow } from "electron";

// Plain Electron main process. React + the tap runtime live entirely in the
// renderer (see src/renderer), so there's nothing tap-specific here.

function createWindow(): void {
  const win = new BrowserWindow({
    width: 700,
    height: 560,
    title: "react-native-tap — electron",
    webPreferences: {
      preload: join(__dirname, "../preload/index.js"),
      sandbox: false,
    },
  });

  // electron-vite serves the renderer from a dev server in `dev`, and from a
  // built file otherwise.
  const devURL = process.env["ELECTRON_RENDERER_URL"];
  if (devURL) {
    win.loadURL(devURL);
  } else {
    win.loadFile(join(__dirname, "../renderer/index.html"));
  }
}

app.whenReady().then(() => {
  createWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
