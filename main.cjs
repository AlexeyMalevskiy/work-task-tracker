const path = require('node:path');
const { app, BrowserWindow, dialog, ipcMain } = require('electron');
const { TaskStore } = require('./tasks.cjs');

const title = 'Трекер рабочих задач';
app.setName('WorkTaskTracker');
app.setAppUserModelId('work.task.tracker');

function start() {
  const store = new TaskStore(path.join(app.getPath('userData'), 'tasks.json'));
  let mainWindow;

  function createWindow() {
    mainWindow = new BrowserWindow({
      title,
      width: 1320,
      height: 900,
      minWidth: 460,
      minHeight: 500,
      backgroundColor: '#f6f7f4',
      icon: path.join(__dirname, 'assets', 'icon.png'),
      autoHideMenuBar: true,
      show: false,
      webPreferences: {
        preload: path.join(__dirname, 'preload.cjs'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        spellcheck: false,
        devTools: !app.isPackaged
      }
    });
    mainWindow.removeMenu();
    mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    mainWindow.webContents.on('will-navigate', event => event.preventDefault());
    mainWindow.once('ready-to-show', () => mainWindow?.show());
    mainWindow.on('closed', () => { mainWindow = null; });
    mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html')).catch(() => {
      dialog.showErrorBox(title, 'Не удалось открыть окно приложения.');
      app.quit();
    });
  }

  function verifySender(event) {
    if (event.sender !== mainWindow?.webContents || event.senderFrame !== event.sender.mainFrame) {
      throw new Error('Запрос отклонён.');
    }
  }

  ipcMain.handle('tasks:list', event => {
    verifySender(event);
    return store.list();
  });
  ipcMain.handle('tasks:change', (event, action, data) => {
    verifySender(event);
    return store.change(action, data);
  });

  app.on('second-instance', () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });
  app.on('window-all-closed', () => app.quit());
  app.whenReady().then(createWindow);
}

if (app.requestSingleInstanceLock()) start();
else app.quit();
