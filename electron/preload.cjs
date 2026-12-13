var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// electron/preload.ts
var preload_exports = {};
module.exports = __toCommonJS(preload_exports);
var import_electron = require("electron");
import_electron.contextBridge.exposeInMainWorld("sjxVpn", {
  // 密钥生成
  generateKey: () => import_electron.ipcRenderer.invoke("vpn:generate-key"),
  // 配置管理
  saveConfig: (text, tunName) => import_electron.ipcRenderer.invoke("vpn:save-config", text, tunName),
  loadConfig: (tunName) => import_electron.ipcRenderer.invoke("vpn:load-config", tunName),
  // 连接控制
  start: (tunName) => import_electron.ipcRenderer.invoke("vpn:start", tunName),
  stop: () => import_electron.ipcRenderer.invoke("vpn:stop"),
  status: () => import_electron.ipcRenderer.invoke("vpn:status"),
  // 应用工具
  openExternal: (url) => import_electron.ipcRenderer.invoke("app:open-external", url),
  info: () => import_electron.ipcRenderer.invoke("app:info"),
  // 事件监听
  onLog: (cb) => {
    import_electron.ipcRenderer.on("vpn:log", (_e, d) => cb(d));
  },
  onStarted: (cb) => {
    import_electron.ipcRenderer.on("vpn:started", (_e, d) => cb(d));
  },
  onStopped: (cb) => {
    import_electron.ipcRenderer.on("vpn:stopped", (_e, d) => cb(d));
  }
});
