const { app, BrowserWindow } = require('electron');
const path = require('path');
const { autoUpdater } = require('electron-updater');

if (!app.requestSingleInstanceLock()) app.quit();
else {
  let win;
  app.on('second-instance', () => { if (win) { win.restore(); win.focus(); } });
  app.whenReady().then(() => {
    win = new BrowserWindow({ width: 1200, height: 800, autoHideMenuBar: true });
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
    // التحديث بينزل في الخلفية وبيتثبت لما البرنامج يتقفل
    const check = () => autoUpdater.checkForUpdatesAndNotify().catch(() => {});
    if (app.isPackaged) { check(); setInterval(check, 60 * 60 * 1000); }
  });
  app.on('window-all-closed', () => app.quit());
}
