import { Progress } from 'antd'
import { DSCR_FLOOR, MAX_FINANCING_RATIO, type ComboResult, type FinancialData, type FinancingResult, type Metrics, type RuleResult } from '../../domain/financing'
import { EChart } from '../../components/charts/EChart'
import { CHART_COLORS } from '../../components/charts/theme'
import { COLORS } from '../../theme'

const w = (v: number) => (v / 10000).toFixed(2)

/* ---------- ① 资金缺口瀑布图 + 提款时间轴 ---------- */

export function Waterfall({ fin }: { fin: FinancingResult }) {
  const { need } = fin
  const steps = [
    { label: '项目总投资', value: need.total, kind: 'total' as const },
    { label: '企业自筹资金', value: need.sources.selfFunds, kind: 'minus' as const },
    { label: '旧设备残值回收', value: need.sources.residual, kind: 'minus' as const },
    { label: '已明确的政策补贴', value: need.sources.subsidy, kind: 'minus' as const },
    { label: '资金缺口', value: need.gap, kind: 'result' as const },
  ]
  // 瀑布图：透明底座 + 可见段
  let level = need.total
  const base: number[] = []
  const bar: { value: number; itemStyle: { color: string; borderRadius: number } }[] = []
  for (const s of steps) {
    if (s.kind === 'minus') {
      level -= s.value
      base.push(+(level / 10000).toFixed(2))
    } else base.push(0)
    bar.push({ value: +(s.value / 10000).toFixed(2), itemStyle: { color: s.kind === 'total' ? CHART_COLORS.blue : s.kind === 'result' ? '#245bdb' : CHART_COLORS.gray, borderRadius: 3 } })
  }
  const option = {
    baseOption: {
      grid: { left: 56, right: 120, top: 36, bottom: 32 },
      tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, formatter: (ps: { dataIndex: number }[]) => `${steps[ps[0]!.dataIndex]!.label}：${w(steps[ps[0]!.dataIndex]!.value)} 万元` },
      xAxis: { type: 'category', data: steps.map((s) => s.label), axisLabel: { color: CHART_COLORS.text } },
      yAxis: { type: 'value', name: '万元' },
      series: [
        { type: 'bar', stack: 'wf', data: base, itemStyle: { color: 'transparent' }, emphasis: { disabled: true }, tooltip: { show: false } },
        {
          type: 'bar',
          stack: 'wf',
          barWidth: '42%',
          data: bar,
          label: { show: true, position: 'top', color: CHART_COLORS.text, formatter: (p: { dataIndex: number; value: number }) => `${steps[p.dataIndex]!.kind === 'minus' ? '−' : ''}${p.value.toFixed(2)} 万` },
          markLine: {
            symbol: 'none',
            silent: true,
            lineStyle: { color: '#de7802', type: 'dashed' },
            label: { formatter: `融资上限\n总投资 × ${MAX_FINANCING_RATIO * 100}%\n${w(need.cap)} 万`, color: '#b26206', position: 'end', lineHeight: 16 },
            data: [{ yAxis: +(need.cap / 10000).toFixed(2) }],
          },
        },
      ],
    },
    // 手机等窄容器：收窄边距、缩小字号；融资上限只画虚线，数值见图下说明
    media: [
      {
        query: { maxWidth: 480 },
        option: {
          grid: { left: 40, right: 8, top: 36, bottom: 44 },
          xAxis: { axisLabel: { interval: 0, fontSize: 10, lineHeight: 12, width: 50, overflow: 'break' } },
          yAxis: { nameTextStyle: { fontSize: 10 }, axisLabel: { fontSize: 10 } },
          series: [{}, { label: { fontSize: 10 }, markLine: { label: { show: false } } }],
        },
      },
    ],
  }
  return (
    <EChart
      option={option}
      ariaLabel={`资金缺口：项目总投资 ${w(need.total)} 万 − 企业自筹 ${w(need.sources.selfFunds)} 万 − 旧设备残值 ${w(need.sources.residual)} 万 − 政策补贴 ${w(need.sources.subsidy)} 万 = ${w(need.gap)} 万；融资上限 ${w(need.cap)} 万`}
      height={280}
      table={{ head: ['项目', '金额（万元）'], rows: [...steps.map((s) => [s.label, `${s.kind === 'minus' ? '−' : ''}${w(s.value)}`]), ['融资上限（总投资 × 70%）', w(need.cap)]] }}
    />
  )
}

export function DrawTimeline({ fin }: { fin: FinancingResult }) {
  const { need, project } = fin
  const capex = fin.combos.flatMap((c) => c.tranches).find((t) => t.covers === 'capex')
  const draws = capex?.draws ?? []
  const end = project.buildMonths + 1
  const nodes = [
    ...draws.map((d) => ({ month: d.month, label: d.label ?? '', ratio: d.ratio, amount: need.capexPart * d.ratio, color: CHART_COLORS.blue, product: '固定资产贷款' })),
    ...(need.workingCapitalPart > 0 ? [{ month: end, label: '投产 · 铺底流资', ratio: 1, amount: need.workingCapitalPart, color: CHART_COLORS.cyan, product: '流动资金贷款' }] : []),
  ]
  const pos = (m: number) => `${((m - 1) / Math.max(end - 1, 1)) * 100}%`
  return (
    <div style={{ padding: '8px 18px 0' }}>
      <div style={{ position: 'relative', height: 36 }}>
        <div style={{ position: 'absolute', left: 0, width: pos(project.buildMonths), top: 8, height: 20, borderRadius: 6, background: '#e1eaff', display: 'grid', placeItems: 'center', fontSize: 12, color: '#245bdb' }}>
          宽限期（建设期 {project.buildMonths} 个月，只付息）
        </div>
        <div style={{ position: 'absolute', left: pos(project.buildMonths), right: 0, top: 8, height: 20, borderRadius: 6, background: '#ecfdf5', display: 'grid', placeItems: 'center', fontSize: 12, color: '#15803d' }}>
          还本期 →
        </div>
      </div>
      <div style={{ position: 'relative', height: 2, background: CHART_COLORS.blue, margin: '18px 0 0' }}>
        {nodes.map((n) => (
          <span key={`${n.month}-${n.label}`} style={{ position: 'absolute', left: pos(n.month), top: -7, width: 16, height: 16, marginLeft: -8, borderRadius: '50%', background: '#fff', border: `3px solid ${n.color}` }} />
        ))}
      </div>
      <div className="m-2col" style={{ display: 'grid', gridTemplateColumns: `repeat(${nodes.length}, 1fr)`, gap: 10, marginTop: 22 }}>
        {nodes.map((n) => (
          <div key={`${n.month}-${n.label}`} style={{ borderRadius: 8, padding: '10px 12px', background: '#f5f6f7', borderTop: `3px solid ${n.color}` }}>
            <div style={{ fontSize: 12, color: COLORS.sub }}>第 {n.month} 月</div>
            <div style={{ fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{n.label}</div>
            <div style={{ fontSize: 18, fontWeight: 700, color: n.color, fontVariantNumeric: 'tabular-nums' }}>{w(n.amount)} 万</div>
            <div style={{ fontSize: 12, color: COLORS.sub, whiteSpace: 'nowrap' }}>{`${Math.round(n.ratio * 100)}%`} · {n.product === '固定资产贷款' ? '固贷' : '流贷'}</div>
          </div>
        ))}
      </div>
    </div>
  )
}

/* ---------- ② 主体准入红线：表格 + 结果标签（沿用现有判定与措辞） ---------- */

type Verdict = { text: string; tone: 'green' | 'red' | 'orange' | 'gray'; note?: string }
/** 通过→达标；不通过→不达标；未提供→待补充；可豁免→待确认（保留豁免说明）；无规则→机构判断 */
function verdict(r: RuleResult | undefined): Verdict {
  if (!r) return { text: '机构判断', tone: 'gray', note: '由金融机构判断' }
  if (r.status === 'pass') return { text: '达标', tone: 'green' }
  if (r.status === 'fail') return { text: '不达标', tone: 'red' }
  if (r.note && r.note !== '未提供') return { text: '待确认', tone: 'orange', note: r.note }
  return { text: '待补充', tone: 'orange', note: '企业数据未提供' }
}

export function RedLineMeters({ fin, fd }: { fin: FinancingResult; fd: FinancialData }) {
  const m: Metrics = fin.metrics
  const byId = (id: string) => fin.redLines.find((r) => r.rule.id === id)
  const wanText = (v: number | null) => (v === null ? '未提供' : `${v.toLocaleString('zh-CN')} 万`)
  const rows: { label: string; req: string; value: string; v: Verdict }[] = [
    { label: '资产负债率', req: '≤ 70%', value: m.debtRatio === null ? '未提供' : `${+(m.debtRatio * 100).toFixed(1)}%`, v: verdict(byId('debt')) },
    { label: '流动比率', req: '≥ 1.0', value: m.currentRatio === null ? '未提供' : m.currentRatio.toFixed(2), v: verdict(byId('current')) },
    {
      label: '新增融资后有息负债',
      req: '新增融资后不失控',
      value: m.interestBearingAfter === null ? '未提供' : `${m.interestBearingAfter.toLocaleString('zh-CN', { maximumFractionDigits: 2 })} 万元${m.interestBearingRatio === null ? '' : `（占总资产 ${Math.round(m.interestBearingRatio * 100)}%）`}`,
      v: verdict(undefined),
    },
    { label: '经营性现金流量净额', req: '> 0（连续两年）', value: `上年 ${wanText(fd.operatingCashFlowPrev)} · 本年 ${wanText(fd.operatingCashFlow)}`, v: verdict(byId('ocf')) },
    { label: '净利润', req: '持续盈利（技改期可豁免）', value: `本年 ${wanText(fd.netProfit)}`, v: verdict(byId('profit')) },
  ]
  const count = (t: string) => rows.filter((r) => r.v.text === t).length
  const summary = ['达标', '不达标', '待确认', '待补充', '机构判断'].filter((t) => count(t)).map((t) => `${count(t)} 项${t}`).join('，')
  return (
    <div>
      <div style={{ fontSize: 13, color: COLORS.sub, marginBottom: 8 }}>共 {rows.length} 项：{summary}</div>
      <div className="table-scroll">
      <table className="lite-table">
        <thead>
          <tr><th>指标</th><th>要求</th><th>企业值</th><th>结果</th><th>说明</th></tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.label}>
              <td>{r.label}</td>
              <td>{r.req}</td>
              <td>{r.value}</td>
              <td><span className={`tag-lite ${r.v.tone}`}>{r.v.text}</span></td>
              <td style={{ color: COLORS.sub }}>{r.v.note ?? '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>
    </div>
  )
}

/* ---------- ④ 年度还本付息、逐年 DSCR ---------- */

export function RepaymentBars({ combo }: { combo: ComboResult }) {
  const ys = combo.years
  const option = {
    grid: { left: 48, right: 48, top: 36, bottom: 28 },
    legend: { top: 0, right: 0, data: ['本金', '利息', '费用', '年末剩余本金'] },
    tooltip: { trigger: 'axis', valueFormatter: (v: number) => `${v.toFixed(2)} 万元` },
    xAxis: { type: 'category', data: ys.map((y) => `第 ${y.year} 年`) },
    yAxis: [{ type: 'value', name: '万元' }, { type: 'value', name: '剩余本金', splitLine: { show: false } }],
    series: [
      { type: 'bar', name: '本金', stack: 'pay', barWidth: '45%', data: ys.map((y) => +(y.principal / 10000).toFixed(2)), itemStyle: { color: CHART_COLORS.blue } },
      { type: 'bar', name: '利息', stack: 'pay', data: ys.map((y) => +(y.interest / 10000).toFixed(2)), itemStyle: { color: CHART_COLORS.orange } },
      { type: 'bar', name: '费用', stack: 'pay', data: ys.map((y) => +(y.fee / 10000).toFixed(2)), itemStyle: { color: CHART_COLORS.gray } },
      { type: 'line', name: '年末剩余本金', yAxisIndex: 1, data: ys.map((y) => +(y.endBalance / 10000).toFixed(2)), symbolSize: 5, lineStyle: { color: CHART_COLORS.text, type: 'dashed', width: 1.5 }, itemStyle: { color: CHART_COLORS.text } },
    ],
  }
  return (
    <EChart
      option={option}
      ariaLabel={`年度还本付息：${ys.map((y) => `第 ${y.year} 年 ${w(y.payment)} 万元`).join('，')}`}
      height={260}
      table={{ head: ['年份', '本金（万元）', '利息（万元）', '费用（万元）', '合计（万元）', '年末剩余本金（万元）'], rows: ys.map((y) => [y.year, w(y.principal), w(y.interest), w(y.fee), w(y.payment), w(y.endBalance)]) }}
    />
  )
}

export function DscrBars({ combo, netCashFlow }: { combo: ComboResult; netCashFlow: number | null }) {
  if (netCashFlow === null) return <div style={{ color: COLORS.sub, padding: 24 }}>补充经济参数后显示逐年 DSCR</div>
  const rows = combo.years.map((y) => ({ year: y.year, v: y.payment > 0 ? netCashFlow / y.payment : null }))
  const option = {
    grid: { left: 40, right: 16, top: 24, bottom: 28 },
    tooltip: { trigger: 'axis', valueFormatter: (v: number) => v.toFixed(2) },
    xAxis: { type: 'category', data: rows.map((r) => `第 ${r.year} 年`) },
    yAxis: { type: 'value' },
    series: [
      {
        type: 'bar',
        name: 'DSCR',
        barWidth: '45%',
        data: rows.map((r) => ({ value: r.v === null ? 0 : +r.v.toFixed(2), itemStyle: { color: r.v !== null && r.v >= DSCR_FLOOR ? CHART_COLORS.green : CHART_COLORS.red, borderRadius: [3, 3, 0, 0] } })),
        label: { show: true, position: 'top', formatter: (p: { value: number }) => p.value.toFixed(2), color: CHART_COLORS.sub },
        markLine: { symbol: 'none', silent: true, lineStyle: { color: CHART_COLORS.red, type: 'dashed' }, label: { formatter: `红线 ${DSCR_FLOOR}`, color: CHART_COLORS.red }, data: [{ yAxis: DSCR_FLOOR }] },
      },
    ],
  }
  return (
    <EChart
      option={option}
      ariaLabel={`逐年 DSCR（红线 ${DSCR_FLOOR}）：${rows.map((r) => `第 ${r.year} 年 ${r.v === null ? '—' : r.v.toFixed(2)}`).join('，')}`}
      height={240}
      table={{ head: ['年份', 'DSCR'], rows: rows.map((r) => [r.year, r.v === null ? '—' : r.v.toFixed(2)]) }}
    />
  )
}

/* ---------- ⑤ 完成度 ---------- */

export function Completion({ label, done, total, sub }: { label: string; done: number; total: number; sub: string }) {
  const k = total ? done / total : 0
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '12px 16px', borderRadius: 8, border: `1px solid ${COLORS.border}`, background: '#fff' }}>
      <Progress type="circle" size={56} percent={Math.round(k * 100)} strokeColor={k >= 1 ? CHART_COLORS.green : CHART_COLORS.blue} format={() => `${done}/${total}`} />
      <div>
        <div style={{ fontWeight: 600 }}>{label}</div>
        <div style={{ fontSize: 13, color: COLORS.sub }}>{sub}</div>
      </div>
    </div>
  )
}
