import { Alert, Button, Card, Drawer, Empty, InputNumber, Radio } from 'antd'
import { ArrowLeftOutlined, ArrowRightOutlined, SolutionOutlined } from '@ant-design/icons'
import { useMemo, useRef, useState, type ReactNode } from 'react'
import { deriveMetrics, type EnterpriseProfile, type FinancialData } from '../../domain/financing'
import { DEFAULT_QUOTE_PARAMS, evaluateDemoQuote } from '../../data/demoQuote'
import { COMPANY_NAME, DEFAULT_PROFILE, evaluateDemoFinancing } from '../../data/demoFinancing'
import { COLORS } from '../../theme'
import type { DetailCtx } from './ProjectDetail'
import { EconomicsSection, metricText, NeedSection, PackageSection, PlanSection, ProductsSection } from './FinanceParts'
import { FinanceStats } from './FinanceStats'
import { StepNav, type NavItem } from '../../components/tech'
import { wan } from './QuoteParts'

/** 投资与报价当前参数（含未保存的修改）→ 报价结果 → 融资匹配 */
function useFinancing(ctx: DetailCtx) {
  const { project } = ctx
  const params = useMemo(() => ctx.quoteDraft ?? { ...DEFAULT_QUOTE_PARAMS, ...project.quoteParams }, [ctx.quoteDraft, project.quoteParams])
  const lastCalc = project.calcs[project.calcs.length - 1]
  const r = useMemo(() => evaluateDemoQuote(params, lastCalc).result, [params, lastCalc])
  const [localProfile, setLocalProfile] = useState<EnterpriseProfile>(DEFAULT_PROFILE)
  const profile = ctx.financeProfile ?? localProfile
  const setProfile = ctx.setFinanceProfile ?? setLocalProfile
  const fin = useMemo(() => evaluateDemoFinancing(r, profile), [r, profile])
  return { r, fin, profile, setProfile }
}

type Step = 'need' | 'match' | 'plan' | 'econ' | 'pack'
const STEPS: Step[] = ['need', 'match', 'plan', 'econ', 'pack']

export function FinanceTab({ ctx, active = true }: { ctx: DetailCtx; active?: boolean }) {
  const { r, fin, profile, setProfile } = useFinancing(ctx)
  const [picked, setPicked] = useState<string | null>(null)
  const [step, setStep] = useState<Step>('need')
  const [profileOpen, setProfileOpen] = useState(false)
  const jumpRef = useRef<((key: string) => void) | null>(null)

  if (!fin) {
    return (
      <div className="page" style={{ paddingTop: 48 }}>
        <Card>
          <Empty description="先完成投资与报价测算：补充经济参数、算出项目总投资后，即可匹配融资与贷款方案">
            <Button type="primary" icon={<ArrowLeftOutlined />} onClick={() => ctx.goTab('quote')}>去投资与报价</Button>
          </Empty>
        </Card>
      </div>
    )
  }

  const current = fin.combos.find((c) => c.def.id === picked) ?? fin.combos[0]!
  const passProducts = fin.products.filter((p) => p.applicable && p.status === 'pass').length
  const passCombos = fin.combos.filter((c) => c.status === 'pass').length
  const nav: NavItem[] = [
    { key: 'need', label: '融资需求', hint: `${wan(fin.need.amount)} 万` },
    { key: 'match', label: '产品匹配', hint: `${passProducts} 类符合` },
    { key: 'plan', label: '方案设计', hint: `${passCombos} 个方案成立` },
    { key: 'econ', label: '经济性测算', hint: `DSCR ${current.dscr.worst === null ? '—' : current.dscr.worst.toFixed(2)}` },
    { key: 'pack', label: '审批材料', hint: '5/6 平台可生成' },
  ]
  const idx = STEPS.indexOf(step)
  const go = (k: Step) => (jumpRef.current ? jumpRef.current(k) : setStep(k))
  const pager = (
    <div className="view-nav">
      {idx > 0 ? <Button icon={<ArrowLeftOutlined />} onClick={() => go(STEPS[idx - 1]!)}>上一步：{nav[idx - 1]!.label}</Button> : <span />}
      {idx < STEPS.length - 1 && (
        <Button type="primary" icon={<ArrowRightOutlined />} iconPlacement="end" onClick={() => go(STEPS[idx + 1]!)}>下一步：{nav[idx + 1]!.label}</Button>
      )}
    </div>
  )
  return (
    <div className="page" style={{ paddingTop: 20, maxWidth: 1560 }}>
      <FinanceStats fin={fin} combo={current} r={r} onOpenProfile={() => setProfileOpen(true)} />
      <StepNav items={nav} active={step} onChange={(k) => setStep(k as Step)} ariaLabel="融资与贷款步骤" jumpRef={jumpRef} />

      <div hidden={step !== 'need'}><NeedSection fin={fin} /></div>
      <div hidden={step !== 'match'}><ProductsSection fin={fin} fd={profile.fin} /></div>
      <div hidden={step !== 'plan'}><PlanSection fin={fin} current={current} onSelect={setPicked} /></div>
      <div hidden={step !== 'econ'}><EconomicsSection c={current} r={r} /></div>
      <div hidden={step !== 'pack'}><PackageSection fin={fin} profile={profile} /></div>
      {pager}

      <Drawer
        title={<span><SolutionOutlined style={{ color: COLORS.primary, marginRight: 8 }} />企业条件 <span style={{ color: COLORS.sub, fontWeight: 400, fontSize: 13, marginLeft: 6 }}>{COMPANY_NAME}</span></span>}
        open={profileOpen && active}
        onClose={() => setProfileOpen(false)}
        mask={false}
        forceRender
        size={420}
        styles={{ body: { padding: 16 } }}
      >
        <ProfileForm profile={profile} onChange={setProfile} financingAmount={fin.need.amount} />
      </Drawer>
    </div>
  )
}

/* ---------- 企业条件 ---------- */

type SourceField = 'selfFundsWan' | 'residualWan' | 'subsidyWan'
const SOURCE_FIELDS: { name: SourceField; label: string }[] = [
  { name: 'selfFundsWan', label: '企业自筹资金' },
  { name: 'residualWan', label: '旧设备残值回收' },
  { name: 'subsidyWan', label: '已明确的政策补贴' },
]
const FIN_FIELDS: { name: keyof FinancialData; label: string; signed?: boolean }[] = [
  { name: 'totalAssets', label: '总资产' },
  { name: 'currentAssets', label: '流动资产' },
  { name: 'cash', label: '货币资金' },
  { name: 'totalLiabilities', label: '总负债' },
  { name: 'currentLiabilities', label: '流动负债' },
  { name: 'shortTermLoans', label: '短期借款' },
  { name: 'longTermLoans', label: '长期借款' },
  { name: 'revenue', label: '主营业务收入' },
  { name: 'netProfit', label: '净利润', signed: true },
  { name: 'operatingCashFlow', label: '经营性现金流量净额', signed: true },
  { name: 'operatingCashFlowPrev', label: '上年经营性现金流量净额', signed: true },
]
/** 单选组里「未提供 / 未确认」的取值 */
const NONE = ''

function ProfileForm({ profile, onChange, financingAmount }: { profile: EnterpriseProfile; onChange(p: EnterpriseProfile): void; financingAmount: number }) {
  const set = (patch: Partial<EnterpriseProfile>) => onChange({ ...profile, ...patch })
  const setFin = (patch: Partial<FinancialData>) => onChange({ ...profile, fin: { ...profile.fin, ...patch } })
  const m = deriveMetrics(profile, financingAmount)
  const group = (title: string, children: ReactNode) => (
    <div style={{ marginTop: 14 }}>
      <div style={{ fontWeight: 600, marginBottom: 6 }}>{title}</div>
      {children}
    </div>
  )
  const field = (label: string, input: ReactNode) => (
    <div key={label} style={{ minWidth: 0 }}>
      <div style={{ fontSize: 12, color: COLORS.sub, marginBottom: 2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{label}</div>
      {input}
    </div>
  )
  const unit = <span style={{ color: COLORS.sub, fontSize: 12 }}>万元</span>
  return (
    <div>
      <div style={{ fontSize: 13, color: COLORS.sub }}>修改后即时重新测算与匹配；未提供的数据按「待补资料」处理，不默认通过。</div>
      {group(
        '资金来源（万元）',
        <div style={{ display: 'grid', gap: 8 }}>
          {SOURCE_FIELDS.map((f) =>
            field(
              f.label,
              <InputNumber aria-label={f.label} style={{ width: '100%' }} min={0} step={5} value={profile[f.name]} onChange={(v) => set({ [f.name]: Number(v ?? 0) } as Partial<EnterpriseProfile>)} suffix={unit} />,
            ),
          )}
        </div>,
      )}
      {group(
        '政策与担保',
        <div style={{ display: 'grid', gap: 10 }}>
          {field(
            '纳入设备更新 / 技改支持范围',
            <Radio.Group
              aria-label="纳入设备更新 / 技改支持范围"
              size="small"
              optionType="button"
              value={profile.policyListed === null ? NONE : profile.policyListed ? 'yes' : 'no'}
              onChange={(e) => set({ policyListed: e.target.value === NONE ? null : e.target.value === 'yes' })}
              options={[{ label: '是', value: 'yes' }, { label: '否', value: 'no' }, { label: '未确认', value: NONE }]}
            />,
          )}
          {field(
            '可提供担保',
            <Radio.Group
              aria-label="可提供担保"
              size="small"
              optionType="button"
              value={profile.collateral ?? NONE}
              onChange={(e) => set({ collateral: e.target.value === NONE ? null : e.target.value })}
              options={[...['厂房抵押', '设备抵押', '仅保证', '无'].map((o) => ({ label: o, value: o })), { label: '未提供', value: NONE }]}
              style={{ display: 'flex', flexWrap: 'wrap', rowGap: 6 }}
            />,
          )}
        </div>,
      )}
      {group(
        '核心财务数据（万元）',
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          {FIN_FIELDS.map((f) =>
            field(
              f.label,
              <InputNumber
                aria-label={f.label}
                style={{ width: '100%' }}
                min={f.signed ? undefined : 0}
                step={100}
                value={profile.fin[f.name] ?? undefined}
                placeholder="未提供"
                onChange={(v) => setFin({ [f.name]: v === null || v === undefined ? null : Number(v) } as Partial<FinancialData>)}
              />,
            ),
          )}
        </div>,
      )}
      <div style={{ marginTop: 12, padding: '8px 10px', borderRadius: 8, background: '#f7f9fc', fontSize: 13, lineHeight: 1.8 }}>
        系统计算：所有者权益 {metricText('equity', m.equity)} · 资产负债率 {metricText('debtRatio', m.debtRatio)} · 流动比率 {metricText('currentRatio', m.currentRatio)}
      </div>
      <div style={{ borderTop: `1px solid ${COLORS.border}`, marginTop: 12, paddingTop: 12, textAlign: 'right', fontSize: 13 }}>
        <a onClick={() => onChange(DEFAULT_PROFILE)}>恢复默认数据</a>
      </div>
    </div>
  )
}
