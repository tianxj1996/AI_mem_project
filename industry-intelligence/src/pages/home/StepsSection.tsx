import { Button } from 'antd'
import { ArrowRightOutlined, BankOutlined, CalculatorOutlined, CheckOutlined, DeploymentUnitOutlined, FileSearchOutlined, FundOutlined } from '@ant-design/icons'
import type { CSSProperties, ReactNode } from 'react'
import { useNavigate } from 'react-router'

interface Hud { label: string; value: string; style: CSSProperties; tone?: 'blue' | 'green' | 'orange' }
interface Step {
  no: string
  tag: string
  icon: ReactNode
  title: string
  desc: string
  outputs: string[]
  screen: string
  image: string
  inset?: { image: string; label: string }
  live?: boolean
  hud: Hud[]
}

const STEPS: Step[] = [
  {
    no: '01', tag: 'AI 设计', icon: <FileSearchOutlined />, title: 'AI 设计码垛流水线',
    desc: '上传厂房平面图或测绘数据，填写可用面积、来料与出站位置、箱件与垛型需求。AI 识别场地与物料走向，按工艺模板生成码垛流水线，工艺顺序、设备清单、空间布局与设计依据一次给出。',
    outputs: ['工艺顺序与物料流向', '设备清单，设备 ID 贯穿 2D、3D 与报价', '布局依据与待确认项'],
    screen: '设计方案 · 工艺步骤与物料流向', image: '/portal/home/step-1.jpg',
    hud: [
      { label: 'AI 识别', value: '西侧来料 → 东侧入库', style: { right: -28, top: 72 } },
      { label: '生成结果', value: '6 道工序 · 15 台关键设备', style: { left: -32, bottom: 56 }, tone: 'green' },
    ],
  },
  {
    no: '02', tag: '2D / 3D 预览', icon: <DeploymentUnitOutlined />, title: '2D 布局与 3D 运行预览',
    desc: '同一份结构化布局同时生成 2D 平面图与可交互 3D 场景。2D 看尺寸与物流方向，3D 看设备怎么动：可旋转、缩放、定位设备，按 1×–8× 倍速播放码垛动作；在 2D 中选中的设备，3D 中同步定位。',
    outputs: ['2D 布局、比例尺与物流方向', '3D 运行预览，播放 / 暂停 / 1×–8× 倍速', '2D ↔ 3D 设备联动定位'],
    screen: '3D 运行预览 · OIP 引擎', image: '/portal/home/step-2-3d.jpg', live: true,
    inset: { image: '/portal/home/step-2-2d.jpg', label: '2D 布局' },
    hud: [
      { label: '3D 运行中', value: '六轴机器人 · 整层抓取 5 箱', style: { right: -28, top: 64 }, tone: 'green' },
      { label: '2D ↔ 3D', value: '选中设备同步定位', style: { right: 36, bottom: -22 } },
    ],
  },
  {
    no: '03', tag: '产出测算', icon: <CalculatorOutlined />, title: '产出与瓶颈测算',
    desc: '在设备表补充来料频率、抓取周期、换托与缠膜时间、班次与可用率。各工序能力统一折算为箱/h，取最低值得到整线理论产出，自动标出瓶颈并估算班产；每次测算留档，可前后对比。',
    outputs: ['箱/h、托/h、箱/班', '工序能力对比与瓶颈识别', '测算记录留档，前后对比'],
    screen: '节拍与产出 · 预计产出与瓶颈', image: '/portal/home/step-3.jpg',
    hud: [
      { label: '整线瓶颈', value: '码垛与换托 · 600 箱/h', style: { left: -36, top: '58%' }, tone: 'orange' },
      { label: '预计班产', value: '4,320 箱/班', style: { right: -24, top: 120 } },
    ],
  },
  {
    no: '04', tag: '投资测算', icon: <FundOutlined />, title: '投资与回报测算',
    desc: '按设备清单生成 12 位编码的分项报价，逐级汇总工程费用、其他费用与预备费，得到项目总投资；结合替代人工与运行成本，测算年净收益、静态 / 动态回收期、NPV 与 IRR。指标卡与图表集中呈现关键指标，并自动给出要点解读与敏感性分析。',
    outputs: ['项目总投资与 12 位编码分项清单', '回收期、NPV、IRR 与 10 年现金流', '要点解读与敏感性分析'],
    screen: '投资与报价 · 投资测算', image: '/portal/home/step-4.jpg',
    hud: [
      { label: '项目总投资', value: '199.46 万元', style: { right: -24, top: -24 } },
      { label: '静态回收期', value: '2.33 年 · IRR 41.6%', style: { left: -32, bottom: 36 }, tone: 'green' },
    ],
  },
  {
    no: '05', tag: '融资方案', icon: <BankOutlined />, title: '融资与贷款方案',
    desc: '按《制造业贷款方案》测算资金缺口，用 13 项核心财务数据判断主体准入红线，匹配固定资产贷款、设备融资租赁、流动资金贷款与政策贴息，生成组合方案与分期还款计划；以 DSCR ≥ 1.2 校核偿债能力，并汇总审批材料数据包。',
    outputs: ['资金缺口、提款节奏与融资结构', '固贷 + 流贷 + 贴息组合方案与还款计划', 'DSCR 校核与审批材料数据包'],
    screen: '融资与贷款 · 融资方案', image: '/portal/home/step-5.jpg',
    hud: [
      { label: '拟融资金额', value: '129.46 万元', style: { right: -24, top: -24 } },
      { label: '偿债覆盖', value: 'DSCR 2.54 · 综合成本 3.11%', style: { left: -32, bottom: 36 }, tone: 'green' },
    ],
  },
]

/** 步骤之间传递的数据 */
const HANDOFF = ['结构化布局 · 设备 ID', '设备实例 · 节拍参数', '产能 600 箱/h → 替代人工 10 人', '总投资 199.46 万 · 年净收益 85.49 万']

export function StepsSection() {
  const nav = useNavigate()
  return (
    <section className="wf-section">
      <div className="wf-inner">
        <div className="wf-head">
          <div className="wf-kicker">WORKFLOW · 一体化流程</div>
          <h2 className="wf-title">五步完成码垛线设计、投资与融资</h2>
          <p className="wf-sub">在门户内完成图纸上传、AI 设计、2D/3D 预览、产出测算、投资测算与融资方案，每一步的结果自动流入下一步</p>
          <div className="wf-rail">
            {STEPS.map((s, i) => (
              <a key={s.no} className="wf-rail-node" href={`#step-${s.no}`} onClick={(e) => { e.preventDefault(); document.getElementById(`step-${s.no}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }) }}>
                <span className="wf-rail-dot">{s.no}</span>
                <span>{s.tag}</span>
                {i < STEPS.length - 1 && <span className="wf-rail-line" />}
              </a>
            ))}
          </div>
        </div>

        {STEPS.map((s, i) => (
          <div key={s.no}>
            <article id={`step-${s.no}`} className={`wf-step ${i % 2 ? 'wf-step-rev' : ''}`}>
              <div className="wf-text">
                <span className="wf-watermark">{s.no}</span>
                <div className="wf-step-tag"><span>STEP {s.no}</span>{s.tag}</div>
                <div className="wf-title-row">
                  <span className="wf-icon">{s.icon}</span>
                  <h3>{s.title}</h3>
                </div>
                <p className="wf-desc">{s.desc}</p>
                <div className="wf-out-label">输出</div>
                <ul className="wf-outputs">
                  {s.outputs.map((o) => (
                    <li key={o}><span className="wf-check"><CheckOutlined /></span>{o}</li>
                  ))}
                </ul>
              </div>

              <div className="wf-visual">
                <div className="wf-frame">
                  <div className="wf-frame-bar">
                    <span className="wf-dots"><i /><i /><i /></span>
                    <span className="wf-frame-title">{s.screen}</span>
                  </div>
                  <div className="wf-screen">
                    <img src={s.image} alt={s.screen} />
                  </div>
                  {s.inset && (
                    <div className="wf-inset">
                      <div className="wf-inset-label">{s.inset.label}</div>
                      <img src={s.inset.image} alt={s.inset.label} />
                    </div>
                  )}
                  {s.hud.map((h) => (
                    <div key={h.label} className={`wf-hud wf-hud-${h.tone ?? 'blue'}`} style={h.style}>
                      <span className="wf-hud-dot" />
                      <div>
                        <div className="wf-hud-label">{h.label}</div>
                        <div className="wf-hud-value">{h.value}</div>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="wf-caption">方案「苏州吴中仓 · 2 号码垛线」实际页面</div>
              </div>
            </article>

            {i < STEPS.length - 1 && (
              <div className="wf-handoff">
                <span className="wf-flow" />
                <span className="wf-handoff-chip">{HANDOFF[i]}</span>
                <span className="wf-flow" />
              </div>
            )}
          </div>
        ))}

        <div className="wf-cta">
          <div>
            <div className="wf-cta-title">从一张图纸开始，得到一条可运行、可测算的码垛线</div>
            <div className="wf-cta-sub">示例方案已预置，可直接查看完整的五步结果</div>
          </div>
          <div style={{ display: 'flex', gap: 12 }}>
            <Button size="large" onClick={() => nav('/cases/layer-palletizing')}>查看案例</Button>
            <Button type="primary" size="large" icon={<ArrowRightOutlined />} iconPlacement="end" onClick={() => nav('/projects/new')}>创建方案</Button>
          </div>
        </div>
      </div>
    </section>
  )
}
