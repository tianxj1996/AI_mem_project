import { Alert, App as AntApp, Button, Drawer, InputNumber, Tag } from 'antd'
import { ControlOutlined, DashboardOutlined, LineChartOutlined, PieChartOutlined, ProfileOutlined, SaveOutlined, UnorderedListOutlined } from '@ant-design/icons'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { api } from '../../services/api'
import type { QuoteParams, Staffing } from '../../domain/quote'
import { DEFAULT_QUOTE_PARAMS, DEMO_QUOTE_ITEMS, evaluateDemoQuote, pricedItems, QUOTE_RATES } from '../../data/demoQuote'
import { SWAP_CODE, equipmentIds, optionOf, resolveEquipment, type SwapKind } from '../../data/equipmentOptions'
import { DEFAULT_PROFILE, evaluateDemoFinancing } from '../../data/demoFinancing'
import { FinanceEntry } from './FinanceParts'
import { keyDeviceById } from '../../data/devices'
import { COLORS } from '../../theme'
import type { DetailCtx } from './ProjectDetail'
import { AssetsCard, CompositionCard, EconomicsCard, ItemsCard, pct, RatesPanel, SensitivityCard, wan } from './QuoteParts'
import { CashflowLine, CategoryBars, CompositionDonut, IncomeCard, Insights, Tornado } from './QuoteVisuals'
import { QuoteStats } from './QuoteStats'
import { SubNav, type NavItem } from '../../components/tech'

type NumKey = 'laborCostPerYear' | 'manualCasesPerHour' | 'extraRolesPerShift' | 'maintRate' | 'electricityPerYear' | 'softwarePerYear' | 'discountRate'
interface Field { name: NumKey; label: string; unit: string; percent?: boolean; step?: number; source: string; positive?: boolean }

const FIELDS: { title: string; fields: Field[] }[] = [
  {
    title: '人工对照',
    fields: [
      { name: 'laborCostPerYear', label: '人均年人工成本', unit: '元/(人·年)', step: 5000, source: '南京资料' },
      { name: 'manualCasesPerHour', label: '人工单产', unit: '箱/(人·h)', step: 10, source: '南京资料', positive: true },
      { name: 'extraRolesPerShift', label: '其他可替代岗位', unit: '人/班', source: '经验取值' },
    ],
  },
  {
    title: '运行成本与折现',
    fields: [
      { name: 'maintRate', label: '年运行维护费率', unit: '%', percent: true, step: 0.5, source: '南京资料' },
      { name: 'electricityPerYear', label: '年电费', unit: '元/年', step: 5000, source: '参照南京折算' },
      { name: 'softwarePerYear', label: '年软件服务费', unit: '元/年', step: 1000, source: '参照南京折算' },
      { name: 'discountRate', label: '折现率', unit: '%', percent: true, step: 0.5, source: '经验取值' },
    ],
  },
]

const toPercent = (v: number | undefined) => (v === undefined || v === null ? undefined : Math.round(v * 1000) / 10)
/** 参数比较：未填（undefined）与「自动」（null）视为相同，避免恢复自动后误报「参数已修改」 */
const paramsKey = (p: QuoteParams) => {
  // 调整价按编码排序，空对象与未填写等同
  const prices = Object.entries(p.unitPrices ?? {}).sort(([a], [b]) => a.localeCompare(b))
  // 选型按完整 ID 比较：未填写与显式原配等同
  const equipment = equipmentIds(resolveEquipment(p.equipment))
  return JSON.stringify([...(Object.keys(DEFAULT_QUOTE_PARAMS) as (keyof QuoteParams)[]).map((k) => p[k] ?? null), prices, equipment])
}
const time = (iso: string) => new Date(iso).toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })

type QuoteView = 'overview' | 'composition' | 'items' | 'economics' | 'rates'

export function QuoteTab({ ctx, active = true }: { ctx: DetailCtx; active?: boolean }) {
  const { project, setProject, selectedId } = ctx
  const { message } = AntApp.useApp()
  const [form, setForm] = useState<QuoteParams>(() => ({ ...DEFAULT_QUOTE_PARAMS, ...project.quoteParams }))
  const [saving, setSaving] = useState(false)
  const savedEquipKey = JSON.stringify(equipmentIds(resolveEquipment(project.quoteParams.equipment)))
  const prevEquipKey = useRef(savedEquipKey)
  useEffect(() => {
    prevEquipKey.current = savedEquipKey
    setForm({ ...DEFAULT_QUOTE_PARAMS, ...project.quoteParams })
  }, [project.id]) // eslint-disable-line react-hooks/exhaustive-deps
  // 在设计方案中更换型号后（已直接保存）：草稿只同步选型并清掉变化项的调价，其他未保存的修改保留
  useEffect(() => {
    if (prevEquipKey.current === savedEquipKey) return
    const prev = resolveEquipment(JSON.parse(prevEquipKey.current) as QuoteParams['equipment'])
    const next = resolveEquipment(project.quoteParams.equipment)
    prevEquipKey.current = savedEquipKey
    const changed = (Object.keys(SWAP_CODE) as SwapKind[]).filter((k) => optionOf(prev, k).id !== optionOf(next, k).id)
    setForm((f) => {
      const unitPrices = { ...f.unitPrices }
      for (const k of changed) delete unitPrices[SWAP_CODE[k]]
      return { ...f, equipment: project.quoteParams.equipment, unitPrices }
    })
  }, [savedEquipKey]) // eslint-disable-line react-hooks/exhaustive-deps

  const lastCalc = project.calcs[project.calcs.length - 1]
  const { staffing, result: r } = useMemo(() => evaluateDemoQuote(form, lastCalc), [form, lastCalc])
  // 当前参数（含未保存的修改）同步给融资与贷款页签，两边的总投资与收益保持一致
  useEffect(() => ctx.setQuoteDraft?.(form), [form]) // eslint-disable-line react-hooks/exhaustive-deps
  const fin = useMemo(() => evaluateDemoFinancing(r, ctx.financeProfile ?? DEFAULT_PROFILE), [r, ctx.financeProfile])
  const lastQuote = project.quotes[project.quotes.length - 1]
  const dirty = paramsKey(form) !== paramsKey({ ...DEFAULT_QUOTE_PARAMS, ...project.quoteParams })
  const focus = selectedId ? keyDeviceById(selectedId) : undefined
  const focusInQuote = focus && DEMO_QUOTE_ITEMS.some((i) => i.partIds.includes(focus.id))
  const years = QUOTE_RATES.analysisYears

  const set = (k: NumKey, v: number | null | undefined) => setForm((f) => ({ ...f, [k]: v ?? undefined }))
  /** 覆盖值：null 表示「自动」 */
  const setOverride = (k: 'shiftsOverride' | 'replacedOverride', v: number | null) => setForm((f) => ({ ...f, [k]: v }))
  /** 单价：清空、非法或等于参考价时恢复参考价 */
  const setPrice = (code: string, v: number | null) =>
    setForm((f) => {
      // 参考价按所选型号（可更换项）
      const ref = pricedItems({ ...f, unitPrices: {} }).find((i) => i.code === code)?.refPrice
      const rest = { ...f.unitPrices }
      delete rest[code]
      const keep = typeof v === 'number' && Number.isFinite(v) && v >= 0 && v !== ref
      return { ...f, unitPrices: keep ? { ...rest, [code]: v } : rest }
    })
  const resetPrices = () => setForm((f) => ({ ...f, unitPrices: {} }))
  const items = useMemo(() => pricedItems(form), [form])
  const save = async () => {
    setSaving(true)
    try {
      setProject(await api.saveQuote(project.id, form))
      message.success('已保存报价测算')
    } finally {
      setSaving(false)
    }
  }

  const [localView, setLocalView] = useState<QuoteView>('overview')
  const view = (ctx.quoteView as QuoteView | undefined) ?? localView
  const setView = (v: QuoteView) => (ctx.setQuoteView ?? setLocalView)(v)
  const [paramsOpen, setParamsOpen] = useState(false)

  const views: NavItem[] = [
    { key: 'overview', label: '总览', icon: <DashboardOutlined /> },
    { key: 'composition', label: '投资构成', icon: <PieChartOutlined />, hint: r.totalInvestment === null ? undefined : `${wan(r.totalInvestment)} 万` },
    { key: 'items', label: '设备清单', icon: <UnorderedListOutlined />, hint: `${DEMO_QUOTE_ITEMS.length} 项` },
    { key: 'economics', label: '经济分析', icon: <LineChartOutlined />, hint: r.irr === null ? undefined : `IRR ${pct(r.irr)}` },
    { key: 'rates', label: '测算口径', icon: <ProfileOutlined /> },
  ]

  return (
    <div className="page" style={{ paddingTop: 20, maxWidth: 1560 }}>
      {focus && focusInQuote && (
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 16 }}
          title={<span>正在查看「<b>{focus.name}</b>」的报价项，设备清单中相关行已高亮。</span>}
          action={view !== 'items' && <Button size="small" type="primary" ghost onClick={() => setView('items')}>查看设备清单</Button>}
        />
      )}
      <QuoteStats r={r} prev={lastQuote?.summary} years={years} dirty={dirty} savedText={lastQuote ? `上次保存 ${time(lastQuote.at)}` : '尚未保存报价测算'} onOpenParams={() => setParamsOpen(true)} onSave={save} saving={saving} />
      <FinanceEntry fin={fin} onOpen={() => ctx.goTab('finance')} />
      <SubNav items={views} active={view} onChange={(k) => setView(k as QuoteView)} ariaLabel="投资与报价分屏" />

      <View on={view === 'overview'}>
        <div className="m-stack" style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.45fr) minmax(0, 1fr)', gap: 16, marginBottom: 16 }}>
          <CashflowLine r={r} years={years} />
          <CompositionDonut r={r} />
        </div>
        <div className="m-stack" style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.3fr) minmax(0, 1fr) minmax(0, 1fr)', gap: 16 }}>
          <Insights r={r} staffing={staffing} years={years} discountRate={form.discountRate} />
          <IncomeCard r={r} staffing={staffing} laborCost={form.laborCostPerYear} />
          <CategoryBars r={r} />
        </div>
        <Tornado r={r} />
      </View>
      <View on={view === 'composition'}>
        <CompositionCard r={r} />
        <AssetsCard r={r} rates={QUOTE_RATES} />
      </View>
      <View on={view === 'items'}>
        <ItemsCard items={items} r={r} selectedId={selectedId} goTab={ctx.goTab} onPrice={setPrice} onResetAll={resetPrices} />
      </View>
      <View on={view === 'economics'}>
        <EconomicsCard r={r} discountRate={form.discountRate} years={years} />
        <SensitivityCard r={r} />
      </View>
      <View on={view === 'rates'}>
        <RatesPanel rates={QUOTE_RATES} defaultOpen />
      </View>

      {/* 经济参数：右侧抽屉，不遮挡左侧结果，改动实时联动 */}
      <Drawer
        title={<span><ControlOutlined style={{ color: COLORS.primary, marginRight: 8 }} />经济参数</span>}
        open={paramsOpen && active}
        onClose={() => setParamsOpen(false)}
        mask={false}
        forceRender
        size={400}
        styles={{ body: { padding: 16 } }}
        footer={
          <div>
            <Button type="primary" block size="large" icon={<SaveOutlined />} loading={saving} onClick={save}>
              保存测算
            </Button>
            <div style={{ fontSize: 13, color: COLORS.sub, marginTop: 8, textAlign: 'center' }}>
              {dirty ? <span style={{ color: COLORS.accent }}>参数已修改，保存后记入版本记录</span> : lastQuote ? `上次保存 ${time(lastQuote.at)}` : '尚未保存报价测算'}
            </div>
          </div>
        }
      >
        <div style={{ fontSize: 13, color: COLORS.sub, marginBottom: 8 }}>修改后左侧结果实时更新；保存后记入版本记录。</div>
        <StaffingBlock
          staffing={staffing}
          form={form}
          calcAt={lastCalc?.result.complete ? lastCalc.at : undefined}
          onShifts={(v) => setOverride('shiftsOverride', v)}
          onReplaced={(v) => setOverride('replacedOverride', v)}
          goTakt={() => ctx.goTab('takt')}
        />
        {FIELDS.map((g) => (
          <div key={g.title} style={{ marginTop: 14 }}>
            <div style={{ fontWeight: 600, marginBottom: 4 }}>{g.title}</div>
            {g.fields.map((f) => (
              <ParamRow key={f.name} label={f.label} tag={<Tag color={f.source === '经验取值' ? 'gold' : 'blue'}>{f.source}</Tag>}>
                <InputNumber
                  aria-label={f.label}
                  style={{ width: '100%' }}
                  min={0}
                  step={f.step ?? 1}
                  value={f.percent ? toPercent(form[f.name]) : form[f.name]}
                  onChange={(v) => set(f.name, v === null ? undefined : f.percent ? (v as number) / 100 : (v as number))}
                  suffix={<span style={{ color: COLORS.sub, fontSize: 12 }}>{f.unit}</span>}
                  status={form[f.name] === undefined || (f.positive && !((form[f.name] ?? 0) > 0)) ? 'warning' : undefined}
                  placeholder="待填写"
                />
              </ParamRow>
            ))}
          </div>
        ))}
      </Drawer>
    </div>
  )
}

/** 分屏内容：非当前分屏只隐藏不卸载（保持表格展开状态） */
function View({ on, children }: { on: boolean; children: ReactNode }) {
  return (
    <div hidden={!on}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>{children}</div>
    </div>
  )
}

function ParamRow({ label, tag, children }: { label: ReactNode; tag?: ReactNode; children: ReactNode }) {
  return (
    <div style={{ padding: '5px 0' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 13, color: COLORS.sub, marginBottom: 3 }}>
        <span>{label}</span>
        {tag}
      </div>
      {children}
    </div>
  )
}

function StaffingBlock(props: {
  staffing: Staffing
  form: QuoteParams
  calcAt?: string
  onShifts(v: number | null): void
  onReplaced(v: number | null): void
  goTakt(): void
}) {
  const { staffing: s, form, calcAt, onShifts, onReplaced, goTakt } = props
  const restore = (fn: (v: null) => void) => (
    <span style={{ fontSize: 12 }}>
      <Tag color="green" style={{ marginRight: 4 }}>已手动设定</Tag>
      <a onClick={() => fn(null)}>恢复自动</a>
    </span>
  )
  const shiftTag = s.shiftsSource === 'manual' ? restore(onShifts) : <Tag color="blue">{s.shiftsSource === 'calc' ? '取自节拍与产出' : '南京资料'}</Tag>
  return (
    <div>
      <div style={{ fontWeight: 600, marginBottom: 4 }}>替代人工</div>
      <ParamRow label="班制" tag={shiftTag}>
        <InputNumber aria-label="班制" style={{ width: 170 }} min={1} value={form.shiftsOverride ?? undefined} placeholder={`自动 ${s.shifts}`} onChange={(v) => onShifts(v)} suffix={<span style={{ color: COLORS.sub, fontSize: 12 }}>班/日</span>} />
      </ParamRow>
      <ParamRow label="替代人数" tag={s.manual ? restore(onReplaced) : s.auto !== null ? <Tag color="blue">按产出推算</Tag> : <Tag color="orange">待填写</Tag>}>
        <InputNumber
          aria-label="替代人数"
          style={{ width: 170 }}
          min={0}
          value={form.replacedOverride ?? undefined}
          placeholder={s.auto !== null ? `自动 ${s.auto}` : '待填写'}
          onChange={(v) => onReplaced(v)}
          suffix={<span style={{ color: COLORS.sub, fontSize: 12 }}>人</span>}
        />
      </ParamRow>
      <div style={{ background: '#f5f7fb', borderRadius: 8, padding: '8px 10px', fontSize: 13, lineHeight: 1.7, marginTop: 4 }}>
        {s.auto !== null ? (
          <>
            码垛工 {s.palletizersPerShift} 人/班 + 其他岗位 {s.extraPerShift} 人/班，× {s.shifts} 班 = <b>{s.auto} 人</b>
            <div style={{ color: COLORS.sub, fontSize: 12 }}>
              产能 {s.casesPerHour?.toLocaleString('zh-CN')} 箱/h{calcAt ? `，取自 ${time(calcAt)} 的测算` : ''}；人工单产 {form.manualCasesPerHour ?? '—'} 箱/(人·h)
            </div>
            {s.manual && <div>当前按手动设定 <b>{s.replaced} 人</b> 计算</div>}
          </>
        ) : s.manual ? (
          <span>按手动设定 <b>{s.replaced} 人</b> 计算</span>
        ) : s.casesPerHour === null ? (
          <span>
            先在『节拍与产出』完成计算，或手动填写替代人数。<a onClick={goTakt}>去计算</a>
          </span>
        ) : s.palletizersPerShift === null ? (
          <span>人工单产需大于 0，填写后按产出（{s.casesPerHour.toLocaleString('zh-CN')} 箱/h）自动推算替代人数，或手动填写替代人数。</span>
        ) : (
          <span>填写「其他可替代岗位」后按产出自动推算替代人数，或手动填写替代人数。</span>
        )}
      </div>
    </div>
  )
}
