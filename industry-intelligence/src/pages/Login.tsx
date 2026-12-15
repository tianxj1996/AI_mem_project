import { Alert, Button, Form, Input } from 'antd'
import {
  ArrowLeftOutlined, CalculatorOutlined, DeploymentUnitOutlined, FileSearchOutlined, FundOutlined, LockOutlined, UserOutlined,
} from '@ant-design/icons'
import { useState, type CSSProperties, type ReactNode } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { api } from '../services/api'
import { COLORS } from '../theme'
import { COPYRIGHT } from '../layout/copyright'

const CAPS: { icon: ReactNode; title: string; desc: string }[] = [
  { icon: <FileSearchOutlined />, title: 'AI 设计流水线', desc: '图纸与需求生成工艺与布局' },
  { icon: <DeploymentUnitOutlined />, title: '2D / 3D 联动预览', desc: '同一份布局，运行可回放' },
  { icon: <CalculatorOutlined />, title: '产出与瓶颈', desc: '工序能力、班产一键测算' },
  { icon: <FundOutlined />, title: '投资与回报', desc: '总投资、回收期与 IRR' },
]

/** 叠在背景画面上的「数字孪生」读数标签（位置为整屏的百分比，数值为演示数据） */
const HUD: { label: string; value: string; style: CSSProperties; color?: string }[] = [
  { label: '六轴码垛机器人', value: '运行中 · 节拍 20 s/次', style: { left: '27%', top: '9%' }, color: '#22c55e' },
  { label: '视觉定位', value: '来料到位 · 识别 OK', style: { left: '3%', top: '40%' } },
  { label: '码垛进度', value: '第 3 层 · 12 / 15 箱', style: { left: '36%', top: '42%' }, color: '#f59e0b' },
  { label: '理论产能', value: '600 箱/h · 40 托/h', style: { left: '8%', top: '88%' } },
]

export function Login() {
  const nav = useNavigate()
  const [sp] = useSearchParams()
  const [err, setErr] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const redirect = sp.get('redirect') || '/projects'

  const onFinish = async (v: { username: string; password: string }) => {
    setLoading(true)
    setErr(null)
    try {
      await api.login(v.username, v.password)
      nav(redirect, { replace: true })
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="login-stage">
      {/* 背景：码垛工作站画面 + 数字孪生读数 */}
      <div className="login-scene">
        <img src="/portal/login-bg.jpg" alt="" />
        <div className="login-scan" />
        {HUD.map((h) => (
          <div key={h.label} className="login-hud" style={h.style}>
            <span className="login-hud-dot" style={{ background: h.color ?? '#60a5fa' }} />
            <div>
              <div className="login-hud-label">{h.label}</div>
              <div className="login-hud-value">{h.value}</div>
            </div>
          </div>
        ))}
      </div>

      {/* 网格与渐变 */}
      <div className="login-grid" />

      {/* 右侧：品牌与登录 */}
      <div className="login-panel">
        <div className="login-kicker">工业智能 · 数字孪生 · 一期码垛场景</div>
        <h1 className="login-title">工业智能一体化平台</h1>
        {/* 只在短语之间换行，避免「运行预 / 览」这类断词 */}
        <p className="login-sub">
          从一张厂房图纸到一条可运行的码垛线：<br />
          <span>AI 设计</span>、<span>2D/3D 运行预览</span>、<span>产出与投资测算</span>，<span>在一个门户里完成。</span>
        </p>

        <div className="login-card">
          <div className="login-card-title">账号登录</div>
          <div className="login-card-sub">一期仅开放预置管理员账号，暂不支持注册</div>
          {err && <Alert type="error" showIcon style={{ marginBottom: 16 }} title={err} />}
          <Form layout="vertical" size="large" onFinish={onFinish} requiredMark={false}>
            <Form.Item name="username" rules={[{ required: true, message: '请输入账号' }]}>
              <Input prefix={<UserOutlined style={{ color: COLORS.sub }} />} placeholder="账号" autoComplete="username" />
            </Form.Item>
            <Form.Item name="password" rules={[{ required: true, message: '请输入密码' }]}>
              <Input.Password prefix={<LockOutlined style={{ color: COLORS.sub }} />} placeholder="密码" autoComplete="current-password" />
            </Form.Item>
            <Button type="primary" htmlType="submit" block loading={loading} style={{ height: 48, fontSize: 16, marginTop: 6 }}>
              登录
            </Button>
          </Form>
          <div className="login-card-links">
            <Link to="/"><ArrowLeftOutlined /> 返回首页</Link>
            <Link to="/cases">先看案例</Link>
          </div>
        </div>

        <div className="login-caps">
          {CAPS.map((c) => (
            <div key={c.title} className="login-cap">
              <span className="login-cap-icon">{c.icon}</span>
              <div>
                <div style={{ fontWeight: 600, fontSize: 15 }}>{c.title}</div>
                <div style={{ color: '#9fb0cf', fontSize: 13, marginTop: 2 }}>{c.desc}</div>
              </div>
            </div>
          ))}
        </div>
      </div>
      <div className="login-copyright">{COPYRIGHT}</div>
    </div>
  )
}
