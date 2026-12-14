/**
 * Electron 主进程 — 小苏VPN
 *
 * 职责：
 *  1. 创建主窗口，加载 React UI
 *  2. IPC 接口：密钥生成 / 配置保存 / wireguard-go 进程管理
 *  3. 管理 wireguard-go 子进程生命周期
 */

import { app, BrowserWindow, ipcMain, shell, dialog, Menu } from 'electron';
import { spawn, ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { homedir } from 'node:os';
import { generateKeyPairSync, createHash } from 'node:crypto';

const __dirname = dirname(fileURLToPath(import.meta.url));
const isDev = process.env.NODE_ENV === 'development';

// wireguard-go 子进程引用
let wireguardProc: ChildProcess | null = null;
let currentTunName: string | null = null;

// 应用数据目录（跨平台）
function getUserDataDir(): string {
  return app.getPath('userData');
}

// 找 wireguard-go 二进制（打包后在 resources/，开发时在 electron/resources/）
function getWireguardGoPath(): string | null {
  const platform = process.platform; // win32 | darwin | linux
  const ext = platform === 'win32' ? '.exe' : '';
  const name = `wireguard-go${ext}`;

  // 打包后：process.resourcesPath/wireguard-go/<platform>/wireguard-go.exe
  const packaged = join(process.resourcesPath, 'wireguard-go', platform, name);
  if (existsSync(packaged)) return packaged;

  // 开发时：electron/resources/<platform>/wireguard-go.exe
  const dev = resolve(__dirname, '..', 'resources', platform, name);
  if (existsSync(dev)) return dev;

  return null;
}

// ============== 窗口创建 ==============

let mainWindow: BrowserWindow | null = null;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 880,
    height: 620,
    minWidth: 720,
    minHeight: 540,
    title: '小苏VPN',
    backgroundColor: '#f5f7fa',
    webPreferences: {
      preload: join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  if (isDev) {
    mainWindow.loadURL('http://localhost:5173');
    mainWindow.webContents.openDevTools({ mode: 'detach' });
  } else {
    mainWindow.loadFile(join(__dirname, '..', 'dist', 'index.html'));
  }

  // 外链用默认浏览器打开
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });
}

app.whenReady().then(() => {
  createWindow();

  // 中文菜单
  const isMac = process.platform === 'darwin';
  const template: Electron.MenuItemConstructorOptions[] = [
    ...(isMac
      ? [{
          label: app.name,
          submenu: [
            { role: 'about', label: '关于小苏VPN' },
            { type: 'separator' },
            { role: 'hide', label: '隐藏' },
            { role: 'hideOthers', label: '隐藏其他' },
            { role: 'unhide', label: '显示' },
            { type: 'separator' },
            { role: 'quit', label: '退出' },
          ],
        } as Electron.MenuItemConstructorOptions]
      : []),
    {
      label: '文件',
      submenu: [
        {
          label: '打开配置目录',
          click: () => shell.openPath(getUserDataDir()),
        },
        { type: 'separator' },
        isMac ? { role: 'close', label: '关闭窗口' } : { role: 'quit', label: '退出' },
      ],
    },
    {
      label: '编辑',
      submenu: [
        { role: 'undo', label: '撤销' },
        { role: 'redo', label: '重做' },
        { type: 'separator' },
        { role: 'cut', label: '剪切' },
        { role: 'copy', label: '复制' },
        { role: 'paste', label: '粘贴' },
        ...(isMac
          ? [
              { role: 'pasteAndMatchStyle' as const, label: '粘贴并匹配格式' },
              { role: 'delete' as const, label: '删除' },
              { role: 'selectAll' as const, label: '全选' },
              { type: 'separator' as const },
              {
                label: '输入法',
                submenu: [
                  { role: 'toggleCharacterPanel' as const, label: '显示字符面板' },
                ],
              },
            ]
          : [
              { role: 'delete' as const, label: '删除' },
              { type: 'separator' as const },
              { role: 'selectAll' as const, label: '全选' },
            ]),
      ],
    },
    {
      label: '视图',
      submenu: [
        { role: 'reload', label: '重新加载' },
        { role: 'forceReload', label: '强制重新加载' },
        { type: 'separator' },
        { role: 'resetZoom', label: '实际大小' },
        { role: 'zoomIn', label: '放大' },
        { role: 'zoomOut', label: '缩小' },
        { type: 'separator' },
        { role: 'togglefullscreen', label: '全屏' },
      ],
    },
    {
      label: '窗口',
      submenu: isMac
        ? [
            { role: 'minimize', label: '最小化' },
            { role: 'zoom', label: '缩放' },
            { type: 'separator' },
            { role: 'front', label: '全部置于顶层' },
          ]
        : [
            { role: 'minimize', label: '最小化' },
            { role: 'zoom', label: '缩放' },
          ],
    },
    {
      label: '帮助',
      submenu: [
        {
          label: '使用手册',
          click: () => shell.openExternal('https://vpn.loxxve.cn/welcome'),
        },
        {
          label: 'Headscale 网关',
          click: () => shell.openExternal('https://vpn.loxxve.cn'),
        },
        { type: 'separator' },
        {
          label: '版本信息',
          click: () => {
            dialog.showMessageBox({
              type: 'info',
              title: '关于小苏VPN',
              message: `小苏VPN v${app.getVersion()}`,
              detail: '企业内网安全接入客户端\n\n基于 WireGuard + Headscale + 飞书 SSO',
            });
          },
        },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  stopWireguard(); // 确保退出时清理
  if (process.platform !== 'darwin') app.quit();
});

// ============== IPC 接口 ==============

/** 生成 X25519 密钥对（替代 Rust 实现，用 Node.js crypto） */
ipcMain.handle('vpn:generate-key', () => {
  try {
    const { privateKey, publicKey } = generateKeyPairSync('x25519', {
      publicKeyEncoding: { type: 'spki', format: 'pem' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    });

    // 从 PEM 中提取 base64 原始 key（去掉 header/footer 和换行）
    const privBase64 = privateKey
      .replace('-----BEGIN PRIVATE KEY-----', '')
      .replace('-----END PRIVATE KEY-----', '')
      .replace(/\n/g, '');

    const pubBase64 = publicKey
      .replace('-----BEGIN PUBLIC KEY-----', '')
      .replace('-----END PUBLIC KEY-----', '')
      .replace(/\n/g, '');

    return { ok: true, privateKey: privBase64, publicKey: pubBase64 };
  } catch (e: any) {
    return { ok: false, error: e.message };
  }
});

/** 保存 WireGuard .conf 到用户数据目录 */
ipcMain.handle('vpn:save-config', (_event, configText: string, tunName: string = 'sjx-vpn') => {
  try {
    const dir = join(getUserDataDir(), 'configs');
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true });

    const confPath = join(dir, `${tunName}.conf`);
    writeFileSync(confPath, configText, 'utf8');

    return { ok: true, path: confPath };
  } catch (e: any) {
    return { ok: false, error: e.message };
  }
});

/** 读取已保存的配置 */
ipcMain.handle('vpn:load-config', (_event, tunName: string = 'sjx-vpn') => {
  try {
    const confPath = join(getUserDataDir(), 'configs', `${tunName}.conf`);
    if (!existsSync(confPath)) return { ok: false, error: 'no-config' };
    return { ok: true, content: readFileSync(confPath, 'utf8') };
  } catch (e: any) {
    return { ok: false, error: e.message };
  }
});

/** 启动 wireguard-go */
ipcMain.handle('vpn:start', async (_event, tunName: string = 'sjx-vpn') => {
  if (wireguardProc) {
    return { ok: true, alreadyRunning: true };
  }

  const wgPath = getWireguardGoPath();
  if (!wgPath) {
    return { ok: false, error: 'wireguard-go not found. Please install or rebuild.' };
  }

  const confPath = join(getUserDataDir(), 'configs', `${tunName}.conf`);
  if (!existsSync(confPath)) {
    return { ok: false, error: 'Config not saved. Generate or import a config first.' };
  }

  try {
    // Windows 需要管理员权限创建 TUN 设备
    wireguardProc = spawn(wgPath, ['tun', tunName, confPath], {
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsRunAsAdmin: true,
    });

    currentTunName = tunName;

    wireguardProc.stdout?.on('data', (data: Buffer) => {
      mainWindow?.webContents.send('vpn:log', { level: 'info', msg: data.toString() });
    });
    wireguardProc.stderr?.on('data', (data: Buffer) => {
      mainWindow?.webContents.send('vpn:log', { level: 'error', msg: data.toString() });
    });
    wireguardProc.on('exit', (code) => {
      mainWindow?.webContents.send('vpn:stopped', { code });
      wireguardProc = null;
      currentTunName = null;
    });

    // 等 1.5s 看是否立即退出（失败了）
    await new Promise<void>((resolve) => setTimeout(resolve, 1500));
    if (!wireguardProc) {
      return { ok: false, error: 'wireguard-go exited immediately. Check config or admin rights.' };
    }

    mainWindow?.webContents.send('vpn:started', { tunName });
    return { ok: true };
  } catch (e: any) {
    wireguardProc = null;
    return { ok: false, error: e.message };
  }
});

/** 停止 wireguard-go */
ipcMain.handle('vpn:stop', () => stopWireguard());

function stopWireguard() {
  if (wireguardProc) {
    try {
      wireguardProc.kill('SIGTERM');
      // 强制兜底
      setTimeout(() => {
        if (wireguardProc && !wireguardProc.killed) {
          wireguardProc.kill('SIGKILL');
        }
      }, 2000);
    } catch {}
    wireguardProc = null;
    currentTunName = null;
    return { ok: true };
  }
  return { ok: true, alreadyStopped: true };
}

/** 查询状态 */
ipcMain.handle('vpn:status', () => {
  return {
    ok: true,
    running: wireguardProc !== null,
    tunName: currentTunName,
    wireguardGoPath: getWireguardGoPath(),
    userDataDir: getUserDataDir(),
    platform: process.platform,
  };
});

/** 打开外部 URL（飞书授权等） */
ipcMain.handle('app:open-external', (_event, url: string) => {
  shell.openExternal(url);
  return { ok: true };
});

/** 获取 wireguard-go 路径（前端可以提示用户） */
ipcMain.handle('app:info', () => {
  return {
    ok: true,
    version: app.getVersion(),
    platform: process.platform,
    wireguardGoPath: getWireguardGoPath(),
    userDataDir: getUserDataDir(),
    isDev,
  };
});

console.log('[小苏VPN] Main process ready');
console.log('[小苏VPN] wireguard-go:', getWireguardGoPath());
console.log('[小苏VPN] userData:', getUserDataDir());
