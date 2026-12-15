import { Button, Card, Col, Empty, Row, Statistic, Tag } from 'antd'
import { ArrowRightOutlined, PlayCircleOutlined } from '@ant-design/icons'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { CASES, type DemoCase } from '../data/cases'
import { ROUTE_CASES, type Measured } from '../data/routeCases'
import { SCENE } from '../data/devices'
import { DEMO_DESIGN } from '../data/designMock'
import { Plan2D } from '../components/Plan2D'
import { OipViewer } from '../oip/OipViewer'
import { PlayerControls } from '../oip/PlayerControls'
import type { OipBridge } from '../oip/oipBridge'
import { computeThroughput, OIP_DEMO_TAKT } from '../domain/throughput'
import { COLORS } from '../theme'
import { PageHeader } from '../components/PageHeader'
import { hudTitle } from '../components/tech'

const sample = computeThroughput(OIP_DEMO_TAKT)

export function CaseDetail() {
  const { id } = useParams()
  const c = CASES.find((x) => x.id === id)
  if (!c) return <div className="page"><Empty description="案例不存在" /></div>
  // 按案例 id 重新挂载：在同车间方案之间跳转时，3D、选中等状态全部重置
  return <CaseBody key={c.id} c={c} />
}

function CaseBody({ c }: { c: DemoCase }) {
  const nav = useNavigate()
  const route = ROUTE_CASES[c.id]
  const [show3d, setShow3d] = useState(false)
  const [bridge, setBridge] = useState<OipBridge | null>(null)
  const [sel, setSel] = useState<string | null>(null)
  const steps = route ? route.steps : DEMO_DESIGN.steps.map((s) => s.name)
  const siblings = c.group ? CASES.filter((x) => x.group === c.group && x.id !== c.id) : []

  return (
    <>
    <PageHeader
      breadcrumb={[{ title: '案例库', to: '/cases' }, { title: c.title }]}
      title={c.title}
      tags={<>{c.tags.map((t) => <span key={t} className="tag-lite">{t}</span>)}</>}
      subtitle={c.warehouse}
      info={[{ label: '产能', value: c.capacity }, { label: '参考面积', value: `${c.areaM2.toLocaleString()} m²` }]}
    />
    <div className="page" style={{ paddingTop: 20 }}>

      <Row gutter={[20, 16]}>
        <Col xs={24} md={16}>
          <Card title={hudTitle('工艺描述', 'PROCESS')} style={{ marginBottom: 20 }}>
            <p style={{ margin: 0, lineHeight: 1.9 }}>{c.process}</p>
            {c.hasOip && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 14 }}>
                {steps.map((name, i) => (
                  <Tag key={name} color="blue" style={{ fontSize: 13, padding: '2px 10px' }}>{i + 1}. {name}</Tag>
                ))}
              </div>
            )}
          </Card>
          {c.hasOip ? (
            <>
              <Card title={hudTitle('2D 布局', 'LAYOUT')} styles={{ body: { padding: 0, height: 460 } }} style={{ marginBottom: 20 }}>
                <Plan2D
                  parts={route?.parts ?? SCENE.parts}
                  keyDeviceIds={route?.keyDeviceIds}
                  flows={route?.flows}
                  selectedId={sel}
                  onSelect={(id) => { setSel(id); bridge?.select(id) }}
                />
              </Card>
              <Card
                title={hudTitle('3D 运行场景', '3D SCENE')}
                extra={show3d && <PlayerControls bridge={bridge} size="small" />}
                styles={{ body: { padding: 0, height: 520, position: 'relative', background: '#17181c' } }}
              >
                {show3d ? (
                  <OipViewer mode="present" scene={route?.oip} onBridge={(b) => setBridge(b)} />
                ) : (
                  <div style={{ position: 'absolute', inset: 0, backgroundImage: `url(${c.cover})`, backgroundSize: 'cover', display: 'grid', placeItems: 'center' }}>
                    <Button type="primary" size="large" icon={<PlayCircleOutlined />} onClick={() => setShow3d(true)}>加载 3D 场景</Button>
                  </div>
                )}
              </Card>
            </>
          ) : (
            <Card title={hudTitle('工艺示意', 'SCHEMATIC')}>
              <img src={c.cover} alt={`${c.title} 工艺示意图`} style={{ display: 'block', width: '100%', borderRadius: 6, border: `1px solid ${COLORS.border}` }} />
              <div style={{ marginTop: 10, fontSize: 13, color: COLORS.sub }}>工艺示意图，2D / 3D 场景待接入</div>
            </Card>
          )}
        </Col>
        <Col xs={24} md={8}>
          <Card title={hudTitle(route ? '产出 · 仿真实测' : '产出测算', 'OUTPUT')} style={{ marginBottom: 20 }}>
            {route ? (
              <RouteOutput m={route.measured} />
            ) : c.hasOip ? (
              <>
                <Row gutter={[16, 16]}>
                  <Col span={12}><Statistic title="理论产能" value={sample.casesPerHour ?? 0} suffix="箱/h" /></Col>
                  <Col span={12}><Statistic title="理论产能" value={sample.palletsPerHour ?? 0} suffix="托/h" /></Col>
                  <Col span={12}><Statistic title="预计班产" value={sample.casesPerShift ?? 0} suffix="箱/班" /></Col>
                  <Col span={12}><Statistic title="瓶颈" value={sample.stages.find((s) => s.isBottleneck)?.label ?? '—'} styles={{ content: { fontSize: 18, color: COLORS.accent } }} /></Col>
                </Row>
                <div style={{ color: COLORS.sub, fontSize: 13, marginTop: 14, lineHeight: 1.7 }}>按 8 h/班、90% 可用率估算，节拍取默认值。</div>
              </>
            ) : (
              <Statistic title="参考产能" value={c.capacity} styles={{ content: { fontSize: 20 } }} />
            )}
          </Card>
          <Card title={hudTitle('适用条件', 'SCOPE')} size="small" style={{ marginBottom: 20 }}>
            {[
              ['适用仓库', c.warehouse],
              ['参考面积', `${c.areaM2.toLocaleString()} m²`],
              ['包含内容', c.tags.join('、')],
            ].map(([k, v]) => (
              <div key={k} style={{ display: 'flex', fontSize: 14, padding: '6px 0', borderBottom: `1px dashed ${COLORS.border}` }}>
                <span style={{ color: COLORS.sub, width: 72, flex: 'none' }}>{k}</span>
                <span>{v}</span>
              </div>
            ))}
          </Card>
          {siblings.length > 0 && (
            <Card title={hudTitle('同车间其他路线方案', 'ROUTES')} size="small" style={{ marginBottom: 20 }}>
              {siblings.map((x) => (
                <Link key={x.id} to={`/cases/${x.id}`} style={{ display: 'block', padding: '8px 0', borderBottom: `1px dashed ${COLORS.border}` }}>
                  <div style={{ fontWeight: 600 }}>{x.title}</div>
                  <div style={{ color: COLORS.sub, fontSize: 13 }}>{x.warehouse}</div>
                </Link>
              ))}
            </Card>
          )}
          <Card style={{ background: '#f5f8ff', borderColor: '#e1eaff' }}>
            <div style={{ fontSize: 16, fontWeight: 600, marginBottom: 6 }}>用自己的图纸试一试</div>
            <div style={{ color: COLORS.sub, fontSize: 14, marginBottom: 14 }}>上传厂房资料，AI 生成码垛流水线设计</div>
            <Button type="primary" icon={<ArrowRightOutlined />} iconPlacement="end" onClick={() => nav('/projects/new')}>创建方案</Button>
          </Card>
        </Col>
      </Row>
    </div>
    </>
  )
}

/** 路线案例的产出：OIP 仿真实测（scripts/capture-case-covers.mjs） */
function RouteOutput({ m }: { m: Measured | null }) {
  if (!m) return <div style={{ color: COLORS.sub }}>实测数据整理中</div>
  return (
    <>
      <Row gutter={[16, 16]}>
        <Col span={12}><Statistic title="实测产能" value={m.casesPerHour} suffix="箱/h" /></Col>
        <Col span={12}><Statistic title="实测产能" value={m.palletsPerHour} suffix="托/h" /></Col>
        <Col span={12}><Statistic title="单托周期" value={m.palletCycleS} suffix="s" /></Col>
        <Col span={12}><Statistic title="每托" value={`${m.casesPerPallet} 箱 · ${m.layers} 层`} styles={{ content: { fontSize: 18 } }} /></Col>
      </Row>
      <div style={{ color: COLORS.sub, fontSize: 13, marginTop: 14, lineHeight: 1.7 }}>按 OIP 仿真中相邻两托的完整周期（含换托）折算，节拍以源文件设定为准。</div>
    </>
  )
}
