const { app, BrowserWindow, ipcMain, shell } = require('electron');
const path = require('path');
const { autoUpdater } = require('electron-updater');

if (!app.requestSingleInstanceLock()) app.quit();
else {
  let win;
  app.on('second-instance', () => { if (win) { win.restore(); win.focus(); } });
  app.whenReady().then(() => {
    win = new BrowserWindow({ width: 1200, height: 800, autoHideMenuBar: true,
      webPreferences: { preload: path.join(__dirname, 'preload.cjs') } });
    // الروابط الخارجية المسموح بيها: واتساب بس
    win.webContents.setWindowOpenHandler(({ url }) => {
      if (url.startsWith('https://wa.me/')) shell.openExternal(url);
      return { action: 'deny' };
    });
    win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
    // التحديث بينزل في الخلفية، وبيتثبت من زرار التحديث أو لما البرنامج يتقفل
    const tell = (state, percent) => { if (!win.isDestroyed()) win.webContents.send('update-status', { state, percent }); };
    autoUpdater.on('checking-for-update', () => tell('checking'));
    autoUpdater.on('update-not-available', () => tell('none'));
    autoUpdater.on('download-progress', (p) => tell('downloading', p.percent));
    autoUpdater.on('update-downloaded', () => tell('ready'));
    autoUpdater.on('error', () => tell('error'));
    const check = () => { if (app.isPackaged) autoUpdater.checkForUpdates().catch(() => {}); };
    ipcMain.handle('version', () => app.getVersion());
    ipcMain.on('check-update', check);
    ipcMain.on('install-update', () => autoUpdater.quitAndInstall());
    win.webContents.once('did-finish-load', check);
    setInterval(check, 60 * 60 * 1000);
  });
  app.on('window-all-closed', () => app.quit());
}
