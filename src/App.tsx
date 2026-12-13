import { useState, useEffect } from 'react';

type Step = 'idle' | 'checking' | 'ready' | 'keys_generated' | 'has_config' | 'connected' | 'error';

interface VpnStatus {
  running: boolean;
  tunName: string | null;
  wireguardGoPath: string | null;
  userDataDir: string;
  platform: string;
}

declare global {
  interface Window {
    sjxVpn: any;
  }
}

const SERVER_URL = 'https://vpn.loxxve.cn';
const HEADSCALE_REGISTER = `${SERVER_URL}/register`;

export default function App() {
  const [step, setStep] = useState<Step>('checking');
  const [status, setStatus] = useState<string>('正在初始化...');
  const [serverOk, setServerOk] = useState(false);
  const [hostname, setHostname] = useState(() => {
    const saved = localStorage.getItem('sjx_hostname');
    return saved || `sjx-${Math.random().toString(36).slice(2, 6)}`;
  });
  const [keyPair, setKeyPair] = useState<{ privateKey: string; publicKey: string } | null>(null);
  const [configContent, setConfigContent] = useState('');
  const [error, setError] = useState('');
  const [vpnStatus, setVpnStatus] = useState<VpnStatus | null>(null);
  const [logs, setLogs] = useState<string[]>([]);
  const [connecting, setConnecting] = useState(false);

  useEffect(() => {
    init();
    // 事件监听
    if (window.sjxVpn) {
      window.sjxVpn.onLog((d: any) => {
        setLogs((prev) => [...prev.slice(-50), `[${d.level}] ${d.msg}`]);
      });
      window.sjxVpn.onStarted(() => {
        setStep('connected');
        setStatus('✅ VPN 已连接');
        setConnecting(false);
      });
      window.sjxVpn.onStopped((d: any) => {
        setStep(configContent ? 'has_config' : 'ready');
        setStatus(d.code !== 0 ? 'VPN 已异常退出' : 'VPN 已断开');
        setConnecting(false);
        refreshStatus();
      });
    }
  }, []);

  async function init() {
    try {
      const info = await window.sjxVpn.info();
      console.log('小苏VPN', info);
    } catch {}

    refreshStatus();
    checkServer();
    loadExistingKey();
  }

  async function refreshStatus() {
    try {
      const s = await window.sjxVpn.status();
      setVpnStatus(s);
      if (s.running) setStep('connected');
      setServerOk(true);
    } catch (e: any) {
      setError(e.message || '状态获取失败');
    }
  }

  async function checkServer() {
    setStep('checking');
    setStatus('正在连接 Headscale 服务器...');
    setError('');

    try {
      const res = await fetch(`${SERVER_URL}/health`, { method: 'GET' });
      const data = await res.json();
      if (data.status === 'pass') {
        setServerOk(true);
        setStep(keyPair ? 'keys_generated' : 'ready');
        setStatus('✅ Headscale 服务器连接正常');
      } else {
        setServerOk(false);
        setError('服务器响应异常');
        setStep('ready');
      }
    } catch (e: any) {
      setServerOk(false);
      setError(`无法连接 ${SERVER_URL}`);
      setStep('ready');
    }
  }

  async function loadExistingKey() {
    const privKey = localStorage.getItem('sjx_privkey');
    const pubKey = localStorage.getItem('sjx_pubkey');
    if (privKey && pubKey) {
      setKeyPair({ privateKey: privKey, publicKey: pubKey });
      // 同时尝试加载已保存的配置
      try {
        const tunName = hostname.replace(/[^a-zA-Z0-9-]/g, '_');
        const cfg = await window.sjxVpn.loadConfig(tunName);
        if (cfg.ok) {
          setConfigContent(cfg.content);
          setStep('has_config');
          setStatus('已加载本地 WireGuard 配置');
        } else {
          setStep('keys_generated');
          setStatus('密钥已存在，请继续注册');
        }
      } catch {
        setStep('keys_generated');
      }
    }
  }

  async function generateKeys() {
    setError('');
    try {
      const r = await window.sjxVpn.generateKey();
      if (!r.ok) throw new Error(r.error || '生成失败');

      setKeyPair({ privateKey: r.privateKey!, publicKey: r.publicKey! });
      localStorage.setItem('sjx_privkey', r.privateKey!);
      localStorage.setItem('sjx_pubkey', r.publicKey!);
      localStorage.setItem('sjx_hostname', hostname);

      setStep('keys_generated');
      setStatus('🔑 密钥已生成！请注册设备到 Headscale');
    } catch (e: any) {
      setError(e.message);
    }
  }

  async function saveConfig() {
    if (!configContent.trim()) {
      setError('请先粘贴有效的 WireGuard .conf 内容');
      return;
    }
    try {
      const tunName = hostname.replace(/[^a-zA-Z0-9-]/g, '_');
      const r = await window.sjxVpn.saveConfig(configContent, tunName);
      if (!r.ok) throw new Error(r.error || '保存失败');
      setStep('has_config');
      setStatus(`✅ 配置已保存到 ${r.path}`);
      setError('');
    } catch (e: any) {
      setError(e.message);
    }
  }

  async function connect() {
    setError('');
    setConnecting(true);
    setStatus('正在启动 VPN...');

    try {
      const tunName = hostname.replace(/[^a-zA-Z0-9-]/g, '_');
      const r = await window.sjxVpn.start(tunName);
      if (!r.ok) {
        setError(r.error || '连接失败');
        setConnecting(false);
        return;
      }
      if (r.alreadyRunning) {
        setStep('connected');
        setStatus('VPN 已在运行');
        setConnecting(false);
      }
    } catch (e: any) {
      setError(e.message);
      setConnecting(false);
    }
  }

  async function disconnect() {
    try {
      await window.sjxVpn.stop();
      setStep(configContent ? 'has_config' : 'ready');
      setStatus('VPN 已断开');
    } catch (e: any) {
      setError(e.message);
    }
  }

  const tunName = hostname.replace(/[^a-zA-Z0-9-]/g, '_');

  return (
    <div className="app">
      <header className="header">
        <div className="logo">🛡️ 小苏 VPN</div>
        <div className="header-right">
          {vpnStatus?.platform && <span className="platform-tag">{vpnStatus.platform === 'win32' ? 'Windows' : vpnStatus.platform === 'darwin' ? 'macOS' : vpnStatus.platform}</span>}
          <button className="ghost" onClick={refreshStatus} title="刷新状态">↻</button>
        </div>
      </header>

      <section className={`status-bar ${serverOk ? 'ok' : 'bad'} ${step === 'connected' ? 'vpn-connected' : ''}`}>
        <span className="dot" />
        <span>{status}</span>
        {step === 'connected' && <span className="tun-tag">TUN: {vpnStatus?.tunName || tunName}</span>}
      </section>

      {error && <div className="error">⚠️ {error}</div>}

      {/* VPN 连接大按钮（有配置时显示）*/}
      {configContent && (
        <section className="vpn-control">
          {step === 'connected' ? (
            <>
              <div className="vpn-big-btn connected" onClick={disconnect}>
                <div className="vpn-circle">
                  <span className="vpn-pulse" />
                  <span className="vpn-icon">🔌</span>
                </div>
                <div className="vpn-label">点此断开 VPN</div>
              </div>
            </>
          ) : connecting ? (
            <div className="vpn-big-btn connecting">
              <div className="vpn-circle">
                <span className="vpn-spinner" />
                <span className="vpn-icon">⏳</span>
              </div>
              <div className="vpn-label">连接中...</div>
            </div>
          ) : (
            <div className="vpn-big-btn" onClick={connect}>
              <div className="vpn-circle">
                <span className="vpn-icon">🚀</span>
              </div>
              <div className="vpn-label">点此连接 VPN</div>
            </div>
          )}
        </section>
      )}

      {/* Step: Ready - 生成密钥 */}
      {step === 'ready' && (
        <section className="card">
          <h2>第一步：生成设备密钥</h2>
          <p className="hint">密钥保存在本设备，不上传服务器。这是 WireGuard 的安全设计。</p>
          <button className="primary big" onClick={generateKeys}>🔑 生成密钥对</button>
        </section>
      )}

      {/* Step: 密钥已生成 - 注册设备 */}
      {step === 'keys_generated' && keyPair && (
        <section className="card">
          <h2>第二步：注册到 Headscale</h2>
          <p className="hint">
            打开 Headscale Web UI，用飞书 SSO 登录后添加新节点，
            把下方公钥粘贴进去，下载生成的 <code>.conf</code>，粘贴到下方。
          </p>
          <div className="grid-2">
            <div className="field">
              <label>设备名称</label>
              <input
                value={hostname}
                onChange={(e) => setHostname(e.target.value)}
                placeholder="例如：我的笔记本"
              />
            </div>
            <div className="field">
              <label>公钥</label>
              <code className="pubkey mono">{keyPair.publicKey.slice(0, 40)}...{keyPair.publicKey.slice(-8)}</code>
            </div>
          </div>
          <div className="actions-row">
            <button className="primary" onClick={() => window.sjxVpn.openExternal(HEADSCALE_REGISTER)}>
              🌐 打开 Headscale 注册页
            </button>
            <button className="ghost" onClick={() => {
              navigator.clipboard?.writeText(keyPair.publicKey);
            }}>📋 复制公钥</button>
          </div>

          <div className="field" style={{ marginTop: 16 }}>
            <label>粘贴 Headscale 生成的 .conf 内容</label>
            <textarea
              value={configContent}
              onChange={(e) => setConfigContent(e.target.value)}
              rows={10}
              placeholder="[Interface]
Address = 100.64.0.10/32
PrivateKey = ...

[Peer]
PublicKey = ...
Endpoint = vpn.loxxve.cn:51820
AllowedIPs = 100.64.0.0/10
PersistentKeepalive = 25"
            />
          </div>
          {configContent && (
            <button className="primary" onClick={saveConfig}>💾 保存配置</button>
          )}
        </section>
      )}

      {/* Step: 有配置但未连接 */}
      {step === 'has_config' && (
        <section className="card">
          <h2>✅ 配置就绪</h2>
          <p className="hint">点击上方「点此连接 VPN」开始使用。需要换配置？编辑下方文本后点保存。</p>
          <details>
            <summary className="edit-conf-link">编辑配置（可选）</summary>
            <textarea
              value={configContent}
              onChange={(e) => setConfigContent(e.target.value)}
              rows={10}
              style={{ marginTop: 8 }}
            />
            <button className="ghost" onClick={saveConfig} style={{ marginTop: 8 }}>保存修改</button>
          </details>
        </section>
      )}

      {/* 日志面板 */}
      {logs.length > 0 && (
        <section className="card logs">
          <div className="logs-header">
            <h3>🔧 运行日志</h3>
            <button className="ghost small" onClick={() => setLogs([])}>清空</button>
          </div>
          <pre className="logs-content">{logs.join('\n')}</pre>
        </section>
      )}

      {/* wireguard-go 不可用提示 */}
      {vpnStatus && !vpnStatus.wireguardGoPath && (
        <div className="warn">
          ⚠️ 未找到 wireguard-go 二进制。这是首次构建的已知问题，后续版本会自动内嵌。
          当前可下载：<a href="https://github.com/WireGuard/wireguard-go/releases" target="_blank">wireguard-go releases</a>
        </div>
      )}

      <footer className="footer">
        <span>服务器：{SERVER_URL}</span>
        <span>设备：{hostname}</span>
        {vpnStatus && <span>数据目录：{vpnStatus.userDataDir}</span>}
      </footer>
    </div>
  );
}
