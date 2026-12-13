/**
 * Preload — 通过 contextBridge 安全暴露主进程 API 给渲染进程
 */

import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('sjxVpn', {
  // 密钥生成
  generateKey: () => ipcRenderer.invoke('vpn:generate-key'),

  // 配置管理
  saveConfig: (text: string, tunName?: string) => ipcRenderer.invoke('vpn:save-config', text, tunName),
  loadConfig: (tunName?: string) => ipcRenderer.invoke('vpn:load-config', tunName),

  // 连接控制
  start: (tunName?: string) => ipcRenderer.invoke('vpn:start', tunName),
  stop: () => ipcRenderer.invoke('vpn:stop'),
  status: () => ipcRenderer.invoke('vpn:status'),

  // 应用工具
  openExternal: (url: string) => ipcRenderer.invoke('app:open-external', url),
  info: () => ipcRenderer.invoke('app:info'),

  // 事件监听
  onLog: (cb: (data: { level: string; msg: string }) => void) => {
    ipcRenderer.on('vpn:log', (_e, d) => cb(d));
  },
  onStarted: (cb: (data: { tunName: string }) => void) => {
    ipcRenderer.on('vpn:started', (_e, d) => cb(d));
  },
  onStopped: (cb: (data: { code: number | null }) => void) => {
    ipcRenderer.on('vpn:stopped', (_e, d) => cb(d));
  },
});

// 类型声明
declare global {
  interface Window {
    sjxVpn: {
      generateKey: () => Promise<{ ok: boolean; privateKey?: string; publicKey?: string; error?: string }>;
      saveConfig: (text: string, tunName?: string) => Promise<{ ok: boolean; path?: string; error?: string }>;
      loadConfig: (tunName?: string) => Promise<{ ok: boolean; content?: string; error?: string }>;
      start: (tunName?: string) => Promise<{ ok: boolean; alreadyRunning?: boolean; error?: string }>;
      stop: () => Promise<{ ok: boolean; alreadyStopped?: boolean; error?: string }>;
      status: () => Promise<{ ok: boolean; running: boolean; tunName: string | null; wireguardGoPath: string | null; userDataDir: string; platform: string }>;
      openExternal: (url: string) => Promise<{ ok: boolean }>;
      info: () => Promise<{ ok: boolean; version: string; platform: string; wireguardGoPath: string | null; userDataDir: string; isDev: boolean }>;
      onLog: (cb: (data: { level: string; msg: string }) => void) => void;
      onStarted: (cb: (data: { tunName: string }) => void) => void;
      onStopped: (cb: (data: { code: number | null }) => void) => void;
    };
  }
}

export {};
