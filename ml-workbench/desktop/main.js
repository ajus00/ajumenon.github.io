// ML Workbench desktop app: a window around the same index.html that runs on the website.
// Everything runs locally: the typeface is bundled and the page blocks all network connections.
const { app, BrowserWindow, shell, nativeTheme } = require('electron');
const path = require('path');

function createWindow() {
  const win = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 900,
    minHeight: 600,
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#0b0c0f' : '#ffffff', // matches the page in dark and light mode
    title: 'ML Workbench',
    icon: path.join(__dirname, 'build', 'icon.png'),
    // spellcheck off: Electron would otherwise download dictionaries from Google
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false }
  });
  win.removeMenu();
  win.loadFile(path.join(__dirname, 'app', 'index.html'));
  // Open web links in the system browser instead of inside the app.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith('file:')) { event.preventDefault(); shell.openExternal(url); }
  });
  // Keyboard shortcuts that the removed menu would otherwise provide.
  win.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;
    const mod = input.control || input.meta;
    if (input.key === 'F5' || (mod && input.key.toLowerCase() === 'r')) win.webContents.reload();
    if (input.key === 'F11') win.setFullScreen(!win.isFullScreen());
    if (input.key === 'F12') win.webContents.toggleDevTools();
    if (mod && (input.key === '=' || input.key === '+')) win.webContents.setZoomLevel(win.webContents.getZoomLevel() + 0.5);
    if (mod && input.key === '-') win.webContents.setZoomLevel(win.webContents.getZoomLevel() - 0.5);
    if (mod && input.key === '0') win.webContents.setZoomLevel(0);
  });
}

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
