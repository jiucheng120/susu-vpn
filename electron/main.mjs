// electron/main.ts
import { app, BrowserWindow, ipcMain, shell, dialog, Menu } from "electron";
import { spawn } from "child_process";
import { existsSync, mkdirSync, writeFileSync, readFileSync } from "fs";
import { join, resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { generateKeyPairSync } from "crypto";
var __dirname = dirname(fileURLToPath(import.meta.url));
var isDev = process.env.NODE_ENV === "development";
var wireguardProc = null;
var currentTunName = null;
function getUserDataDir() {
  return app.getPath("userData");
}
function getWireguardGoPath() {
  const platform = process.platform;
  const ext = platform === "win32" ? ".exe" : "";
  const name = `wireguard-go${ext}`;
  const packaged = join(process.resourcesPath, "wireguard-go", platform, name);
  if (existsSync(packaged)) return packaged;
  const dev = resolve(__dirname, "..", "resources", platform, name);
  if (existsSync(dev)) return dev;
  return null;
}
var mainWindow = null;
function createWindow() {
  mainWindow = new BrowserWindow({
    width: 880,
    height: 620,
    minWidth: 720,
    minHeight: 540,
    title: "\u5C0F\u82CFVPN",
    backgroundColor: "#f5f7fa",
    webPreferences: {
      preload: join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });
  if (isDev) {
    mainWindow.loadURL("http://localhost:5173");
    mainWindow.webContents.openDevTools({ mode: "detach" });
  } else {
    mainWindow.loadFile(join(__dirname, "..", "dist", "index.html"));
  }
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: "deny" };
  });
}
app.whenReady().then(() => {
  createWindow();
  const isMac = process.platform === "darwin";
  const template = [
    ...isMac ? [{
      label: app.name,
      submenu: [
        { role: "about", label: "\u5173\u4E8E\u5C0F\u82CFVPN" },
        { type: "separator" },
        { role: "hide", label: "\u9690\u85CF" },
        { role: "hideOthers", label: "\u9690\u85CF\u5176\u4ED6" },
        { role: "unhide", label: "\u663E\u793A" },
        { type: "separator" },
        { role: "quit", label: "\u9000\u51FA" }
      ]
    }] : [],
    {
      label: "\u6587\u4EF6",
      submenu: [
        {
          label: "\u6253\u5F00\u914D\u7F6E\u76EE\u5F55",
          click: () => shell.openPath(getUserDataDir())
        },
        { type: "separator" },
        isMac ? { role: "close", label: "\u5173\u95ED\u7A97\u53E3" } : { role: "quit", label: "\u9000\u51FA" }
      ]
    },
    {
      label: "\u7F16\u8F91",
      submenu: [
        { role: "undo", label: "\u64A4\u9500" },
        { role: "redo", label: "\u91CD\u505A" },
        { type: "separator" },
        { role: "cut", label: "\u526A\u5207" },
        { role: "copy", label: "\u590D\u5236" },
        { role: "paste", label: "\u7C98\u8D34" },
        ...isMac ? [
          { role: "pasteAndMatchStyle", label: "\u7C98\u8D34\u5E76\u5339\u914D\u683C\u5F0F" },
          { role: "delete", label: "\u5220\u9664" },
          { role: "selectAll", label: "\u5168\u9009" },
          { type: "separator" },
          {
            label: "\u8F93\u5165\u6CD5",
            submenu: [
              { role: "toggleCharacterPanel", label: "\u663E\u793A\u5B57\u7B26\u9762\u677F" }
            ]
          }
        ] : [
          { role: "delete", label: "\u5220\u9664" },
          { type: "separator" },
          { role: "selectAll", label: "\u5168\u9009" }
        ]
      ]
    },
    {
      label: "\u89C6\u56FE",
      submenu: [
        { role: "reload", label: "\u91CD\u65B0\u52A0\u8F7D" },
        { role: "forceReload", label: "\u5F3A\u5236\u91CD\u65B0\u52A0\u8F7D" },
        { type: "separator" },
        { role: "resetZoom", label: "\u5B9E\u9645\u5927\u5C0F" },
        { role: "zoomIn", label: "\u653E\u5927" },
        { role: "zoomOut", label: "\u7F29\u5C0F" },
        { type: "separator" },
        { role: "togglefullscreen", label: "\u5168\u5C4F" }
      ]
    },
    {
      label: "\u7A97\u53E3",
      submenu: isMac ? [
        { role: "minimize", label: "\u6700\u5C0F\u5316" },
        { role: "zoom", label: "\u7F29\u653E" },
        { type: "separator" },
        { role: "front", label: "\u5168\u90E8\u7F6E\u4E8E\u9876\u5C42" }
      ] : [
        { role: "minimize", label: "\u6700\u5C0F\u5316" },
        { role: "zoom", label: "\u7F29\u653E" }
      ]
    },
    {
      label: "\u5E2E\u52A9",
      submenu: [
        {
          label: "\u4F7F\u7528\u624B\u518C",
          click: () => shell.openExternal("https://vpn.loxxve.cn/welcome")
        },
        {
          label: "Headscale \u7F51\u5173",
          click: () => shell.openExternal("https://vpn.loxxve.cn")
        },
        { type: "separator" },
        {
          label: "\u7248\u672C\u4FE1\u606F",
          click: () => {
            dialog.showMessageBox({
              type: "info",
              title: "\u5173\u4E8E\u5C0F\u82CFVPN",
              message: `\u5C0F\u82CFVPN v${app.getVersion()}`,
              detail: "\u4F01\u4E1A\u5185\u7F51\u5B89\u5168\u63A5\u5165\u5BA2\u6237\u7AEF\n\n\u57FA\u4E8E WireGuard + Headscale + \u98DE\u4E66 SSO"
            });
          }
        }
      ]
    }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});
app.on("window-all-closed", () => {
  stopWireguard();
  if (process.platform !== "darwin") app.quit();
});
ipcMain.handle("vpn:generate-key", () => {
  try {
    const { privateKey, publicKey } = generateKeyPairSync("x25519", {
      publicKeyEncoding: { type: "spki", format: "pem" },
      privateKeyEncoding: { type: "pkcs8", format: "pem" }
    });
    const privBase64 = privateKey.replace("-----BEGIN PRIVATE KEY-----", "").replace("-----END PRIVATE KEY-----", "").replace(/\n/g, "");
    const pubBase64 = publicKey.replace("-----BEGIN PUBLIC KEY-----", "").replace("-----END PUBLIC KEY-----", "").replace(/\n/g, "");
    return { ok: true, privateKey: privBase64, publicKey: pubBase64 };
  } catch (e) {
    return { ok: false, error: e.message };
  }
});
ipcMain.handle("vpn:save-config", (_event, configText, tunName = "sjx-vpn") => {
  try {
    const dir = join(getUserDataDir(), "configs");
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
    const confPath = join(dir, `${tunName}.conf`);
    writeFileSync(confPath, configText, "utf8");
    return { ok: true, path: confPath };
  } catch (e) {
    return { ok: false, error: e.message };
  }
});
ipcMain.handle("vpn:load-config", (_event, tunName = "sjx-vpn") => {
  try {
    const confPath = join(getUserDataDir(), "configs", `${tunName}.conf`);
    if (!existsSync(confPath)) return { ok: false, error: "no-config" };
    return { ok: true, content: readFileSync(confPath, "utf8") };
  } catch (e) {
    return { ok: false, error: e.message };
  }
});
ipcMain.handle("vpn:start", async (_event, tunName = "sjx-vpn") => {
  if (wireguardProc) {
    return { ok: true, alreadyRunning: true };
  }
  const wgPath = getWireguardGoPath();
  if (!wgPath) {
    return { ok: false, error: "wireguard-go not found. Please install or rebuild." };
  }
  const confPath = join(getUserDataDir(), "configs", `${tunName}.conf`);
  if (!existsSync(confPath)) {
    return { ok: false, error: "Config not saved. Generate or import a config first." };
  }
  try {
    wireguardProc = spawn(wgPath, ["tun", tunName, confPath], {
      stdio: ["pipe", "pipe", "pipe"],
      windowsRunAsAdmin: true
    });
    currentTunName = tunName;
    wireguardProc.stdout?.on("data", (data) => {
      mainWindow?.webContents.send("vpn:log", { level: "info", msg: data.toString() });
    });
    wireguardProc.stderr?.on("data", (data) => {
      mainWindow?.webContents.send("vpn:log", { level: "error", msg: data.toString() });
    });
    wireguardProc.on("exit", (code) => {
      mainWindow?.webContents.send("vpn:stopped", { code });
      wireguardProc = null;
      currentTunName = null;
    });
    await new Promise((resolve2) => setTimeout(resolve2, 1500));
    if (!wireguardProc) {
      return { ok: false, error: "wireguard-go exited immediately. Check config or admin rights." };
    }
    mainWindow?.webContents.send("vpn:started", { tunName });
    return { ok: true };
  } catch (e) {
    wireguardProc = null;
    return { ok: false, error: e.message };
  }
});
ipcMain.handle("vpn:stop", () => stopWireguard());
function stopWireguard() {
  if (wireguardProc) {
    try {
      wireguardProc.kill("SIGTERM");
      setTimeout(() => {
        if (wireguardProc && !wireguardProc.killed) {
          wireguardProc.kill("SIGKILL");
        }
      }, 2e3);
    } catch {
    }
    wireguardProc = null;
    currentTunName = null;
    return { ok: true };
  }
  return { ok: true, alreadyStopped: true };
}
ipcMain.handle("vpn:status", () => {
  return {
    ok: true,
    running: wireguardProc !== null,
    tunName: currentTunName,
    wireguardGoPath: getWireguardGoPath(),
    userDataDir: getUserDataDir(),
    platform: process.platform
  };
});
ipcMain.handle("app:open-external", (_event, url) => {
  shell.openExternal(url);
  return { ok: true };
});
ipcMain.handle("app:info", () => {
  return {
    ok: true,
    version: app.getVersion(),
    platform: process.platform,
    wireguardGoPath: getWireguardGoPath(),
    userDataDir: getUserDataDir(),
    isDev
  };
});
console.log("[\u5C0F\u82CFVPN] Main process ready");
console.log("[\u5C0F\u82CFVPN] wireguard-go:", getWireguardGoPath());
console.log("[\u5C0F\u82CFVPN] userData:", getUserDataDir());
