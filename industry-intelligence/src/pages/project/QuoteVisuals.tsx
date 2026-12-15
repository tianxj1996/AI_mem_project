import { Card } from 'antd'
import {
  FieldTimeOutlined, FundOutlined, PieChartOutlined, RiseOutlined, TeamOutlined,
} from '@ant-design/icons'
import { useMemo, type ReactNode } from 'react'
import type { QuoteResult, Staffing } from '../../domain/quote'
import { COLORS } from '../../theme'
import { hudTitle } from '../../components/tech'
import { EChart } from '../../components/charts/EChart'
import { CHART_COLORS } from '../../components/charts/theme'
import { paybackText, pct, wan } from './QuoteParts'

const w = (v: number) => (v / 10000).toFixed(2)

/** 构成的五项（与「投资构成」表一致） */
export function compositionParts(r: QuoteResult) {
  return [
    { label: '工程费用', value: r.engineering, color: CHART_COLORS.blue },
    { label: '工程建设其他费用', value: r.other, color: CHART_COLORS.cyan },
    { label: '预备费', value: r.prep, color: CHART_COLORS.purple },
    { label: '建设期利息', value: r.interest, color: CHART_COLORS.orange },
    { label: '铺底流动资金', value: r.workingCapital ?? 0, color: CHART_COLORS.gray },
  ]
}

/** 逐年累计净现金流（元）；参数不全时为 null */
export function cumulative(r: QuoteResult): number[] | null {
  if (!r.cashflows) return null
  const cum: number[] = []
  r.cashflows.forEach((v, t) => cum.push((cum[t - 1] ?? 0) + v))
  return cum
}

/* ---------- 总览：累计净现金流、投资构成 ---------- */

export function CashflowLine({ r, years }: { r: QuoteResult; years: number }) {
  const cum = cumulative(r)
  const pb = r.staticPayback
  const option = useMemo(
    () =>
      cum && {
        grid: { left: 56, right: 24, top: 28, bottom: 32 },
        tooltip: { trigger: 'axis', valueFormatter: (v: number) => `${v.toFixed(2)} 万元` },
        xAxis: { type: 'value', min: 0, max: cum.length - 1, interval: 1, axisLabel: { formatter: (v: number) => `${v}` }, name: '年', nameGap: 6 },
        yAxis: { type: 'value', name: '万元', axisLabel: { formatter: (v: number) => `${v}` } },
        series: [
          {
            type: 'line',
            name: '累计净现金流',
            data: cum.map((v, t) => [t, +(v / 10000).toFixed(2)]),
            symbolSize: 5,
            lineStyle: { width: 2, color: CHART_COLORS.blue },
            itemStyle: { color: CHART_COLORS.blue },
            areaStyle: { color: 'rgba(51,112,255,.08)' },
            markLine: pb === null ? undefined : {
              symbol: 'none',
              silent: true,
              lineStyle: { color: '#de7802', type: 'dashed' },
              label: { formatter: `回本 ${pb.toFixed(2)} 年`, color: '#b26206', position: 'insideEndTop' },
              data: [{ xAxis: pb }],
            },
          },
        ],
      },
    [cum, pb],
  )
  const label = cum
    ? `累计净现金流（${years} 年分析期）：第 0 年 ${w(cum[0]!)} 万元，第 ${cum.length - 1} 年 ${w(cum[cum.length - 1]!)} 万元，${pb === null ? '分析期内未回本' : `回本 ${pb.toFixed(2)} 年`}`
    : ''
  return (
    <Card className="hud" title={hudTitle('累计净现金流', 'CASH FLOW')} extra={<span style={{ color: COLORS.sub, fontSize: 13 }}>{years} 年分析期，单位：万元</span>} style={{ height: '100%' }}>
      {cum && option ? (
        <EChart option={option} ariaLabel={label} height={240} table={{ head: ['年份', '累计净现金流（万元）'], rows: cum.map((v, t) => [t, w(v)]) }} />
      ) : (
        <div style={{ color: COLORS.sub, padding: '48px 0', textAlign: 'center' }}>补充经济参数后显示 {years} 年累计净现金流</div>
      )}
    </Card>
  )
}

export function CompositionDonut({ r }: { r: QuoteResult }) {
  const parts = compositionParts(r)
  const total = r.totalInvestment
  const option = useMemo(
    () => ({
      tooltip: { trigger: 'item', valueFormatter: (v: number) => `${v.toFixed(2)} 万元` },
      series: [
        {
          type: 'pie',
          radius: ['58%', '82%'],
          center: ['50%', '50%'],
          label: { show: false },
          itemStyle: { borderColor: '#fff', borderWidth: 2 },
          data: parts.map((p) => ({ name: p.label, value: +(p.value / 10000).toFixed(2), itemStyle: { color: p.color } })),
        },
      ],
    }),
    [r], // eslint-disable-line react-hooks/exhaustive-deps
  )
  return (
    <Card className="hud" title={hudTitle('投资构成', 'COMPOSITION')} extra={<span style={{ color: COLORS.sub, fontSize: 13 }}>合计 {wan(total)} 万元</span>} style={{ height: '100%' }}>
      {total ? (
        <div className="m-col" style={{ display: 'flex', alignItems: 'center', gap: 20 }}>
          <div style={{ width: 170, flex: 'none' }}>
            <EChart option={option} ariaLabel={`投资构成：合计 ${wan(total)} 万元，工程费用占 ${pct(r.engineering / total)}`} height={170} />
          </div>
          <div style={{ flex: 1, minWidth: 0, display: 'grid', gap: 8, fontSize: 13, fontVariantNumeric: 'tabular-nums' }}>
            {parts.map((p) => (
              <div key={p.label} style={{ display: 'grid', gridTemplateColumns: '10px 1fr auto 52px', gap: 8, alignItems: 'center' }}>
                <span style={{ width: 8, height: 8, borderRadius: 2, background: p.color }} />
                <span>{p.label}</span>
                <b style={{ fontWeight: 500 }}>{w(p.value)}</b>
                <span style={{ color: COLORS.sub, textAlign: 'right' }}>{pct(p.value / total)}</span>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div style={{ color: COLORS.sub, padding: '48px 0', textAlign: 'center' }}>补充经济参数后显示投资构成</div>
      )}
    </Card>
  )
}

/* ---------- 总览：要点解读、收益构成、设备费构成、敏感性龙卷风 ---------- */

export function Insights({ r, staffing, years, discountRate }: { r: QuoteResult; staffing: Staffing; years: number; discountRate?: number }) {
  const items: { icon: ReactNode; node: ReactNode }[] = []
  if (staffing.replaced !== null && r.laborSaving !== null && r.netBenefit !== null) {
    items.push({ icon: <TeamOutlined />, node: <>替代 <b>{staffing.replaced} 人</b>，年省人工 <b>{w(r.laborSaving)} 万元</b>；扣除新增运行成本后，年净收益 <b>{w(r.netBenefit)} 万元</b>。</> })
  }
  if (r.staticPayback !== null && r.cumulative !== null && r.totalInvestment) {
    items.push({ icon: <FieldTimeOutlined />, node: <>静态 <b>{r.staticPayback.toFixed(2)} 年</b>回本；{years} 年累计净现金流 <b>{w(r.cumulative)} 万元</b>，约为总投资的 <b>{(r.cumulative / r.totalInvestment).toFixed(1)} 倍</b>。</> })
  }
  const cats = r.depreciation.filter((d) => d.category !== '合计')
  const top = cats.reduce<(typeof cats)[number] | null>((a, b) => (!a || b.original > a.original ? b : a), null)
  if (top && r.equipment > 0) {
    items.push({ icon: <PieChartOutlined />, node: <>设备费中「{top.category}」占比最高，<b>{pct(top.original / r.equipment)}</b>（{w(top.original)} 万元）。</> })
  }
  const sens = r.sensitivity.filter((s) => s.deltaPayback !== null && s.label !== '基准')
  const big = sens.reduce<(typeof sens)[number] | null>((a, b) => (!a || Math.abs(b.deltaPayback!) > Math.abs(a.deltaPayback!) ? b : a), null)
  if (big) {
    items.push({ icon: <RiseOutlined />, node: <>「{big.label}」对回收期影响最大：<b>{big.deltaPayback! > 0 ? '+' : ''}{big.deltaPayback!.toFixed(2)} 年</b>。</> })
  }
  if (r.irr !== null && discountRate !== undefined && r.npv !== null) {
    items.push({
      icon: <FundOutlined />,
      node: r.irr >= discountRate
        ? <>IRR <b>{pct(r.irr)}</b> 高于折现率 {pct(discountRate)}，NPV <b>{w(r.npv)} 万元</b>，经济上可行。</>
        : <>IRR <b>{pct(r.irr)}</b> 低于折现率 {pct(discountRate)}，NPV 为负，经济性不足。</>,
    })
  }
  return (
    <Card className="hud" title={hudTitle('要点解读', 'INSIGHTS')} style={{ height: '100%' }}>
      {items.length === 0 ? (
        <div style={{ color: COLORS.sub }}>补充经济参数后生成解读。</div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {items.slice(0, 4).map((it, i) => (
            <div key={i} className="insight">
              <span className="insight-icon">{it.icon}</span>
              <span style={{ fontSize: 14, lineHeight: 1.75 }}>{it.node}</span>
            </div>
          ))}
        </div>
      )}
    </Card>
  )
}

export function IncomeCard({ r, staffing, laborCost }: { r: QuoteResult; staffing: Staffing; laborCost?: number }) {
  const tile = (label: string, value: number | null, sub: ReactNode, tone: 'blue' | 'gray' | 'green') => {
    const bg = { blue: '#f5f8ff', gray: '#f5f6f7', green: '#f0faef' }[tone]
    const dark = false
    return (
      <div style={{ padding: '14px 16px', borderRadius: 8, background: bg, color: dark ? '#fff' : COLORS.text, border: dark ? 'none' : `1px solid ${COLORS.border}` }}>
        <div style={{ fontSize: 13, color: dark ? '#bcd0f7' : COLORS.sub }}>{label}</div>
        <div style={{ fontSize: 24, fontWeight: 600, fontVariantNumeric: 'tabular-nums', color: tone === 'green' ? '#237b19' : undefined }}>
          {value === null ? '待填写' : w(value)} {value !== null && <span style={{ fontSize: 13, fontWeight: 400 }}>万元/年</span>}
        </div>
        <div style={{ fontSize: 12, color: dark ? '#bcd0f7' : COLORS.sub }}>{sub}</div>
      </div>
    )
  }
  const op = (s: string) => <div style={{ textAlign: 'center', fontSize: 20, color: COLORS.sub, lineHeight: 1 }}>{s}</div>
  return (
    <Card className="hud" title={hudTitle('收益从哪来', 'EARNINGS')} style={{ height: '100%' }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {tile('替代人工节省', r.laborSaving, staffing.replaced !== null && laborCost ? `${staffing.replaced} 人 × ${(laborCost / 10000).toFixed(1)} 万元/(人·年)` : '待填写替代人数与人工成本', 'blue')}
        {op('−')}
        {tile('新增运行成本', r.running, r.running === null ? '待填写' : `维护 ${wan(r.maintenance)} · 电费 ${wan(r.electricity)} · 软件 ${wan(r.software)}`, 'gray')}
        {op('=')}
        {tile('年净收益', r.netBenefit, r.netBenefit === null ? '待填写' : '用于回收期、NPV 与融资还款测算', 'green')}
      </div>
    </Card>
  )
}

/** 设备费构成：带内嵌占比条的表格 */
export function CategoryBars({ r }: { r: QuoteResult }) {
  const cats = r.depreciation.filter((d) => d.category !== '合计').sort((a, b) => b.original - a.original)
  return (
    <Card className="hud" title={hudTitle('设备费构成', 'EQUIPMENT')} extra={<span style={{ color: COLORS.sub, fontSize: 13 }}>合计 {w(r.equipment)} 万元</span>} style={{ height: '100%' }}>
      <div className="table-scroll">
      <table className="lite-table">
        <thead>
          <tr><th>类别</th><th className="r">金额（万元）</th><th style={{ width: '46%' }}>占比</th></tr>
        </thead>
        <tbody>
          {cats.map((c) => {
            const share = r.equipment ? c.original / r.equipment : 0
            return (
              <tr key={c.category}>
                <td>{c.category}</td>
                <td className="r">{w(c.original)}</td>
                <td><span className="inbar" style={{ width: `${Math.round(share * 1000) / 10}%` }} />{r.equipment ? pct(share) : ''}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
      </div>
    </Card>
  )
}

/** 敏感性：每次只调整一个因素，回收期相对基准的变化（年）；无法回收的因素单独标出 */
export function Tornado({ r }: { r: QuoteResult }) {
  const rows = r.sensitivity.filter((s) => s.label !== '基准')
  const base = r.sensitivity.find((s) => s.label === '基准')
  const text = (s: (typeof rows)[number]) => (s.netBenefit !== null && s.netBenefit <= 0 ? '无法回收' : s.deltaPayback === null ? '—' : `${s.deltaPayback > 0 ? '+' : ''}${s.deltaPayback.toFixed(2)} 年`)
  const option = useMemo(
    () => ({
      baseOption: {
        grid: { left: 150, right: 64, top: 8, bottom: 24 },
        tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, valueFormatter: (v: number) => `${v > 0 ? '+' : ''}${v.toFixed(2)} 年` },
        xAxis: { type: 'value', axisLabel: { formatter: (v: number) => `${v > 0 ? '+' : ''}${v}` } },
        yAxis: { type: 'category', inverse: true, data: rows.map((s) => s.label), axisLabel: { color: CHART_COLORS.text } },
        series: [
          {
            type: 'bar',
            barWidth: 14,
            data: rows.map((s) => ({ value: s.deltaPayback ?? 0, itemStyle: { color: (s.deltaPayback ?? 0) <= 0 ? CHART_COLORS.green : CHART_COLORS.red, borderRadius: 3 } })),
            label: { show: true, position: 'right', formatter: (p: { dataIndex: number }) => text(rows[p.dataIndex]!), color: CHART_COLORS.sub },
            markLine: { symbol: 'none', silent: true, lineStyle: { color: CHART_COLORS.line }, label: { show: false }, data: [{ xAxis: 0 }] },
          },
        ],
      },
      // 手机等窄容器：收窄左侧因素名区域、缩小字号、减少刻度
      media: [
        {
          query: { maxWidth: 480 },
          option: {
            grid: { left: 118, right: 56 },
            xAxis: { splitNumber: 3, axisLabel: { fontSize: 10 } },
            yAxis: { axisLabel: { fontSize: 11 } },
            series: [{ label: { fontSize: 11 } }],
          },
        },
      ],
    }),
    [r], // eslint-disable-line react-hooks/exhaustive-deps
  )
  const baseText = base?.staticPayback === null || !base ? '—' : `${base.staticPayback.toFixed(2)} 年`
  return (
    <Card className="hud" title={hudTitle('敏感性 · 回收期变化', 'SENSITIVITY')} extra={<span style={{ color: COLORS.sub, fontSize: 13 }}>基准静态回收期 {baseText}；每次只调整一个因素</span>}>
      {rows.every((s) => s.deltaPayback === null) ? (
        <div style={{ color: COLORS.sub, padding: '32px 0', textAlign: 'center' }}>
          {r.cashflows === null ? '补充经济参数后显示敏感性分析' : '当前参数下项目无法回收，回收期敏感性不适用'}
        </div>
      ) : (
      <EChart
        option={option}
        ariaLabel={`敏感性分析：基准静态回收期 ${baseText}；${rows.map((s) => `${s.label} ${text(s)}`).join('，')}`}
        height={Math.max(160, rows.length * 34 + 32)}
        table={{ head: ['因素', '回收期变化'], rows: rows.map((s) => [s.label, text(s)]) }}
      />
      )}
    </Card>
  )
}
