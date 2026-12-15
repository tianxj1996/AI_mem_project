import { App as AntApp, Button, Modal, Radio, Tag } from 'antd'
import { useMemo, useState } from 'react'
import {
  GRIPPER_OPTIONS, ROBOT_OPTIONS, SWAP_TITLE, equipmentIds, optionOf, payloadCheck, resolveEquipment,
  type EquipmentChoice, type GripperOption, type RobotOption, type SwapKind,
} from '../../data/equipmentOptions'
import { DEFAULT_QUOTE_PARAMS } from '../../data/demoQuote'
import { api } from '../../services/api'
import { COLORS } from '../../theme'
import { previewSwap, type SwapSnapshot } from './swapPreview'
import { wan, yuan } from './QuoteParts'
import type { DetailCtx } from './ProjectDetail'

const isRobot = (o: RobotOption | GripperOption): o is RobotOption => 'payloadKg' in o

/** 型号的关键参数一行 */
const paramsText = (o: RobotOption | GripperOption) =>
  isRobot(o) ? `额定负载 ${o.payloadKg} kg · 基础抓放 ${o.cycleS} s/次` : `自重 ${o.weightKg} kg · 抓放周期 +${o.extraCycleS} s`

const colorOf = (o: RobotOption | GripperOption) => (isRobot(o) ? o.armColor : o.paintColor)

function Swatch({ color }: { color: string | null }) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, color: COLORS.sub, whiteSpace: 'nowrap' }}>
      <span style={{ width: 14, height: 14, borderRadius: 3, border: `1px solid ${COLORS.border}`, background: color ?? 'linear-gradient(135deg, #d0601a 50%, #f5f6f7 50%)' }} />
      {color ? '3D 颜色' : '原色'}
    </span>
  )
}

const capacity = (v: number | null) => (v === null ? '—' : Math.round(v).toLocaleString('zh-CN'))
const payback = (v: number | null) => (v === null ? '—' : v.toFixed(2))

/** 设计方案 · 更换型号弹窗：对比候选、预览变化，确认即保存 */
export function SwapModal({ ctx, kind, open, onClose }: { ctx: DetailCtx; kind: SwapKind; open: boolean; onClose(): void }) {
  const { project } = ctx
  const { message } = AntApp.useApp()
  const current = resolveEquipment(project.quoteParams.equipment)
  const currentId = optionOf(current, kind).id
  const [picked, setPicked] = useState(currentId)
  const [saving, setSaving] = useState(false)
  const options: (RobotOption | GripperOption)[] = kind === 'robot' ? ROBOT_OPTIONS : GRIPPER_OPTIONS
  const input = project.versions[project.versions.length - 1]!.input
  const combo = (o: RobotOption | GripperOption): EquipmentChoice => (isRobot(o) ? { ...current, robot: o } : { ...current, gripper: o as GripperOption })
  const checkOf = (o: RobotOption | GripperOption) => payloadCheck(combo(o), project.takt.casesPerCycle, input.caseWeightKg)
  // 原配永远可选（保证随时能恢复），其余超负载的不能选
  const blocked = (o: RobotOption | GripperOption) => !o.original && !checkOf(o).ok

  const pickedOption = options.find((o) => o.id === picked)!
  const base = ctx.quoteDraft ?? { ...DEFAULT_QUOTE_PARAMS, ...project.quoteParams }
  const preview = useMemo(
    () => (picked === currentId ? null : previewSwap(project, base, equipmentIds(combo(pickedOption)))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [picked, project, ctx.quoteDraft],
  )

  const confirm = async () => {
    if (!preview) return
    setSaving(true)
    try {
      const p = await api.saveEquipment(project.id, equipmentIds(combo(pickedOption)))
      ctx.setProject(p)
      const manual = preview.cycleFollows ? '' : `；抓放周期为手动值 ${project.takt.robotCycleS ?? '—'} s，未随型号更新`
      message.success(`已更换为「${pickedOption.label}」：项目总投资 ${wan(preview.before.totalInvestment)} → ${wan(preview.after.totalInvestment)} 万元${manual}`)
      onClose()
    } catch (e) {
      message.error(e instanceof Error ? e.message : '更换失败')
    } finally {
      setSaving(false)
    }
  }

  const row = (label: string, f: (s: SwapSnapshot) => string, unit: string) =>
    preview && (
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '4px 0' }}>
        <span style={{ color: COLORS.sub }}>{label}</span>
        <span style={{ fontVariantNumeric: 'tabular-nums' }}>
          {f(preview.before)} → <b>{f(preview.after)}</b> {unit}
        </span>
      </div>
    )

  return (
    <Modal
      open={open}
      title={`更换${SWAP_TITLE[kind]}`}
      width={640}
      onCancel={onClose}
      destroyOnHidden
      footer={[
        <Button key="cancel" onClick={onClose}>取消</Button>,
        <Button key="ok" type="primary" loading={saving} disabled={!preview || blocked(pickedOption)} onClick={confirm}>确认更换</Button>,
      ]}
    >
      <div style={{ color: COLORS.sub, fontSize: 13, marginBottom: 12 }}>
        候选型号为示例数据，新增型号按估算价；更换后价格、节拍与 3D 外观随之变化。
      </div>
      <Radio.Group value={picked} onChange={(e) => setPicked(e.target.value as string)} style={{ display: 'flex', flexDirection: 'column', gap: 10, width: '100%' }}>
        {options.map((o) => {
          const check = checkOf(o)
          const diff = o.unitPrice - optionOf(current, kind).unitPrice
          return (
            <Radio
              key={o.id}
              value={o.id}
              disabled={blocked(o)}
              style={{ alignItems: 'flex-start', padding: 12, margin: 0, border: `1px solid ${picked === o.id ? COLORS.primary : COLORS.border}`, borderRadius: 8, width: '100%' }}
            >
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
                  <b>{o.label}</b>
                  {o.original && <Tag style={{ marginInlineEnd: 0 }}>原配</Tag>}
                  {o.id === currentId && <Tag color="blue" style={{ marginInlineEnd: 0 }}>当前</Tag>}
                  <Swatch color={colorOf(o)} />
                </div>
                <div style={{ fontSize: 13, color: COLORS.sub }}>{o.spec}</div>
                <div style={{ fontSize: 13, color: COLORS.sub }}>{paramsText(o)}</div>
                <div style={{ fontSize: 13 }}>
                  {yuan(o.unitPrice)} 元 · {o.basis}
                  {o.id !== currentId && (
                    <span style={{ marginLeft: 8, color: diff > 0 ? COLORS.accent : '#16a34a' }}>
                      {diff > 0 ? '+' : diff < 0 ? '−' : '±'}{yuan(Math.abs(diff))}
                    </span>
                  )}
                </div>
                {!check.ok && (
                  <div style={{ fontSize: 13, color: blocked(o) ? '#d4380d' : '#d46b08' }}>
                    负载不足：需 {check.neededKg} kg，额定 {check.ratedKg} kg{blocked(o) ? '' : '（原配仍可选）'}
                  </div>
                )}
              </div>
            </Radio>
          )
        })}
      </Radio.Group>
      {preview && (
        <div style={{ marginTop: 16, padding: '10px 12px', background: '#f5f6f7', borderRadius: 8, fontSize: 14 }}>
          <div style={{ fontWeight: 600, marginBottom: 4 }}>更换后</div>
          {row('项目总投资', (s) => wan(s.totalInvestment), '万元')}
          {row('理论产能', (s) => capacity(s.casesPerHour), '箱/h')}
          {row('静态回收期', (s) => payback(s.staticPayback), '年')}
          {!preview.hasUsableCalc && (
            <div style={{ fontSize: 13, color: COLORS.sub, marginTop: 4 }}>
              {project.calcs.length ? '产出测算不是当前方案版本的结果，回收期未按新型号重算；请在「节拍与产出」中重新计算' : '回收期需先在「节拍与产出」中计算产出'}
            </div>
          )}
          {!preview.cycleFollows && (
            <div style={{ fontSize: 13, color: COLORS.sub, marginTop: 4 }}>抓放周期为手动值 {project.takt.robotCycleS ?? '—'} s，不随型号更新</div>
          )}
        </div>
      )}
    </Modal>
  )
}
