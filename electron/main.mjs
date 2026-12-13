// electron/main.ts
import { app, BrowserWindow, ipcMain, shell } from "electron";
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
