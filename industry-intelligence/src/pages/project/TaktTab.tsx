import { Alert, App as AntApp, Button, Card, Col, Empty, InputNumber, Row, Switch, Table, Tag, Tooltip } from 'antd'
import { ArrowDownOutlined, ArrowUpOutlined, CalculatorOutlined, ExperimentOutlined, InfoCircleOutlined } from '@ant-design/icons'
import { useEffect, useMemo, useRef, useState } from 'react'
import { api } from '../../services/api'
import { computeThroughput, OIP_DEMO_TAKT, type StageResult, type TaktInput } from '../../domain/throughput'
import { keyDeviceById, type DeviceCategory } from '../../data/devices'
import { isOriginalChoice, modelCycleS, resolveEquipment } from '../../data/equipmentOptions'
import { COLORS } from '../../theme'
import { hudTitle } from '../../components/tech'
import type { DetailCtx } from './ProjectDetail'

type NumKey = 'infeedPerMin' | 'beltSpeed' | 'pitchMm' | 'robotCycleS' | 'casesPerCycle' | 'casesPerPallet' | 'palletChangeS' | 'wrapCycleS' | 'shiftHours' | 'availability' | 'shiftsPerDay'
type BoolKey = 'palletChangeBlocks' | 'wrapParallel'
type Source = 'oip' | 'assumed'

interface NumField { kind: 'num'; name: NumKey; label: string; unit: string; source?: Source; optional?: boolean; step?: number; hint?: string }
interface BoolField { kind: 'bool'; name: BoolKey; label: string }
interface Group { key: string; title: string; cats: DeviceCategory[]; fields: (NumField | BoolField)[] }

const GROUPS: Group[] = [
  {
    key: 'infeed', title: '来料和输送', cats: ['来料输送', '排箱移载'],
    fields: [
      { kind: 'num', name: 'infeedPerMin', label: '来料频率', unit: '箱/min', source: 'oip' },
      { kind: 'num', name: 'beltSpeed', label: '带速', unit: 'm/s', optional: true, step: 0.1, hint: '需要估算输送能力时与节距一起填写' },
      { kind: 'num', name: 'pitchMm', label: '节距（箱长 + 间隙）', unit: 'mm', optional: true, step: 10 },
    ],
  },
  {
    key: 'robot', title: '机器人与夹具', cats: ['码垛机器人'],
    fields: [
      { kind: 'num', name: 'robotCycleS', label: '一次完整抓放循环', unit: 's/次', source: 'assumed', step: 0.5 },
      { kind: 'num', name: 'casesPerCycle', label: '每周期处理箱数', unit: '箱/次', source: 'oip' },
    ],
  },
  {
    key: 'pallet', title: '托盘与换托', cats: ['托盘供给'],
    fields: [
      { kind: 'num', name: 'casesPerPallet', label: '每托箱数', unit: '箱/托', source: 'oip' },
      { kind: 'num', name: 'palletChangeS', label: '换托用时', unit: 's/托', source: 'assumed' },
      { kind: 'bool', name: 'palletChangeBlocks', label: '换托期间码垛位停等' },
    ],
  },
  {
    key: 'wrap', title: '包装与出站', cats: ['缠膜', '出站物流'],
    fields: [
      { kind: 'num', name: 'wrapCycleS', label: '缠膜/出站处理周期', unit: 's/托', source: 'assumed' },
      { kind: 'bool', name: 'wrapParallel', label: '可与码垛并行' },
    ],
  },
  {
    key: 'shift', title: '班次与运行条件', cats: [],
    fields: [
      { kind: 'num', name: 'shiftHours', label: '班次时长', unit: 'h/班', source: 'assumed', step: 0.5 },
      { kind: 'num', name: 'availability', label: '预计可用率', unit: '%', source: 'assumed' },
      { kind: 'num', name: 'shiftsPerDay', label: '每日班次', unit: '班/日', optional: true },
    ],
  },
]

/** 表单里的可用率用 %，存储与计算用 0–1 */
const toForm = (t: TaktInput): TaktInput => ({ ...t, availability: t.availability !== undefined ? Math.round(t.availability * 1000) / 10 : undefined })
const fromForm = (f: TaktInput): TaktInput => ({ ...f, availability: f.availability !== undefined && f.availability !== null ? f.availability / 100 : undefined })

const fmt = (v: number | null | undefined, digits = 0) => (v === null || v === undefined ? '—' : v.toLocaleString('zh-CN', { maximumFractionDigits: digits }))

export function TaktTab({ ctx }: { ctx: DetailCtx }) {
  const { project, setProject, selectedId } = ctx
  const { message } = AntApp.useApp()
  const [form, setForm] = useState<TaktInput>(() => toForm(project.takt))
  const [saving, setSaving] = useState(false)
  const choice = resolveEquipment(project.quoteParams.equipment)
  const modelCycle = modelCycleS(choice)
  const swapped = !isOriginalChoice(choice)
  const savedKey = JSON.stringify(project.takt)
  const prevSaved = useRef({ key: savedKey, takt: project.takt })
  useEffect(() => {
    prevSaved.current = { key: savedKey, takt: project.takt }
    setForm(toForm(project.takt))
  }, [project.id]) // eslint-disable-line react-hooks/exhaustive-deps
  // 已保存的节拍变化（如在设计方案中更换型号）：表单未修改则同步；已修改则只在周期仍为旧值时替换，其他修改保留
  useEffect(() => {
    const prev = prevSaved.current
    prevSaved.current = { key: savedKey, takt: project.takt }
    if (prev.key === savedKey) return
    setForm((f) => {
      if (JSON.stringify(fromForm(f)) === JSON.stringify(prev.takt)) return toForm(project.takt)
      return f.robotCycleS === prev.takt.robotCycleS ? { ...f, robotCycleS: project.takt.robotCycleS } : f
    })
  }, [savedKey]) // eslint-disable-line react-hooks/exhaustive-deps

  const last = project.calcs[project.calcs.length - 1]
  const prev = project.calcs[project.calcs.length - 2]
  const currentVersion = project.versions[project.versions.length - 1]!
  const target = currentVersion.input.targetPerHour
  const dirty = JSON.stringify(fromForm(form)) !== JSON.stringify(project.takt)
  const preview = useMemo(() => computeThroughput(fromForm(form)), [form])
  const focus = selectedId ? keyDeviceById(selectedId) : undefined
  const focusGroup = focus ? GROUPS.find((g) => g.cats.includes(focus.category))?.key : undefined

  const set = (k: keyof TaktInput, v: unknown) => setForm((f) => ({ ...f, [k]: v === null ? undefined : v }))
  const calc = async () => {
    setSaving(true)
    try {
      const p = await api.saveTakt(project.id, fromForm(form))
      setProject(p)
      const r = p.calcs[p.calcs.length - 1]!.result
      if (r.complete) message.success(`计算完成：理论 ${fmt(r.casesPerHour)} 箱/h`)
      else message.warning('关键节拍未填写完整，已保存当前参数')
    } finally {
      setSaving(false)
    }
  }

  const sourceTag = (f: NumField) => {
    const v = form[f.name]
    if (v === undefined || v === null) return f.optional ? <Tag>选填</Tag> : <Tag color="orange">待填写</Tag>
    // 已更换型号时，抓放周期的来源按所选型号说明；原配方案外观不变
    if (f.name === 'robotCycleS' && swapped) {
      if (v === modelCycle) {
        const breakdown = `${choice.robot.label} ${choice.robot.cycleS} s + ${choice.gripper.label} ${choice.gripper.extraCycleS} s`
        return <Tooltip title={breakdown}><Tag color="blue">按所选型号</Tag></Tooltip>
      }
      return (
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <Tag color="green">用户填写</Tag>
          <span style={{ fontSize: 12, color: COLORS.sub, whiteSpace: 'nowrap' }}>型号值 {modelCycle} s</span>
        </span>
      )
    }
    const demo = toForm(OIP_DEMO_TAKT)[f.name]
    if (v === demo && f.source === 'oip') return <Tag color="blue">取自 OIP 场景</Tag>
    if (v === demo && f.source === 'assumed') return <Tooltip title="默认值，待 OIP 实测或设备厂家确认"><Tag color="gold">默认值</Tag></Tooltip>
    return <Tag color="green">用户填写</Tag>
  }

  return (
    <div className="page" style={{ paddingTop: 24, maxWidth: 1480 }}>
      {focus && (
        <Alert
          showIcon
          type="info"
          style={{ marginBottom: 16 }}
          title={<span>正在为「<b>{focus.name}</b>」（{focus.id}）设置节拍，相关参数已高亮。</span>}
        />
      )}
      <Row gutter={[20, 16]}>
        {/* 参数 */}
        <Col xs={24} md={10}>
          <Card
            title={hudTitle('设备节拍与班次', 'TAKT')}
            extra={<Button size="small" icon={<ExperimentOutlined />} onClick={() => setForm(toForm({ ...OIP_DEMO_TAKT, robotCycleS: modelCycle }))}>恢复默认值</Button>}
            styles={{ body: { padding: 16 } }}
          >
            {GROUPS.map((g) => (
              <div
                key={g.key}
                style={{
                  border: `1px solid ${g.key === focusGroup ? COLORS.primary : COLORS.border}`,
                  background: g.key === focusGroup ? '#f3f6ff' : '#fff',
                  borderRadius: 8, padding: '10px 14px', marginBottom: 12,
                }}
              >
                <div style={{ fontWeight: 600, marginBottom: 6 }}>{g.title}</div>
                {g.fields.map((f) =>
                  f.kind === 'num' ? (
                    <div key={f.name} className="takt-field" style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '5px 0' }}>
                      <span className="takt-field-label" style={{ width: 150, flex: 'none', fontSize: 14 }}>
                        {f.label}
                        {f.hint && <Tooltip title={f.hint}><InfoCircleOutlined style={{ marginLeft: 4, color: COLORS.sub }} /></Tooltip>}
                      </span>
                      <InputNumber
                        aria-label={f.label}
                        style={{ width: 150 }}
                        min={0}
                        step={f.step ?? 1}
                        value={form[f.name] as number | undefined}
                        onChange={(v) => set(f.name, v)}
                        suffix={<span style={{ color: COLORS.sub, fontSize: 13 }}>{f.unit}</span>}
                        status={!f.optional && form[f.name] === undefined ? 'warning' : undefined}
                      />
                      {sourceTag(f)}
                    </div>
                  ) : (
                    <div key={f.name} className="takt-field" style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '5px 0' }}>
                      <span className="takt-field-label" style={{ width: 150, flex: 'none', fontSize: 14 }}>{f.label}</span>
                      <Switch checked={form[f.name] ?? (f.name === 'palletChangeBlocks')} onChange={(v) => set(f.name, v)} checkedChildren="是" unCheckedChildren="否" />
                    </div>
                  ),
                )}
              </div>
            ))}
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <Button type="primary" size="large" icon={<CalculatorOutlined />} loading={saving} onClick={calc}>
                计算产出
              </Button>
              {dirty && <span style={{ color: COLORS.accent, fontSize: 14 }}>参数已修改，点击「计算产出」更新结果</span>}
            </div>
          </Card>
        </Col>

        {/* 结果 */}
        <Col xs={24} md={14}>
          {!last ? (
            <Card style={{ height: '100%' }}>
              <Empty description="补充节拍后点击「计算产出」，得到理论与预计产出" style={{ marginTop: 80 }}>
                <div style={{ color: COLORS.sub, fontSize: 14 }}>
                  按当前参数预估：理论 <b>{fmt(preview.casesPerHour)}</b> 箱/h
                </div>
              </Empty>
            </Card>
          ) : (
            <ResultPanel calc={last} prev={prev} target={target} />
          )}
        </Col>
      </Row>
    </div>
  )
}

function ResultPanel({ calc, prev, target }: { calc: NonNullable<DetailCtx['project']['calcs'][number]>; prev?: DetailCtx['project']['calcs'][number]; target?: number }) {
  const r = calc.result
  const t = calc.input
  const maxCap = Math.max(...r.stages.map((s) => s.casesPerHour ?? 0), 1)
  const expectedPerHour = r.casesPerHour !== null && t.availability ? r.casesPerHour * t.availability : null
  const delta = (cur: number | null, old: number | null | undefined) => {
    if (cur === null || old === null || old === undefined || cur === old) return null
    const up = cur > old
    return (
      <span style={{ fontSize: 13, color: up ? '#16a34a' : '#dc2626', marginLeft: 6 }}>
        {up ? <ArrowUpOutlined /> : <ArrowDownOutlined />} {fmt(Math.abs(cur - old))}
      </span>
    )
  }
  const stat = (label: string, value: string, unit: string, d?: React.ReactNode, accent?: boolean) => (
    <div style={{ flex: 1, padding: '14px 18px', borderRadius: 10, background: accent ? COLORS.navy : '#f5f7fb', color: accent ? '#fff' : COLORS.text }}>
      <div style={{ fontSize: 13, color: accent ? '#9fb0cf' : COLORS.sub }}>{label}</div>
      <div style={{ fontSize: 28, fontWeight: 700, lineHeight: 1.3 }}>
        {value} <span style={{ fontSize: 14, fontWeight: 400 }}>{unit}</span>
        {d}
      </div>
    </div>
  )

  return (
    <Card
      title={hudTitle('预计产出与瓶颈', 'OUTPUT')}
      extra={<span style={{ color: COLORS.sub, fontSize: 13 }}>最后计算 {new Date(calc.at).toLocaleString('zh-CN')} · 基于方案 v{calc.designVersion}</span>}
    >
      {!r.complete && (
        <Alert type="warning" showIcon style={{ marginBottom: 16 }} title="关键节拍未填写完整，整线结果暂不出数" description={`待填写：${r.stages.filter((s) => s.missing.length).map((s) => s.label).join('、')}`} />
      )}
      <div style={{ display: 'flex', gap: 12, marginBottom: 16 }}>
        {stat('理论产能', fmt(r.casesPerHour), '箱/h', delta(r.casesPerHour, prev?.result.casesPerHour), true)}
        {stat('理论产能', fmt(r.palletsPerHour, 1), '托/h', delta(r.palletsPerHour, prev?.result.palletsPerHour))}
        {stat('预计班产', fmt(r.casesPerShift), '箱/班', delta(r.casesPerShift, prev?.result.casesPerShift))}
        {r.casesPerDay !== null && stat('预计日产', fmt(r.casesPerDay), '箱/日')}
      </div>

      <div style={{ display: 'flex', gap: 12, marginBottom: 20, fontSize: 14 }}>
        {[
          ['目标产量', target ? `${fmt(target)} 箱/h` : '未设定'],
          ['理论产能', `${fmt(r.casesPerHour)} 箱/h`],
          ['预计产量（含可用率）', `${fmt(expectedPerHour)} 箱/h`],
        ].map(([k, v]) => (
          <div key={k} style={{ flex: 1, border: `1px solid ${COLORS.border}`, borderRadius: 8, padding: '8px 12px' }}>
            <div style={{ color: COLORS.sub, fontSize: 13 }}>{k}</div>
            <div style={{ fontWeight: 600 }}>{v}</div>
          </div>
        ))}
        {target && expectedPerHour !== null && (
          <div style={{ display: 'flex', alignItems: 'center' }}>
            {expectedPerHour >= target ? <Tag color="green">满足目标</Tag> : <Tag color="orange">低于目标</Tag>}
          </div>
        )}
      </div>

      <div style={{ fontWeight: 600, marginBottom: 8 }}>工序能力明细</div>
      <Table<StageResult>
        size="small"
        rowKey="key"
        pagination={false}
        dataSource={r.stages}
        rowClassName={(s) => (s.isBottleneck ? 'row-bottleneck' : '')}
        columns={[
          { title: '工序', dataIndex: 'label', width: 150, render: (v, s) => <span style={{ fontWeight: s.isBottleneck ? 600 : 400 }}>{v}</span> },
          {
            title: '能力（箱/h）',
            render: (_, s) =>
              s.casesPerHour === null ? (
                <Tag color="orange">待填写</Tag>
              ) : (
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <div style={{ flex: 1, height: 10, background: '#eef2f8', borderRadius: 5, overflow: 'hidden' }}>
                    <div style={{ width: `${(s.casesPerHour / maxCap) * 100}%`, height: '100%', background: s.isBottleneck ? COLORS.accent : COLORS.primary, borderRadius: 5 }} />
                  </div>
                  <span style={{ width: 64, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{fmt(s.casesPerHour)}</span>
                </div>
              ),
          },
          {
            title: '状态', width: 110,
            render: (_, s) =>
              s.isBottleneck ? <Tag color="#f26b1d">瓶颈</Tag> : s.casesPerHour !== null && r.casesPerHour ? <span style={{ color: COLORS.sub, fontSize: 13 }}>余量 {Math.round((s.casesPerHour / r.casesPerHour - 1) * 100)}%</span> : null,
          },
        ]}
      />

      <Row gutter={[16, 16]} style={{ marginTop: 20 }}>
        <Col xs={24} md={10}>
          <div style={{ fontWeight: 600, marginBottom: 8 }}>耗时口径</div>
          {[
            ['每次抓放', t.robotCycleS ? `${fmt(t.robotCycleS, 1)} s/次` : '—'],
            ['每托工位周期', r.stationCycleS !== null ? `${fmt(r.stationCycleS, 1)} s/托` : '—'],
            ['整线节拍', r.casesPerHour ? `${fmt(3600 / r.casesPerHour, 2)} s/箱` : '—'],
          ].map(([k, v]) => (
            <div key={k} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14, padding: '4px 0', borderBottom: `1px dashed ${COLORS.border}` }}>
              <span style={{ color: COLORS.sub }}>{k}</span>
              <span>{v}</span>
            </div>
          ))}
        </Col>
        <Col xs={24} md={14}>
          <div style={{ fontWeight: 600, marginBottom: 8 }}>采用的假设</div>
          <ul style={{ margin: 0, paddingLeft: 18, color: COLORS.sub, fontSize: 14, lineHeight: 1.8 }}>
            {r.assumptions.map((a) => <li key={a}>{a}</li>)}
            <li>机器人循环、换托、缠膜时间与班次为默认值，待 OIP 实测</li>
            <li>班产按期望有效工时估算，「已出站整托」需按完整周期另计</li>
          </ul>
        </Col>
      </Row>
    </Card>
  )
}
