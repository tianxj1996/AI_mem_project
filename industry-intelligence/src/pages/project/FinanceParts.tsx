import { Alert, Button, Card, Collapse, Descriptions, Popover, Steps, Table, Tag, Tooltip } from 'antd'
import {
  ArrowRightOutlined, BankOutlined, CheckCircleFilled, CloseCircleFilled, ExclamationCircleFilled, FileDoneOutlined, FileTextOutlined, GiftOutlined,
  InfoCircleOutlined, SwapOutlined, ToolOutlined,
} from '@ant-design/icons'
import type { KeyboardEvent, ReactNode } from 'react'
import {
  DSCR_FLOOR, MAX_FINANCING_RATIO, type ComboResult, type EnterpriseProfile, type FinancialData, type FinancingResult, type Metrics, type ProductMatch,
  type ScheduleRow, type Tranche, type Tri, type YearRow,
} from '../../domain/financing'
import type { QuoteResult } from '../../domain/quote'
import { COMPANY_NAME } from '../../data/demoFinancing'
import { hudTitle } from '../../components/tech'
import { Completion, DrawTimeline, DscrBars, RedLineMeters, RepaymentBars, Waterfall } from './FinanceVisuals'
import { SegmentBar } from '../../components/StatCard'
import { COLORS } from '../../theme'
import { wan, yuan } from './QuoteParts'

/* ---------- 格式 ---------- */

/** 利率：3.0% / 3.1% / 3.45%（一到两位小数） */
export const rateText = (v: number) => {
  const s = (v * 100).toFixed(2)
  return `${s.endsWith('0') ? s.slice(0, -1) : s}%`
}
const pctText = (v: number) => `${parseFloat((v * 100).toFixed(1))}%`
const num = (v: ReactNode) => <span style={{ fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>{v}</span>

const PRODUCT_STATUS: Record<Tri, { text: string; color: string }> = {
  pass: { text: '符合', color: 'green' },
  unknown: { text: '待补资料', color: 'orange' },
  fail: { text: '不符合', color: 'red' },
}
const COMBO_STATUS: Record<Tri, { text: string; color: string }> = {
  pass: { text: '成立', color: 'green' },
  unknown: { text: '待确认', color: 'orange' },
  fail: { text: '不成立', color: 'red' },
}
const TRI_ICON: Record<Tri, ReactNode> = {
  pass: <CheckCircleFilled style={{ color: '#16a34a' }} />,
  fail: <CloseCircleFilled style={{ color: '#dc2626' }} />,
  unknown: <ExclamationCircleFilled style={{ color: '#f59e0b' }} />,
}
const TRI_TEXT: Record<Tri, string> = { pass: '满足', fail: '不满足', unknown: '待补充' }

/** 指标当前值文案 */
export function metricText(metric: keyof Metrics, v: unknown): string {
  if (v === null || v === undefined) return '未提供'
  switch (metric) {
    case 'debtRatio':
    case 'interestBearingRatio':
      return pctText(Number(v))
    case 'currentRatio':
      return Number(v).toFixed(2)
    case 'ocfPositiveYears':
      return `近两年 ${v} 年为正`
    case 'netProfit':
    case 'equity':
    case 'interestBearingAfter':
      return `${Number(v).toLocaleString('zh-CN', { maximumFractionDigits: 2 })} 万元`
    default:
      return String(v)
  }
}

const freqText = (t: Tranche) => (t.product.loan!.frequency === 'quarterly' ? '按季' : '按月')
/** 分项的还款方式 */
export function methodText(t: Tranche): string {
  const f = freqText(t)
  const m = t.product.loan!.method
  const body = m === 'equal-principal' ? `等额本金、${f}还款` : m === 'equal-installment' ? `${f}等额${t.product.use === 'equipment' ? '租金' : '本息'}` : `${f}付息、到期还本`
  return t.graceMonths ? `宽限期 ${t.graceMonths} 个月${f}付息，之后${body}` : body
}
const coversText: Record<Tranche['covers'], string> = {
  capex: '设备购置、安装与改造等资本性支出',
  equipment: '设备购置费（首付 20% 自筹）',
  'capex-rest': '设备以外的资本性支出',
  'working-capital': '铺底流动资金',
}
const yearsText = (months: number) => `${parseFloat((months / 12).toFixed(1))} 年`

export function Section({ no, title, code, extra, children }: { no: string; title: string; code: string; extra?: ReactNode; children: ReactNode }) {
  return (
    <section aria-label={`${no} ${title}`}>
      <Card className="hud" title={hudTitle(`${no} ${title}`, code)} extra={extra}>
        {children}
      </Card>
    </section>
  )
}

const caption = (t: ReactNode) => <span style={{ color: COLORS.sub, fontSize: 13 }}>{t}</span>
const subTitle = (t: ReactNode, top = 0) => <div style={{ fontWeight: 600, margin: `${top}px 0 8px` }}>{t}</div>

/* ---------- ① 融资需求测算 ---------- */

export function NeedSection({ fin }: { fin: FinancingResult }) {
  const { need, project } = fin
  const inv = project.inv
  const uses: { label: string; v: number; to: string }[] = [
    { label: '设备购置费', v: inv.equipment, to: '固定资产贷款 / 设备融资租赁' },
    { label: '土建及辅助物料', v: inv.civil, to: '固定资产贷款' },
    { label: '安装调试服务', v: inv.service, to: '固定资产贷款' },
    { label: '工程建设其他费用', v: inv.other, to: '固定资产贷款 / 技改专项' },
    { label: '预备费', v: inv.prep, to: '按比例计入融资规模' },
    { label: '建设期利息', v: inv.constructionInterest, to: '资本化，计入固定资产贷款' },
    { label: '铺底流动资金', v: inv.workingCapital, to: '流动资金贷款' },
  ]
  return (
    <Section no="①" title="融资需求测算" code="STEP 01 · DEMAND" extra={caption('资金缺口（拟融资金额上限）＝ 项目总投资 − 企业自筹 − 旧设备残值回收 − 已明确的政策补贴')}>
      <Waterfall fin={fin} />
      <div style={{ marginTop: 12, padding: '10px 14px', borderRadius: 8, background: '#eef3ff', fontSize: 14, lineHeight: 1.8 }}>
        融资上限 = 项目总投资 × {MAX_FINANCING_RATIO * 100}%（资本金比例要求）= {wan(need.cap)} 万元 → <b>拟融资金额 {wan(need.amount)} 万元</b>
        （占总投资 {pctText(need.total ? need.amount / need.total : 0)}）：资本性支出 {wan(need.capexPart)} 万元 + 铺底流动资金 {wan(need.workingCapitalPart)} 万元
      </div>
      {need.shortfall > 0.5 && <Alert type="warning" showIcon style={{ marginTop: 12 }} title={`资金缺口超出融资上限 ${wan(need.shortfall)} 万元，需追加企业自筹`} />}
      <div className="m-stack" style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.15fr) minmax(0, 1fr)', gap: 24, marginTop: 16 }}>
        <div>
          {subTitle('投资构成与对应融资方向')}
          <Table
            size="small"
            pagination={false}
            rowKey="label"
            dataSource={[...uses, { label: '项目总投资', v: inv.total, to: '' }]}
            columns={[
              { title: '投资构成', dataIndex: 'label', render: (v: string) => (v === '项目总投资' ? <b>{v}</b> : v) },
              { title: '金额（万元）', dataIndex: 'v', align: 'right', render: (v: number) => num(wan(v)) },
              { title: '对应融资方向', dataIndex: 'to' },
            ]}
          />
        </div>
        <div>
          {subTitle('分阶段资金需求与提款节奏')}
          <DrawTimeline fin={fin} />
          <div style={{ fontSize: 12, color: COLORS.sub, marginTop: 8, lineHeight: 1.7 }}>
            建设期 {project.buildMonths} 个月（取自投资估算口径），宽限期覆盖建设期，投产后进入还本期；提款按设备预付 / 到货 / 验收节点 30% / 40% / 30%。
          </div>
        </div>
      </div>
    </Section>
  )
}

/* ---------- ② 金融产品匹配 ---------- */

function productNote(m: ProductMatch): { color: string; text: string } {
  if (!m.applicable) return { color: COLORS.sub, text: m.reason ?? '用途不匹配' }
  const failed = m.rules.find((r) => r.status === 'fail')
  if (failed) return { color: '#dc2626', text: `${failed.rule.label}不满足：要求${failed.rule.text}，当前 ${metricText(failed.rule.metric, failed.actual)}` }
  const unknown = m.rules.find((r) => r.status === 'unknown')
  if (unknown) return { color: '#c2410c', text: `${unknown.rule.label}${unknown.note === '未提供' ? '未提供，补充后重新匹配' : `：${unknown.note}`}` }
  if (m.product.use === 'overlay') return { color: '#16a34a', text: `已纳入支持范围，固贷利率可降 ${parseFloat(((m.product.rateCut ?? 0) * 100).toFixed(2))} 个百分点` }
  return { color: '#16a34a', text: '主体准入红线与产品条件均满足' }
}

const PRODUCT_ICON: Record<string, ReactNode> = {
  'fixed-asset-loan': <BankOutlined />,
  'equipment-lease': <ToolOutlined />,
  'working-capital-loan': <SwapOutlined />,
  'receivables-financing': <FileDoneOutlined />,
  'policy-subsidy': <GiftOutlined />,
}

function ProductCard({ m }: { m: ProductMatch }) {
  const p = m.product
  const note = productNote(m)
  const row = (k: string, v: string) => (
    <div style={{ display: 'flex', gap: 8, fontSize: 13, lineHeight: 1.7 }}>
      <span style={{ color: COLORS.sub, flex: 'none', width: 64 }}>{k}</span>
      <span>{v}</span>
    </div>
  )
  return (
    <div style={{ border: `1px solid ${COLORS.border}`, borderRadius: 12, padding: 16, display: 'flex', flexDirection: 'column', gap: 8, opacity: m.applicable ? 1 : 0.72, background: '#fff' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
          <span style={{ width: 36, height: 36, borderRadius: 8, display: 'grid', placeItems: 'center', fontSize: 18, color: m.applicable ? '#3370ff' : '#8f959e', background: m.applicable ? '#e1eaff' : '#eff0f1' }}>
            {PRODUCT_ICON[p.id] ?? <BankOutlined />}
          </span>
          <Tag style={{ marginInlineEnd: 0 }}>{p.kind}</Tag>
        </span>
        {m.applicable ? <Tag color={PRODUCT_STATUS[m.status].color} style={{ marginInlineEnd: 0 }}>{PRODUCT_STATUS[m.status].text}</Tag> : <Tag style={{ marginInlineEnd: 0 }}>不适用</Tag>}
      </div>
      <div style={{ fontSize: 16, fontWeight: 600 }}>{p.name}</div>
      <div>
        {row('适用场景', p.scene)}
        {row('期限参考', p.termRef)}
        {row('担保方式', p.guarantee)}
        {row('核心 Input', p.inputs)}
      </div>
      <div style={{ fontSize: 13, color: note.color, borderTop: `1px dashed ${COLORS.border}`, paddingTop: 8, marginTop: 'auto', display: 'flex', justifyContent: 'space-between', gap: 8 }}>
        <span>{note.text}</span>
        <Popover
          title={p.name}
          content={<Descriptions size="small" column={1} style={{ width: 420 }} items={p.terms.map((t) => ({ key: t.label, label: t.label, children: t.value }))} />}
        >
          <a style={{ flex: 'none' }}>条款</a>
        </Popover>
      </div>
    </div>
  )
}

export function ProductsSection({ fin, fd }: { fin: FinancingResult; fd: FinancialData }) {
  return (
    <Section no="②" title="金融产品匹配" code="STEP 02 · MATCHING" extra={caption('主体准入红线对所有贷款产品统一判断；未提供的数据按「待补资料」处理，不默认通过')}>
      {subTitle('主体准入参考红线')}
      <RedLineMeters fin={fin} fd={fd} />
      {subTitle('制造业贷款产品组合', 16)}
      <div className="m-stack" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 14 }}>
        {fin.products.map((p) => <ProductCard key={p.product.id} m={p} />)}
      </div>
    </Section>
  )
}

/* ---------- ③ 融资方案基础参数 ---------- */

export function ComboTags({ c }: { c: ComboResult }) {
  return (
    <span style={{ display: 'inline-flex', gap: 4, flex: 'none' }}>
      {c.recommended && <Tag color="#16a34a" style={{ marginInlineEnd: 0 }}>推荐</Tag>}
      <Tag color={COMBO_STATUS[c.status].color} style={{ marginInlineEnd: 0 }}>{COMBO_STATUS[c.status].text}</Tag>
    </span>
  )
}

function ComboCard({ c, selected, onSelect }: { c: ComboResult; selected: boolean; onSelect(): void }) {
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      onSelect()
    }
  }
  const metric = (label: string, value: ReactNode) => (
    <div>
      <div style={{ fontSize: 12, color: COLORS.sub }}>{label}</div>
      <div style={{ fontSize: 16, fontWeight: 600 }}>{num(value)}</div>
    </div>
  )
  return (
    <div
      role="radio"
      aria-checked={selected}
      aria-label={c.def.name}
      tabIndex={0}
      onClick={onSelect}
      onKeyDown={onKey}
      style={{
        cursor: 'pointer', borderRadius: 12, padding: 16, background: '#fff', display: 'flex', flexDirection: 'column', gap: 10,
        border: selected ? `2px solid ${COLORS.primary}` : `1px solid ${COLORS.border}`, margin: selected ? 0 : 1,
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
        <div style={{ fontSize: 16, fontWeight: 600 }}>{c.def.name}</div>
        <ComboTags c={c} />
      </div>
      <div style={{ fontSize: 13, color: COLORS.sub, lineHeight: 1.7 }}>{c.def.desc}</div>
      <div className="m-2col" style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8 }}>
        {metric('拟融资', `${wan(c.tranches.reduce((s, t) => s + t.amount, 0))} 万`)}
        {metric('综合年化成本', rateText(c.summary.effectiveAnnualCost))}
        {metric('DSCR', c.dscr.worst === null ? '—' : c.dscr.worst.toFixed(2))}
        {metric('利息 + 费用', `${wan(c.summary.totalInterest + c.summary.totalFees)} 万`)}
      </div>
      {c.reasons.length > 0 && (
        <div style={{ fontSize: 13, color: c.status === 'fail' ? '#dc2626' : '#c2410c', borderTop: `1px dashed ${COLORS.border}`, paddingTop: 8 }}>
          {c.reasons.map((r) => <div key={r}>{r}</div>)}
        </div>
      )}
    </div>
  )
}

const FUND_COLORS: Record<string, string> = { 'fixed-asset-loan': '#3370ff', 'working-capital-loan': '#14c0ff', 'equipment-lease': '#a17cf5' }

/** 资金来源结构：企业自筹、旧设备残值、政策补贴与当前组合的各笔融资，按金额占比排成一条 */
function FundingStructure({ fin, combo }: { fin: FinancingResult; combo: ComboResult }) {
  const { sources } = fin.need
  const parts = [
    { label: '企业自筹', value: sources.selfFunds, color: '#8f959e' },
    { label: '旧设备残值', value: sources.residual, color: '#c3c7cd' },
    { label: '政策补贴', value: sources.subsidy, color: '#2ea121' },
    ...combo.tranches.map((t) => ({ label: t.product.name.replace(/（.*?）/g, '').split(' / ')[0]!, value: t.amount, color: FUND_COLORS[t.product.id] ?? '#3370ff' })),
  ].filter((p) => p.value > 0)
  const total = parts.reduce((a, p) => a + p.value, 0) || 1
  return (
    <div style={{ marginBottom: 16 }}>
      <div style={{ fontWeight: 600, marginBottom: 8 }}>资金来源结构 <span style={{ color: COLORS.sub, fontWeight: 400, fontSize: 12 }}>合计 {wan(total)} 万元</span></div>
      <SegmentBar parts={parts} />
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 20px', marginTop: 8, fontSize: 13, color: COLORS.sub, fontVariantNumeric: 'tabular-nums' }}>
        {parts.map((p) => (
          <span key={p.label}>
            <i style={{ display: 'inline-block', width: 8, height: 8, borderRadius: 2, marginRight: 6, background: p.color }} />
            {p.label} <b style={{ color: COLORS.text, fontWeight: 500 }}>{wan(p.value)} 万</b> · {((p.value / total) * 100).toFixed(1)}%
          </span>
        ))}
      </div>
    </div>
  )
}

export function PlanSection({ fin, current, onSelect }: { fin: FinancingResult; current: ComboResult; onSelect(id: string): void }) {
  const { need } = fin
  const ts = current.tranches
  const join = (f: (t: Tranche) => string) => ts.map((t) => `${t.product.kind}：${f(t)}`).join('；')
  const params: { k: string; rule: string; v: ReactNode }[] = [
    { k: '融资金额', rule: `＝ 资金缺口，且不超过项目总投资的 ${MAX_FINANCING_RATIO * 100}%（资本金比例要求）`, v: `${wan(need.amount)} 万元（占总投资 ${pctText(need.total ? need.amount / need.total : 0)}）` },
    { k: '融资期限', rule: '不超过静态投资回收期；建设期设宽限期', v: join((t) => `${yearsText(t.product.loan!.months)}${t.graceMonths ? `（含建设期宽限 ${t.graceMonths} 个月）` : ''}`) },
    { k: '资金用途', rule: '严格对应投资构成，专款专用、受托支付', v: join((t) => `${coversText[t.covers]} ${wan(t.amount)} 万元`) },
    { k: '还款方式', rule: '宽限期付息；还本期等额本金 / 等额本息', v: join(methodText) },
    {
      k: '融资成本',
      rule: '参考 LPR 定价；叠加政策贴息后综合测算',
      v: `${join((t) => (t.subsidized ? `${rateText(t.rate)}（基准 ${rateText(t.product.loan!.annualRate)}，贴息后）` : rateText(t.rate)))}；综合年化 ${rateText(current.summary.effectiveAnnualCost)}`,
    },
    {
      k: '提款计划',
      rule: '按设备预付 / 到货 / 验收节点分批提款',
      v: join((t) =>
        t.draws.length > 1
          ? `${t.draws.map((d) => pctText(d.ratio)).join(' / ')}（第 ${t.draws.map((d) => d.month).join(' / ')} 月）`
          : `${t.draws[0]?.label ?? '一次提款'}（第 ${t.startMonth + 1} 月）`,
      ),
    },
  ]
  const passCount = fin.combos.filter((c) => c.status === 'pass').length
  return (
    <Section no="③" title="融资方案基础参数" code="STEP 03 · PLAN" extra={caption('排序：先看方案是否成立（准入 + DSCR ≥ 1.2），再按综合年化成本从低到高')}>
      {passCount === 0 && (
        <Alert
          type="error"
          showIcon
          style={{ marginBottom: 14 }}
          title="暂无成立的融资方案"
          description="可尝试：增加企业自筹或确认政策补贴以降低融资规模、补充设备或厂房抵押、改善资产负债率与流动比率；DSCR 不足时可延长期限或调整还款方式后重新测算。"
        />
      )}
      <div role="radiogroup" aria-label="融资组合方案" className="m-stack" style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 14 }}>
        {fin.combos.map((c) => <ComboCard key={c.def.id} c={c} selected={c.def.id === current.def.id} onSelect={() => onSelect(c.def.id)} />)}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, margin: '20px 0 12px' }}>
        <h3 style={{ margin: 0, fontSize: 18 }}>{current.def.name}</h3>
        <ComboTags c={current} />
      </div>
      <FundingStructure fin={fin} combo={current} />
      <Table
        size="small"
        pagination={false}
        rowKey="k"
        dataSource={params}
        columns={[
          { title: '参数项', dataIndex: 'k', width: 96, render: (v: string) => <b>{v}</b> },
          { title: '设计原则（方案文档）', dataIndex: 'rule', width: 300, render: (v: string) => <span style={{ color: COLORS.sub }}>{v}</span> },
          { title: '本方案取值', dataIndex: 'v' },
        ]}
      />
      {subTitle('分项构成', 16)}
      <Table<Tranche>
        size="small"
        pagination={false}
        rowKey={(t) => t.product.id}
        dataSource={ts}
        columns={[
          { title: '贷款', render: (_, t) => <span style={{ fontWeight: 600 }}>{t.product.name}</span> },
          { title: '覆盖用途', render: (_, t) => coversText[t.covers] },
          { title: '金额', align: 'right', render: (_, t) => num(`${wan(t.amount)} 万`) },
          { title: '年利率', align: 'right', render: (_, t) => num(<>{rateText(t.rate)}{t.subsidized && <Tag color="green" style={{ marginLeft: 6, marginInlineEnd: 0 }}>贴息</Tag>}</>) },
          { title: '期限', align: 'right', render: (_, t) => num(yearsText(t.product.loan!.months)) },
          { title: '还款方式', render: (_, t) => methodText(t) },
          { title: '还本期每期', align: 'right', render: (_, t) => num(`${wan(t.summary.firstAmortizingPayment)} 万`) },
        ]}
      />
      {ts.some((t) => t.subsidized) && <div style={{ fontSize: 12, color: COLORS.sub, marginTop: 8 }}>政策贴息叠加于固定资产贷款，不单独形成一笔贷款；贴息直接冲减融资成本。</div>}
    </Section>
  )
}

/* ---------- ④ 融资经济性测算 ---------- */

function YearTable({ years, netCashFlow }: { years: YearRow[]; netCashFlow: number | null }) {
  const total = years.reduce((t, y) => ({ ...t, principal: t.principal + y.principal, interest: t.interest + y.interest, fee: t.fee + y.fee, payment: t.payment + y.payment }), { year: 0, principal: 0, interest: 0, fee: 0, payment: 0, endBalance: 0 })
  const w = (v: number) => num(wan(v))
  return (
    <Table<YearRow>
      size="small"
      pagination={false}
      rowKey="year"
      dataSource={[...years, total]}
      columns={[
        { title: '年度', dataIndex: 'year', render: (v: number) => (v === 0 ? <b>合计</b> : `第 ${v} 年`) },
        { title: '还本（万元）', dataIndex: 'principal', align: 'right', render: w },
        { title: '付息（万元）', dataIndex: 'interest', align: 'right', render: w },
        { title: '费用（万元）', dataIndex: 'fee', align: 'right', render: w },
        { title: '还本付息合计（万元）', dataIndex: 'payment', align: 'right', render: (v: number) => <b>{num(wan(v))}</b> },
        { title: '年末余额（万元）', dataIndex: 'endBalance', align: 'right', render: (v: number, y) => (y.year === 0 ? '—' : w(v)) },
        {
          title: '当年 DSCR',
          align: 'right',
          render: (_, y) => {
            if (y.year === 0 || netCashFlow === null || y.payment <= 0) return '—'
            const v = netCashFlow / y.payment
            return <span style={{ color: v >= DSCR_FLOOR ? '#16a34a' : '#dc2626', fontWeight: 600 }}>{num(v.toFixed(2))}</span>
          },
        },
      ]}
    />
  )
}

function TrancheTable({ t }: { t: Tranche }) {
  const y = (v: number) => num(yuan(v))
  return (
    <Table<ScheduleRow>
      size="small"
      rowKey="period"
      dataSource={t.schedule}
      pagination={{ pageSize: 12, size: 'small', showSizeChanger: false }}
      columns={[
        { title: '期数', dataIndex: 'period', render: (v: number) => `第 ${v} 期` },
        { title: '月份', dataIndex: 'month', render: (v: number) => `第 ${v} 月` },
        { title: '本期提款', dataIndex: 'draw', align: 'right', render: y },
        { title: '计息余额', dataIndex: 'openingBalance', align: 'right', render: y },
        { title: '还本', dataIndex: 'principal', align: 'right', render: y },
        { title: '付息', dataIndex: 'interest', align: 'right', render: y },
        { title: '费用', dataIndex: 'fee', align: 'right', render: y },
        { title: '本期合计', dataIndex: 'payment', align: 'right', render: (v: number) => <b>{yuan(v)}</b> },
        { title: '期末余额', dataIndex: 'balance', align: 'right', render: y },
      ]}
    />
  )
}

export function EconomicsSection({ c, r }: { c: ComboResult; r: QuoteResult }) {
  const d = c.dscr
  const ok = d.worst !== null && d.worst >= DSCR_FLOOR
  const tile = (label: string, value: ReactNode, sub: ReactNode, tone?: string) => (
    <div style={{ padding: '12px 14px', borderRadius: 10, background: '#f7f9fc', minWidth: 0 }}>
      <div style={{ fontSize: 12, color: COLORS.sub }}>{label}</div>
      <div style={{ fontSize: 22, fontWeight: 700, color: tone }}>{num(value)}</div>
      <div style={{ fontSize: 12, color: COLORS.sub }}>{sub}</div>
    </div>
  )
  return (
    <Section no="④" title="融资经济性测算" code="STEP 04 · ECONOMICS" extra={caption(`DSCR = 年净现金流 ÷ 年还本付息，≥ ${DSCR_FLOOR} 为方案成立底线`)}>
      <div className="m-2col" style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: 10 }}>
        {tile('年净现金流', `${wan(r.netBenefit)} 万`, `人工节省 ${wan(r.laborSaving)} − 运行成本 ${wan(r.running)}`)}
        {tile('最高年度还本付息', `${wan(d.maxYearPayment)} 万`, d.worstYear ? `第 ${d.worstYear} 年` : '—')}
        {tile('DSCR（主口径）', d.worst === null ? '—' : d.worst.toFixed(2), `按最高年度 · 要求 ≥ ${DSCR_FLOOR}`, d.worst === null ? undefined : ok ? '#16a34a' : '#dc2626')}
        {tile('DSCR（平均口径）', d.avg === null ? '—' : d.avg.toFixed(2), `年均还本付息 ${wan(d.avgYearPayment)} 万`)}
        {tile('融资后回收期', c.postPayback === null ? '—' : `${c.postPayback.toFixed(2)} 年`, `静态 ${r.staticPayback === null ? '—' : r.staticPayback.toFixed(2)} 年 + 建设期`)}
        {tile('综合融资成本', rateText(c.summary.effectiveAnnualCost), `利息 + 费用 ${wan(c.summary.totalInterest + c.summary.totalFees)} 万`)}
      </div>
      <div style={{ margin: '14px 0', fontSize: 14, display: 'flex', gap: 8, alignItems: 'flex-start' }}>
        {d.worst === null ? TRI_ICON.unknown : ok ? TRI_ICON.pass : TRI_ICON.fail}
        <span>
          {d.worst === null
            ? '补充经济参数、算出年净现金流后测算 DSCR。'
            : ok
              ? `DSCR ${d.worst.toFixed(2)} ≥ ${DSCR_FLOOR}，还款压力最大的年份现金流也能覆盖还本付息，方案在现金流层面成立。`
              : `DSCR ${d.worst.toFixed(2)} < ${DSCR_FLOOR}：第 ${d.worstYear} 年还本付息超出项目现金流承受能力，方案不成立。`}
          <Tooltip title="方案文档示例按全期平均还本付息计算 DSCR；宽限期结束后的还本年份压力最大，平均值会掩盖这一点，因此主口径取最高年度，平均口径并列供对照。">
            <span style={{ color: COLORS.sub, marginLeft: 6, cursor: 'help' }}><InfoCircleOutlined /> 口径说明</span>
          </Tooltip>
        </span>
      </div>
      <div className="m-stack" style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1.55fr)', gap: 20 }}>
        <div style={{ border: `1px solid ${COLORS.border}`, borderRadius: 8, padding: '12px 14px' }}>
          <div style={{ fontWeight: 600, marginBottom: 4 }}>逐年 DSCR <span style={{ color: COLORS.sub, fontWeight: 400, fontSize: 12 }}>红线 {DSCR_FLOOR}</span></div>
          <DscrBars combo={c} netCashFlow={r.netBenefit} />
        </div>
        <div style={{ border: `1px solid ${COLORS.border}`, borderRadius: 8, padding: '12px 14px' }}>
          <div style={{ fontWeight: 600, marginBottom: 4 }}>年度还本付息与剩余本金 <span style={{ color: COLORS.sub, fontWeight: 400, fontSize: 12 }}>单位：万元</span></div>
          <RepaymentBars combo={c} />
        </div>
      </div>
      <div style={{ marginTop: 12 }}>
        <YearTable years={c.years} netCashFlow={r.netBenefit} />
      </div>
      <Collapse
        size="small"
        style={{ marginTop: 12 }}
        items={c.tranches.map((t) => ({
          key: t.product.id,
          label: `${t.product.name} · ${wan(t.amount)} 万 · 逐期还款明细（${t.schedule.length} 期，单位：元）`,
          children: <TrancheTable t={t} />,
        }))}
      />
      <div style={{ fontSize: 12, color: COLORS.sub, marginTop: 8 }}>
        测算口径：按月计提利息（余额 × 年利率 ÷ 12），按月或按季结付；项目时间轴第 1 月为签约提款月，流动资金贷款在投产时提用。实际以金融机构合同约定为准。
      </div>
    </Section>
  )
}

/* ---------- ⑤ 审批材料基础数据包 ---------- */

export function PackageSection({ fin, profile }: { fin: FinancingResult; profile: EnterpriseProfile }) {
  const f = profile.fin
  const m = fin.metrics
  const v = (x: number | null) => (x === null ? <span style={{ color: '#c2410c' }}>未提供</span> : num(x.toLocaleString('zh-CN', { maximumFractionDigits: 2 })))
  const items: { k: string; cat: string; value: ReactNode; calc?: boolean }[] = [
    { k: '总资产', cat: '资产类', value: v(f.totalAssets) },
    { k: '流动资产', cat: '资产类', value: v(f.currentAssets) },
    { k: '货币资金', cat: '资产类', value: v(f.cash) },
    { k: '总负债', cat: '负债类', value: v(f.totalLiabilities) },
    { k: '流动负债', cat: '负债类', value: v(f.currentLiabilities) },
    { k: '短期借款', cat: '负债类', value: v(f.shortTermLoans) },
    { k: '长期借款', cat: '负债类', value: v(f.longTermLoans) },
    { k: '所有者权益', cat: '权益类', value: v(m.equity), calc: true },
    { k: '资产负债率', cat: '权益类', value: m.debtRatio === null ? v(null) : pctText(m.debtRatio), calc: true },
    { k: '主营业务收入', cat: '损益类', value: v(f.revenue) },
    { k: '净利润', cat: '损益类', value: v(f.netProfit) },
    {
      k: '经营性现金流量净额',
      cat: '现金流类',
      value: <>{v(f.operatingCashFlow)}<span style={{ color: COLORS.sub, fontSize: 12 }}>（上年 {f.operatingCashFlowPrev ?? '未提供'}）</span></>,
    },
  ]
  const projectDocs: { name: string; platform: boolean }[] = [
    { name: '投资估算汇总表', platform: true },
    { name: '年投入计划表（分阶段资金需求）', platform: true },
    { name: '设备清单与报价单', platform: true },
    { name: '经济效果测算表（运营节省、新增成本、年净现金流）', platform: true },
    { name: '融资条件（金额 / 用途 / 期限 / 成本要求）', platform: true },
    { name: '残值与补贴口径文件', platform: false },
  ]
  const finProvided = [f.totalAssets, f.currentAssets, f.cash, f.totalLiabilities, f.currentLiabilities, f.shortTermLoans, f.longTermLoans, m.equity, f.revenue, f.netProfit, f.operatingCashFlow, f.operatingCashFlowPrev].filter((x) => x !== null).length
  const risk: { k: string; name: string; desc: string }[] = [
    { k: 'PD', name: '违约概率', desc: '一定期限内发生违约的概率；来源：财务指标、经营现金流、历史信用' },
    { k: 'LGD', name: '违约损失率', desc: '违约后预计无法收回的损失比例；来源：抵押物、保证、回收价值' },
    { k: 'EAD', name: '违约风险暴露', desc: '违约时实际承担的风险敞口 = 已用额度 + 未用额度 × CCF' },
    { k: 'EL', name: '预期损失', desc: 'EL = PD × LGD × EAD' },
  ]
  return (
    <Section no="⑤" title="审批材料基础数据包" code="STEP 05 · PACKAGE" extra={caption(`申请主体：${COMPANY_NAME} · 汇总前四项结果，对接金融机构授信审批`)}>
      <div className="m-stack" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 14, marginBottom: 20 }}>
        <Completion label="核心财务数据" done={finProvided} total={12} sub={finProvided === 12 ? '13 项已齐（资产负债率由系统计算）' : `还有 ${12 - finProvided} 项未提供`} />
        <Completion label="项目类材料" done={projectDocs.filter((d) => d.platform).length} total={projectDocs.length} sub="平台可直接生成，其余由企业提供" />
        <Completion label="主体准入红线" done={fin.redLines.filter((r) => r.status === 'pass').length} total={fin.redLines.length} sub="资产负债率、流动比率、现金流、净利润" />
      </div>
      <div className="m-stack" style={{ display: 'grid', gridTemplateColumns: '1.1fr 1fr', gap: 24 }}>
        <div>
          {subTitle('必须提供的核心财务数据（13 项，万元）')}
          <Table
            size="small"
            pagination={false}
            rowKey="k"
            dataSource={items}
            columns={[
              { title: '类别', dataIndex: 'cat', width: 84, render: (x: string) => <span style={{ color: COLORS.sub }}>{x}</span> },
              { title: '科目', dataIndex: 'k' },
              { title: '数值', dataIndex: 'value', align: 'right' },
              { title: '', width: 84, render: (_, r) => (r.calc ? <Tag style={{ marginInlineEnd: 0 }}>系统计算</Tag> : null) },
            ]}
          />
        </div>
        <div>
          {subTitle('项目类材料')}
          {projectDocs.map((d) => (
            <div key={d.name} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 0', borderBottom: `1px dashed ${COLORS.border}`, fontSize: 14 }}>
              <FileTextOutlined style={{ color: COLORS.sub }} />
              <span style={{ flex: 1 }}>{d.name}</span>
              {d.platform ? <Tag color="blue" style={{ marginInlineEnd: 0 }}>平台可生成</Tag> : <Tag style={{ marginInlineEnd: 0 }}>企业提供</Tag>}
            </div>
          ))}
          <div style={{ fontSize: 13, color: COLORS.sub, lineHeight: 1.8, marginTop: 10 }}>
            按需补充：应收账款、存货、固定资产、应付账款、流动 / 速动比率、利润总额、投资性 / 筹资性现金流量净额等，依具体产品与金融机构要求提供。
          </div>
          {subTitle('授信风险参数', 16)}
          <div className="m-stack" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            {risk.map((x) => (
              <div key={x.k} style={{ padding: '8px 10px', borderRadius: 8, border: `1px solid ${COLORS.border}` }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                  <b style={{ whiteSpace: 'nowrap' }}>{x.k} · {x.name}</b>
                  <Tag color="gold" style={{ marginInlineEnd: 0, fontSize: 11 }}>待金融机构模型接入</Tag>
                </div>
                <div style={{ fontSize: 12, color: COLORS.sub, marginTop: 4, lineHeight: 1.6 }}>{x.desc}</div>
              </div>
            ))}
          </div>
          <div style={{ fontSize: 12, color: COLORS.sub, marginTop: 8, lineHeight: 1.7 }}>
            PD / LGD / EAD 关注信用风险，DSCR 关注项目现金流偿债能力，两类指标共同进入授信分析；实际参数以金融机构内部模型与审批政策为准。
          </div>
        </div>
      </div>
      {subTitle('全链条过程与接口边界', 20)}
      {/* 本节是第 ⑤ 步「审批材料」：① ~ ④ 已在本页完成，数据包交给金融机构进入授信审批 */}
      <Steps
        size="small"
        current={4}
        items={[
          { title: '投资估算与经济测算', content: '工程造价 · 已在「投资与报价」完成' },
          { title: '融资需求识别', content: '金融组 · 本页 ① ②' },
          { title: '贷款方案设计', content: '金融组 / 金融机构 · 本页 ③' },
          { title: '经济性测算与风控审查', content: '金融组 · 本页 ④ + 风控意见' },
          { title: '授信审批与放款', content: '金融机构 · 凭 ⑤ 数据包对接' },
        ]}
      />
    </Section>
  )
}

/* ---------- 投资与报价里的融资入口 ---------- */

export function FinanceEntry({ fin, onOpen }: { fin: FinancingResult | null; onOpen(): void }) {
  const best = fin?.combos.find((c) => c.recommended)
  const stat = (label: string, value: ReactNode, sub: ReactNode) => (
    <div style={{ minWidth: 0 }}>
      <div style={{ fontSize: 12, color: COLORS.sub }}>{label}</div>
      <div style={{ fontSize: 18, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', fontVariantNumeric: 'tabular-nums' }}>{value}</div>
      <div style={{ fontSize: 12, color: '#8f959e', whiteSpace: 'nowrap' }}>{sub}</div>
    </div>
  )
  return (
    <section
      aria-label="融资与贷款"
      className="m-col"
      style={{ marginTop: 16, borderRadius: 8, padding: '16px 20px', display: 'flex', alignItems: 'center', gap: 24, background: '#fff', border: '1px solid #dee0e3', borderLeft: `3px solid ${COLORS.primary}` }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, flex: 'none' }}>
        <span style={{ width: 40, height: 40, borderRadius: 8, display: 'grid', placeItems: 'center', fontSize: 20, color: COLORS.primary, background: '#e1eaff' }}>
          <BankOutlined />
        </span>
        <div>
          <div style={{ fontSize: 16, fontWeight: 600 }}>融资与贷款</div>
          <div style={{ fontSize: 13, color: COLORS.sub }}>按资金缺口匹配固贷、租赁、流贷与政策贴息组合</div>
        </div>
      </div>
      {fin ? (
        <div className="m-stack fin-entry-stats" style={{ flex: 1, minWidth: 0, display: 'grid', gridTemplateColumns: 'auto 1fr', gap: 32, paddingLeft: 24, borderLeft: '1px solid #eff0f1' }}>
          {stat('拟融资金额', `${wan(fin.need.amount)} 万元`, `资金缺口，≤ 总投资 ${MAX_FINANCING_RATIO * 100}%`)}
          {stat(
            '推荐组合',
            best ? best.def.name : '暂无成立的方案',
            best ? `综合年化 ${rateText(best.summary.effectiveAnnualCost)} · DSCR ${best.dscr.worst?.toFixed(2) ?? '—'}（≥ ${DSCR_FLOOR}）` : '调整企业条件或融资规模后重新匹配',
          )}
        </div>
      ) : (
        <div style={{ flex: 1, color: COLORS.sub, fontSize: 14 }}>补充经济参数、算出项目总投资后，即可匹配融资与贷款方案</div>
      )}
      <Button type="primary" icon={<ArrowRightOutlined />} iconPlacement="end" onClick={onOpen} style={{ flex: 'none' }}>
        查看融资与贷款方案
      </Button>
    </section>
  )
}
