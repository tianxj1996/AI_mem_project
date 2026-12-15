import { Button, Col, Row, Tag } from 'antd'
import {
  ApartmentOutlined, ApiOutlined, ArrowRightOutlined, BankOutlined, CalculatorOutlined,
  FundOutlined, RobotOutlined, SyncOutlined,
} from '@ant-design/icons'
import { useNavigate } from 'react-router'
import { CASES } from '../data/cases'
import { CaseCard } from './Cases'
import { StepsSection } from './home/StepsSection'
import { COLORS } from '../theme'

const CAPABILITIES = [
  { icon: <BankOutlined />, tag: '金融服务', title: '线上申贷与进度跟踪', desc: '对接合作金融机构，在线提交融资申请，审批与放款进度实时可查' },
  { icon: <RobotOutlined />, tag: 'AI 引擎', title: 'AI 生成 3D 场景', desc: '大模型依据设计方案直接生成 OIP 三维场景，设备与布局一键成型' },
  { icon: <ApiOutlined />, tag: '仿真校核', title: '真实机型离线仿真', desc: '接入 IERAgent，按真实机器人运动学与工具参数校核节拍与可达性' },
  { icon: <SyncOutlined />, tag: '数字孪生', title: '现场状态同步', desc: '产线运行数据实时回传，3D 数字孪生与现场保持同步' },
]

export function Home() {
  const nav = useNavigate()
  return (
    <>
      {/* 首屏 */}
      <section
        style={{
          background: `radial-gradient(ellipse at 80% 20%, rgba(31,91,255,.35), transparent 55%), linear-gradient(160deg, ${COLORS.navy} 0%, ${COLORS.navy2} 100%)`,
          color: '#fff',
          position: 'relative',
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            position: 'absolute', inset: 0, opacity: 0.12,
            backgroundImage: 'linear-gradient(rgba(255,255,255,.5) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.5) 1px, transparent 1px)',
            backgroundSize: '40px 40px',
            maskImage: 'linear-gradient(90deg, #000 0%, transparent 70%)',
          }}
        />
        <div className="page home-hero" style={{ display: 'flex', alignItems: 'center', gap: 56, padding: '72px 40px 80px', position: 'relative' }}>
          <div style={{ flex: '1 1 0' }}>
            <Tag color="#f26b1d" style={{ fontSize: 13, padding: '2px 10px', marginBottom: 20 }}>一期场景 · 物流仓库末端码垛</Tag>
            <h1 className="home-hero-title" style={{ fontSize: 44, lineHeight: 1.25, margin: '0 0 20px', fontWeight: 700, letterSpacing: 1 }}>
              从一张厂房图纸，
              <br />
              到一条可运行的码垛线
            </h1>
            <p style={{ fontSize: 17, lineHeight: 1.8, color: '#c5d2ea', margin: '0 0 32px', maxWidth: 560 }}>
              上传图纸与需求，AI 生成码垛流水线设计；在门户内查看 2D 布局与 3D 运行效果，补充设备节拍得到预计产出与瓶颈，按设备清单测算总投资与回收期，并匹配融资与贷款方案。
            </p>
            <div style={{ display: 'flex', gap: 12 }}>
              <Button type="primary" size="large" icon={<ArrowRightOutlined />} iconPlacement="end" onClick={() => nav('/projects/new')}>
                创建方案
              </Button>
              <Button size="large" ghost onClick={() => nav('/cases')}>
                查看案例
              </Button>
            </div>
            <div className="home-hero-stats" style={{ display: 'flex', gap: 40, marginTop: 44 }}>
              {[
                ['5 步', '从图纸到融资方案'],
                ['2D + 3D', '同一份布局联动预览'],
                ['投资 + 融资', '回收期、DSCR 与还款计划'],
              ].map(([a, b]) => (
                <div key={a}>
                  <div style={{ fontSize: 24, fontWeight: 700 }}>{a}</div>
                  <div style={{ color: '#9fb0cf', fontSize: 14 }}>{b}</div>
                </div>
              ))}
            </div>
          </div>
          <div style={{ flex: '1 1 0', position: 'relative' }}>
            <div style={{ borderRadius: 12, overflow: 'hidden', boxShadow: '0 30px 60px rgba(0,0,0,.45)', border: '1px solid rgba(255,255,255,.15)' }}>
              <div style={{ background: '#1b2438', padding: '8px 12px', display: 'flex', gap: 6 }}>
                {['#ff5f57', '#febc2e', '#28c840'].map((c) => <span key={c} style={{ width: 10, height: 10, borderRadius: 5, background: c }} />)}
                <span style={{ color: '#8a97b3', fontSize: 12, marginLeft: 8 }}>3D 运行预览 · 整层抓取码垛</span>
              </div>
              <img src="/portal/cases/oip-demo.png" alt="码垛线 3D 运行预览" style={{ display: 'block', width: '100%' }} />
            </div>
            <div className="home-float" style={floatCard({ left: -28, bottom: 36 })}>
              <ApartmentOutlined style={{ color: COLORS.primary, fontSize: 20 }} />
              <div>
                <div style={{ fontSize: 12, color: COLORS.sub }}>AI 设计结果</div>
                <div style={{ fontWeight: 600 }}>15 台关键设备 · 6 道工序</div>
              </div>
            </div>
            <div className="home-float" style={floatCard({ right: -20, top: 64 })}>
              <CalculatorOutlined style={{ color: COLORS.accent, fontSize: 20 }} />
              <div>
                <div style={{ fontSize: 12, color: COLORS.sub }}>理论产能</div>
                <div style={{ fontWeight: 600 }}>600 箱/h · 40 托/h</div>
              </div>
            </div>
            <div className="home-float" style={floatCard({ right: 24, bottom: -22 })}>
              <FundOutlined style={{ color: '#16a34a', fontSize: 20 }} />
              <div>
                <div style={{ fontSize: 12, color: COLORS.sub }}>投资测算</div>
                <div style={{ fontWeight: 600 }}>总投资 199 万 · 回收期 2.3 年</div>
              </div>
            </div>
            <div className="home-float" style={floatCard({ left: -28, top: 64 })}>
              <BankOutlined style={{ color: '#7c3aed', fontSize: 20 }} />
              <div>
                <div style={{ fontSize: 12, color: COLORS.sub }}>融资方案</div>
                <div style={{ fontWeight: 600 }}>拟融资 129 万 · DSCR 2.54</div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <StepsSection />

      {/* 典型案例 */}
      <section className="page" style={{ paddingTop: 16 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: 20 }}>
          <div>
            <h2 className="page-title">典型案例</h2>
            <p className="page-sub" style={{ margin: 0 }}>一期聚焦固定式箱件码垛，覆盖整层抓取、单箱码垛与多路线车间方案</p>
          </div>
          <Button type="link" onClick={() => nav('/cases')}>全部案例 <ArrowRightOutlined /></Button>
        </div>
        <Row gutter={[24, 24]}>
          {CASES.map((c) => (
            <Col xs={24} md={8} key={c.id}>
              <CaseCard c={c} />
            </Col>
          ))}
        </Row>
      </section>

      {/* 平台能力 */}
      <section className="cap-section">
        <div className="cap-grid-bg" />
        <div className="page cap-inner">
          <div className="cap-head">
            <div className="wf-kicker" style={{ color: '#7dd3fc' }}>PLATFORM · 平台能力</div>
            <h2 className="cap-title">平台能力</h2>
            <p className="cap-sub">从设计、仿真到投融资与运营，一个平台贯通码垛线的全生命周期</p>
          </div>
          <div className="cap-cards">
            {CAPABILITIES.map((c) => (
              <div key={c.title} className="cap-card">
                <div className="cap-card-top">
                  <span className="cap-icon">{c.icon}</span>
                  <span className="cap-tag">{c.tag}</span>
                </div>
                <div className="cap-card-title">{c.title}</div>
                <div className="cap-card-desc">{c.desc}</div>
                <span className="cap-card-line" />
              </div>
            ))}
          </div>
        </div>
      </section>
    </>
  )
}

function floatCard(pos: React.CSSProperties): React.CSSProperties {
  return {
    position: 'absolute', ...pos, background: '#fff', color: COLORS.text, borderRadius: 10, padding: '12px 16px',
    display: 'flex', gap: 12, alignItems: 'center', boxShadow: '0 12px 32px rgba(11,26,51,.25)',
  }
}
