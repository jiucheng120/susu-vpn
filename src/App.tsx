import { useState, useEffect } from 'react';
import {
  Switch,
  Button,
  Card,
  Typography,
  Tag,
  Space,
  message,
  Collapse,
  Input,
  Alert,
  Spin,
  Divider,
  Badge,
} from 'antd';
import {
  SafetyCertificateOutlined,
  CloudServerOutlined,
  DisconnectOutlined,
  ApiOutlined,
} from '@ant-design/icons';

const { Title, Text, Paragraph } = Typography;
const { TextArea } = Input;

const SERVER_URL = 'https://vpn.loxxve.cn';

declare global {
  interface Window {
    sjxVpn: any;
  }
}

type Stage = 'init' | 'need-auth' | 'ready' | 'connecting' | 'connected' | 'error';

export default function App() {
  const [stage, setStage] = useState<Stage>('init');
  const [errMsg, setErrMsg] = useState('');
  const [serverOk, setServerOk] = useState(false);
  const [hostname, setHostname] = useState(() => {
    return localStorage.getItem('sjx_hostname') || `sjx-${Math.random().toString(36).slice(2, 6)}`;
  });
  const [configContent, setConfigContent] = useState('');
  const [logs, setLogs] = useState<string[]>([]);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [statusText, setStatusText] = useState('正在初始化...');

  useEffect(() => {
    init();

    if (window.sjxVpn) {
      window.sjxVpn.onLog((d: any) => {
        setLogs((prev) => [...prev.slice(-50), `[${d.level}] ${d.msg}`]);
      });
      window.sjxVpn.onStarted(() => {
        setStage('connected');
        setStatusText('已连接内网');
      });
      window.sjxVpn.onStopped((d: any) => {
        setStage(configContent ? 'ready' : 'need-auth');
        setStatusText(d.code !== 0 ? '连接异常中断' : '已断开内网');
      });
    }
  }, []);

  async function init() {
    // 1. 检查 wireguard 是否可用
    try {
      const s = await window.sjxVpn.status();
      if (!s.wireguardGoPath) {
        message.warning('未找到 wireguard-go，首次使用请联系管理员');
      }
    } catch { /* ignore */ }

    // 2. 检查服务器健康
    try {
      const res = await fetch(`${SERVER_URL}/health`);
      const data = await res.json();
      setServerOk(data.status === 'pass');
    } catch {
      setServerOk(false);
    }

    // 3. 尝试加载已有配置
    try {
      const tunName = hostname.replace(/[^a-zA-Z0-9-]/g, '_');
      const cfg = await window.sjxVpn.loadConfig(tunName);
      if (cfg.ok) {
        setConfigContent(cfg.content);
        setStage('ready');
        setStatusText('配置就绪，打开开关即可连接');
      } else {
        setStage('need-auth');
        setStatusText('请先完成飞书授权注册');
      }
    } catch {
      setStage('need-auth');
      setStatusText('请先完成飞书授权注册');
    }
  }

  async function handleRegister() {
    // 打开 Headscale 飞书 SSO 注册页
    await window.sjxVpn.openExternal(`${SERVER_URL}/register`);
    message.info('浏览器已打开注册页，飞书授权后生成配置粘贴到下方');
  }

  async function handleSaveConfig() {
    if (!configContent.trim()) {
      message.error('配置不能为空');
      return;
    }
    try {
      const tunName = hostname.replace(/[^a-zA-Z0-9-]/g, '_');
      const r = await window.sjxVpn.saveConfig(configContent, tunName);
      if (!r.ok) throw new Error(r.error);
      setStage('ready');
      setStatusText('✅ 配置已保存，打开开关即可连接');
      setErrMsg('');
      message.success('配置保存成功');
    } catch (e: any) {
      setErrMsg(e.message || '保存失败');
      message.error(e.message || '保存失败');
    }
  }

  async function handleSwitchChange(checked: boolean) {
    if (checked) {
      setErrMsg('');
      setStage('connecting');
      setStatusText('正在建立加密隧道...');
      try {
        const tunName = hostname.replace(/[^a-zA-Z0-9-]/g, '_');
        const r = await window.sjxVpn.start(tunName);
        if (!r.ok) {
          setErrMsg(r.error || '连接失败');
          setStage('ready');
          setStatusText('连接失败');
          message.error(r.error || '连接失败');
        } else {
          message.success('已连接内网');
        }
      } catch (e: any) {
        setErrMsg(e.message);
        setStage('ready');
        setStatusText('连接失败');
      }
    } else {
      try {
        await window.sjxVpn.stop();
        setStage('ready');
        setStatusText('已断开内网');
        message.success('已断开');
      } catch (e: any) {
        message.error(e.message);
      }
    }
  }

  const serverStatusColor = serverOk ? 'success' : 'error';
  const vpnStatusColor =
    stage === 'connected' ? 'success'
    : stage === 'connecting' ? 'processing'
    : stage === 'error' ? 'error'
    : 'default';

  return (
    <div className="app-root">
      {/* 顶部标题栏 */}
      <header className="app-header">
        <div className="header-left">
          <SafetyCertificateOutlined className="logo-icon" />
          <Title level={4} style={{ margin: 0 }}>小苏 VPN</Title>
        </div>
        <div className="header-right">
          <Tag color={serverStatusColor} icon={<CloudServerOutlined />}>
            {serverOk ? '服务器在线' : '服务器离线'}
          </Tag>
          <Tag color="blue">{hostname}</Tag>
        </div>
      </header>

      {/* 主卡片 */}
      <Card className="main-card" bordered={false}>
        {/* 状态行 */}
        <div className="status-row">
          <Badge status={vpnStatusColor as any} text={<Text strong>{statusText}</Text>} />
          {stage === 'connected' && (
            <Tag color="cyan" icon={<ApiOutlined />}>加密隧道已建立</Tag>
          )}
        </div>

        {/* 场景 1：需要飞书授权 */}
        {stage === 'need-auth' && (
          <div className="center-panel">
            <div className="big-circle auth">
              <CloudServerOutlined />
            </div>
            <Title level={4} style={{ marginTop: 24 }}>欢迎使用小苏 VPN</Title>
            <Paragraph type="secondary">
              首次使用需通过飞书完成身份授权，注册设备到内网
            </Paragraph>
            <Button
              type="primary"
              size="large"
              icon={<SafetyCertificateOutlined />}
              onClick={handleRegister}
            >
              飞书授权并注册
            </Button>
            <Text type="secondary" style={{ display: 'block', marginTop: 12, fontSize: 12 }}>
              注册完成后，在打开的页面下载生成的 .conf 配置文件
            </Text>
          </div>
        )}

        {/* 场景 2：已连接 / 准备好 — 大开关 */}
        {(stage === 'ready' || stage === 'connecting' || stage === 'connected') && (
          <div className="center-panel">
            <div className={`big-circle ${stage}`}>
              {stage === 'connected' && <SafetyCertificateOutlined />}
              {stage === 'connecting' && <Spin />}
              {stage === 'ready' && <DisconnectOutlined />}
            </div>

            <div className="switch-wrap">
              <Text type="secondary" style={{ marginRight: 12 }}>
                {stage === 'connected' ? '点击断开' : stage === 'connecting' ? '连接中...' : '点击连接内网'}
              </Text>
              <Switch
                checked={stage === 'connected'}
                loading={stage === 'connecting'}
                onChange={handleSwitchChange}
              />
            </div>

            {stage === 'connected' && (
              <Alert
                type="success"
                showIcon
                message="内网访问已就绪"
                description="现在可以访问公司内网系统：base-manage、deploy-console 等"
                style={{ marginTop: 24, maxWidth: 420 }}
              />
            )}
          </div>
        )}

        {/* 错误提示 */}
        {errMsg && (
          <Alert
            type="error"
            showIcon
            message="出错了"
            description={errMsg}
            style={{ marginTop: 16 }}
          />
        )}

        {/* 分隔 */}
        <Divider style={{ margin: '24px 0 12px' }} />

        {/* 高级设置折叠 */}
        <Collapse
          ghost
          activeKey={showAdvanced ? ['advanced'] : []}
          onChange={(keys) => setShowAdvanced(keys.includes('advanced'))}
          items={[{
            key: 'advanced',
            label: <Text type="secondary">高级设置（一般不需要）</Text>,
            children: (
              <div className="advanced-panel">
                <div className="field">
                  <Text strong>设备名称</Text>
                  <Input
                    value={hostname}
                    onChange={(e) => setHostname(e.target.value)}
                    placeholder="自定义设备名"
                    style={{ marginTop: 4 }}
                  />
                </div>

                <div className="field">
                  <Text strong>WireGuard 配置</Text>
                  <Paragraph type="secondary" style={{ marginBottom: 4, fontSize: 12 }}>
                    从 Headscale 注册页下载的 .conf 文件内容
                  </Paragraph>
                  <TextArea
                    value={configContent}
                    onChange={(e) => setConfigContent(e.target.value)}
                    rows={6}
                    placeholder="[Interface]
Address = 100.64.0.10/32
PrivateKey = ...

[Peer]
PublicKey = ...
Endpoint = vpn.loxxve.cn:51820
AllowedIPs = 100.64.0.0/10
PersistentKeepalive = 25"
                  />
                  <Space style={{ marginTop: 8 }}>
                    <Button type="primary" onClick={handleSaveConfig}>保存配置</Button>
                    <Button onClick={handleRegister} icon={<CloudServerOutlined />}>打开注册页</Button>
                  </Space>
                </div>

                {logs.length > 0 && (
                  <div className="field">
                    <Text strong>运行日志</Text>
                    <pre className="log-box">{logs.join('\n')}</pre>
                    <Button
                      size="small"
                      type="text"
                      onClick={() => setLogs([])}
                    >
                      清空日志
                    </Button>
                  </div>
                )}
              </div>
            ),
          }]}
        />
      </Card>

      {/* 底部 */}
      <footer className="app-footer">
        <Space size={16}>
          <Text type="secondary" style={{ fontSize: 12 }}>{SERVER_URL}</Text>
          <Text type="secondary" style={{ fontSize: 12 }}>v0.1.0</Text>
        </Space>
      </footer>
    </div>
  );
}
