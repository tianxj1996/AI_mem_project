import { Button, Card, Collapse, InputNumber, Table, Tag, Tooltip } from 'antd'
import { UndoOutlined } from '@ant-design/icons'
import { useState, type ReactNode } from 'react'
import { type DepreciationRow, type QuoteItem, type QuoteRates, type QuoteResult, type SensitivityRow } from '../../domain/quote'
import { keyDeviceById } from '../../data/devices'
import type { PricedItem } from '../../data/demoQuote'
import { groupItems } from './equipmentRows'
import { COLORS } from '../../theme'
import { EChart } from '../../components/charts/EChart'
import { CHART_COLORS } from '../../components/charts/theme'
import { hudTitle } from '../../components/tech'
import type { TabKey } from './ProjectDetail'

/* ---------- 格式 ---------- */

export const PENDING = '待填写'
export const yuan = (v: number | null) => (v === null ? PENDING : v.toLocaleString('zh-CN', { maximumFractionDigits: 0 }))
export const wan = (v: number | null) => (v === null ? PENDING : (v / 10000).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }))
export const pct = (v: number | null) => (v === null ? PENDING : `${(v * 100).toFixed(1)}%`)

/** 回收期文案：缺参 → 待填写；年净收益 ≤ 0 → 无法回收；分析期内未回收 → 超过分析期 */
export function paybackText(r: QuoteResult, kind: 'static' | 'dynamic', years: number): string {
  if (r.netBenefit === null || r.totalInvestment === null) return PENDING
  if (r.netBenefit <= 0) return '无法回收'
  if (kind === 'dynamic' && r.npv === null) return PENDING
  const v = kind === 'static' ? r.staticPayback : r.dynamicPayback
  return v === null ? `超过分析期（${years} 年）` : `${v.toFixed(2)} 年`
}
export const irrText = (r: QuoteResult) => (r.cashflows === null ? PENDING : r.irr === null ? '—' : pct(r.irr))

const BASIS_COLOR: Record<QuoteItem['basis'], string> = { 南京报价: 'blue', 参照南京折算: 'geekblue', 估算价: 'gold' }

const kv = (k: ReactNode, v: ReactNode, strong = false) => (
  <div key={String(k)} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14, padding: '6px 0', borderBottom: `1px dashed ${COLORS.border}` }}>
    <span style={{ color: COLORS.sub }}>{k}</span>
    <span style={{ fontWeight: strong ? 600 : 400, fontVariantNumeric: 'tabular-nums' }}>{v}</span>
  </div>
)

/* ---------- ① 投资构成 ---------- */

export function CompositionCard({ r }: { r: QuoteResult }) {
  const parts: { label: string; value: number | null; color: string; note?: string }[] = [
    { label: '工程费用', value: r.engineering, color: COLORS.primary },
    { label: '工程建设其他费用', value: r.other, color: '#5b8cff' },
    { label: '预备费', value: r.prep, color: '#9db7ff' },
    { label: '建设期利息', value: r.interest, color: '#f2a65a', note: '待金融组确认' },
    { label: '铺底流动资金', value: r.workingCapital, color: '#94a3b8' },
  ]
  const total = r.totalInvestment
  return (
    <Card className="hud" title={hudTitle('投资构成', 'COMPOSITION')} extra={<span style={{ color: COLORS.sub, fontSize: 13 }}>项目总投资 = 建设投资 + 建设期利息 + 铺底流动资金</span>}>
      {total !== null && (
        <div style={{ display: 'flex', height: 18, borderRadius: 9, overflow: 'hidden', marginBottom: 16 }}>
          {parts.map((p) => (
            <Tooltip key={p.label} title={`${p.label} ${yuan(p.value)} 元`}>
              <div style={{ width: `${((p.value ?? 0) / total) * 100}%`, background: p.color }} />
            </Tooltip>
          ))}
        </div>
      )}
      <Table<(typeof parts)[number]>
        size="small"
        pagination={false}
        rowKey="label"
        dataSource={[...parts, { label: '项目总投资', value: total, color: COLORS.navy }]}
        columns={[
          {
            title: '费用项目', dataIndex: 'label',
            render: (v: string, p) => (
              <span style={{ fontWeight: v === '项目总投资' ? 600 : 400 }}>
                <span style={{ display: 'inline-block', width: 10, height: 10, borderRadius: 2, background: p.color, marginRight: 8 }} />
                {v} {p.note && <Tag color="orange" style={{ marginLeft: 6 }}>{p.note}</Tag>}
              </span>
            ),
          },
          { title: '金额（元）', dataIndex: 'value', align: 'right', render: (v: number | null) => <span style={{ fontVariantNumeric: 'tabular-nums' }}>{yuan(v)}</span> },
          { title: '占总投资', align: 'right', width: 110, render: (_, p) => (total && p.value !== null ? pct(p.value / total) : '—') },
        ]}
      />
      <div style={{ color: COLORS.sub, fontSize: 13, marginTop: 10 }}>
        建设投资 {yuan(r.construction)} 元 · 工程费用含税（增值税 13%）{yuan(r.engineeringWithTax)} 元
      </div>
    </Card>
  )
}

/* ---------- ② 工程经济指标 + 现金流图 ---------- */

/** 逐年累计与折现累计净现金流（元）；参数不全时为 null */
function cashSeries(r: QuoteResult, discountRate?: number) {
  if (!r.cashflows) return null
  const cum: number[] = []
  const disc: number[] = []
  r.cashflows.forEach((v, t) => {
    cum.push((cum[t - 1] ?? 0) + v)
    disc.push((disc[t - 1] ?? 0) + (discountRate !== undefined ? v / (1 + discountRate) ** t : v))
  })
  return { cum, disc }
}

const w2 = (v: number) => +(v / 10000).toFixed(2)

/** 现金流图配置：数值横轴，动态回收标记按小数年份精确定位 */
export function cashflowChartOption(r: QuoteResult, discountRate?: number) {
  const s = cashSeries(r, discountRate)
  if (!s) return null
  const { cum, disc } = s
  const pb = r.dynamicPayback
  return {
    grid: { left: 56, right: 24, top: 36, bottom: 32 },
    legend: { top: 0, right: 0, data: ['累计净现金流', '折现累计净现金流'] },
    tooltip: { trigger: 'axis', valueFormatter: (v: number) => `${v.toFixed(2)} 万元` },
    xAxis: { type: 'value', min: -0.5, max: cum.length - 0.5, interval: 1, name: '年', axisLabel: { formatter: (v: number) => (Number.isInteger(v) ? `${v}` : '') } },
    yAxis: { type: 'value', name: '万元' },
    series: [
      { type: 'bar', name: '累计净现金流', barWidth: 22, data: cum.map((v, t) => ({ value: [t, w2(v)], itemStyle: { color: v < 0 ? CHART_COLORS.red : CHART_COLORS.green, borderRadius: 2 } })) },
      {
        type: 'line', name: '折现累计净现金流', data: disc.map((v, t) => [t, w2(v)]), symbolSize: 5, lineStyle: { color: CHART_COLORS.blue, width: 2 }, itemStyle: { color: CHART_COLORS.blue },
        markLine: pb === null ? undefined : { symbol: 'none', silent: true, lineStyle: { color: '#de7802', type: 'dashed' }, label: { formatter: `动态回收 ${pb.toFixed(2)} 年`, color: '#b26206' }, data: [{ xAxis: pb }] },
      },
    ],
  }
}

export function CashflowChart({ r, discountRate }: { r: QuoteResult; discountRate?: number }) {
  const s = cashSeries(r, discountRate)
  const option = cashflowChartOption(r, discountRate)
  if (!s || !option) return <div style={{ color: COLORS.sub, padding: 24, textAlign: 'center' }}>补充经济参数后显示 10 年现金流</div>
  const { cum, disc } = s
  const pb = r.dynamicPayback
  return (
    <EChart
      option={option}
      ariaLabel={`10 年累计现金流：第 ${cum.length - 1} 年累计 ${w2(cum[cum.length - 1]!).toFixed(2)} 万元，${pb === null ? '分析期内未完成动态回收' : `动态回收 ${pb.toFixed(2)} 年`}`}
      height={260}
      table={{ head: ['年份', '累计净现金流（万元）', '折现累计（万元）'], rows: cum.map((v, t) => [t, w2(v).toFixed(2), w2(disc[t]!).toFixed(2)]) }}
    />
  )
}

export function EconomicsCard({ r, discountRate, years }: { r: QuoteResult; discountRate?: number; years: number }) {
  return (
    <Card className="hud" title={hudTitle('工程经济指标', 'ECONOMICS')} extra={<span style={{ color: COLORS.sub, fontSize: 13 }}>税前、融资前；投资按第 0 年一次投入</span>}>
      <div className="m-stack" style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1.4fr)', gap: 24 }}>
        <div>
          {kv('年人工节省', `${yuan(r.laborSaving)} 元`)}
          {kv('年新增运行成本', `${yuan(r.running)} 元`)}
          {kv('年净收益（预期收益）', `${yuan(r.netBenefit)} 元`, true)}
          {kv('投资收益率', pct(r.roi))}
          {kv('静态投资回收期', paybackText(r, 'static', years), true)}
          {kv(`动态投资回收期（折现率 ${discountRate !== undefined ? pct(discountRate) : PENDING}）`, paybackText(r, 'dynamic', years), true)}
          {kv('净现值 NPV', `${yuan(r.npv)} 元`)}
          {kv('内部收益率 IRR', irrText(r))}
          {kv(`${years} 年累计净现金流（含期末回收）`, `${yuan(r.cumulative)} 元`)}
          <div style={{ color: COLORS.sub, fontSize: 12, marginTop: 6 }}>南京资料口径（不含期末回收）：{yuan(r.cumulativeNanjing)} 元</div>
        </div>
        <div>
          <div style={{ display: 'flex', gap: 16, fontSize: 12, color: COLORS.sub, marginBottom: 4 }}>
            <span><span style={{ display: 'inline-block', width: 10, height: 10, background: '#16a34a', marginRight: 4 }} />累计净现金流（负值为红）</span>
            <span><span style={{ display: 'inline-block', width: 14, height: 2, background: COLORS.primary, marginRight: 4, verticalAlign: 'middle' }} />累计折现净现金流</span>
          </div>
          <CashflowChart r={r} discountRate={discountRate} />
          <div style={{ color: COLORS.sub, fontSize: 12, textAlign: 'center' }}>年份（第 {years} 年含设备残值与铺底流动资金回收）</div>
        </div>
      </div>
    </Card>
  )
}

/* ---------- ③ 设备与工程量清单 ---------- */

/** 单价输入：输入数字实时生效；清空后离开输入框恢复参考价（清空期间不跳回参考价，便于重新输入） */
function PriceInput({ item, onPrice }: { item: PricedItem; onPrice(code: string, price: number | null): void }) {
  const [empty, setEmpty] = useState(false)
  return (
    <InputNumber<number>
      aria-label={`${item.name} 单价`}
      size="small"
      // 不设 min：设了的话负数在失焦时会被钳成 0（与合法的 0 分不清），这里直接忽略负数
      step={1000}
      style={{ width: 120 }}
      value={empty ? null : item.unitPrice}
      formatter={(v) => (v === undefined || v === null || `${v}` === '' ? '' : `${v}`.replace(/\B(?=(\d{3})+(?!\d))/g, ','))}
      // 返回去掉千分位的字符串，空串交给 InputNumber 判为 null（转成 Number 会变成 0）
      parser={(v) => (v ?? '').replace(/,/g, '') as unknown as number}
      onChange={(v) => {
        if (v === null || v === undefined || Number.isNaN(v)) setEmpty(true)
        else if (v < 0) setEmpty(false) // 负数不生效，失焦后显示回当前单价
        else {
          setEmpty(false)
          onPrice(item.code, v)
        }
      }}
      onBlur={() => {
        if (!empty) return
        setEmpty(false)
        onPrice(item.code, null)
      }}
    />
  )
}

export function ItemsCard(props: {
  items: PricedItem[]
  r: QuoteResult
  selectedId: string | null
  goTab(tab: TabKey, id?: string): void
  onPrice(code: string, price: number | null): void
  onResetAll(): void
}) {
  const { items, r, selectedId, goTab, onPrice, onResetAll } = props
  const adjustedCount = items.filter((x) => x.adjusted).length
  const groups = groupItems(items)

  const table = (list: PricedItem[]) => (
    <Table<PricedItem>
      size="small"
      rowKey="code"
      pagination={false}
      // 窄屏时整表横向滚动，避免名称列被挤成竖排；桌面端仍铺满容器
      scroll={{ x: 1000 }}
      dataSource={list}
      onRow={(x) => ({ style: selectedId && x.partIds.includes(selectedId) ? { background: '#eaf0ff' } : undefined })}
      columns={[
        { title: '12 位编码', dataIndex: 'code', width: 130, render: (v: string) => <code style={{ fontSize: 12, color: COLORS.sub }}>{v}</code> },
        {
          title: '名称 / 规格',
          render: (_, x) => (
            <div>
              <span style={{ fontWeight: 500 }}>{x.name}</span>
              {x.bundled && <Tooltip title="场景中未建模，实际必需"><Tag style={{ marginLeft: 6 }}>配套项</Tag></Tooltip>}
              {x.spec && <div style={{ fontSize: 12, color: COLORS.sub }}>{x.spec}</div>}
              {x.swap && <div style={{ fontSize: 12, color: COLORS.sub }}>型号在设计方案中更换</div>}
            </div>
          ),
        },
        { title: '数量', width: 90, align: 'right', render: (_, x) => `${x.qty.toLocaleString('zh-CN')} ${x.unit}` },
        { title: '单价（元）', width: 136, align: 'right', render: (_, x) => <PriceInput item={x} onPrice={onPrice} /> },
        { title: '合价（元）', width: 120, align: 'right', render: (_, x) => <b style={{ fontVariantNumeric: 'tabular-nums' }}>{yuan(x.qty * x.unitPrice)}</b> },
        {
          title: '价格依据', width: 130,
          render: (_, x) =>
            x.adjusted ? (
              <span style={{ display: 'inline-flex', alignItems: 'center', whiteSpace: 'nowrap' }}>
                <Tooltip title={`参考价 ${yuan(x.refPrice)} 元（${x.basis}）`}>
                  <Tag color="orange">已调整</Tag>
                </Tooltip>
                <Tooltip title="恢复参考价">
                  <Button type="text" size="small" aria-label="恢复参考价" icon={<UndoOutlined />} onClick={() => onPrice(x.code, null)} />
                </Tooltip>
              </span>
            ) : (
              <Tooltip title={x.basisNote}>
                <Tag color={BASIS_COLOR[x.basis]}>{x.basis}</Tag>
              </Tooltip>
            ),
        },
        {
          title: '定位', width: 110,
          render: (_, x) => {
            const id = x.partIds[0]
            if (!id || !keyDeviceById(id)) return null
            return (
              <span style={{ display: 'flex', gap: 4 }}>
                <Button size="small" onClick={() => goTab('2d', id)}>2D</Button>
                <Button size="small" onClick={() => goTab('3d', id)}>3D</Button>
              </span>
            )
          },
        },
      ]}
    />
  )

  return (
    <Card
      className="hud"
      title={hudTitle('设备与工程量清单', 'BILL OF QUANTITIES')}
      extra={
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 12, color: COLORS.sub, fontSize: 13 }}>
          {adjustedCount > 0 && (
            <Button size="small" icon={<UndoOutlined />} onClick={onResetAll}>
              全部恢复参考价
            </Button>
          )}
          <span>工程费用合计 <b style={{ color: COLORS.text }}>{yuan(r.engineering)}</b> 元（不含税）</span>
        </span>
      }
    >
      <div style={{ color: COLORS.sub, fontSize: 13, marginBottom: 12 }}>
        单价可直接修改，合价与总投资实时更新；{adjustedCount > 0 ? `已调整 ${adjustedCount} 项，` : ''}点「保存测算」后记入版本记录。
      </div>
      <Collapse
        defaultActiveKey={groups.map((g) => g.key)}
        items={groups.map((g) => ({
          key: g.key,
          label: (
            <span style={{ display: 'flex', justifyContent: 'space-between', width: '100%' }}>
              <span><code style={{ color: COLORS.sub, marginRight: 8 }}>{g.code}</code>{g.title}（{g.list.length} 项）</span>
              <span style={{ fontVariantNumeric: 'tabular-nums' }}>{yuan(g.subtotal)} 元</span>
            </span>
          ),
          children: table(g.list),
        }))}
      />
      <div style={{ display: 'flex', gap: 24, marginTop: 12, fontSize: 14 }}>
        <span>设备购置费 <b>{yuan(r.equipment)}</b> 元</span>
        <span>土建及辅助物料 <b>{yuan(r.civil)}</b> 元</span>
        <span>安装调试服务 <b>{yuan(r.service)}</b> 元</span>
      </div>
    </Card>
  )
}

/* ---------- ④⑤ 资产与损耗 ---------- */

export function AssetsCard({ r, rates }: { r: QuoteResult; rates: QuoteRates }) {
  return (
    <Card className="hud" title={hudTitle('资产与损耗', 'ASSETS')} extra={<span style={{ color: COLORS.sub, fontSize: 13 }}>折旧基数为设备购置费；直线法 {rates.deprecYears} 年、残值率 {pct(rates.residualRate)}</span>}>
      <div className="m-stack" style={{ display: 'grid', gridTemplateColumns: '1.8fr 1fr', gap: 24 }}>
        <Table<DepreciationRow>
          size="small"
          rowKey="category"
          pagination={false}
          dataSource={r.depreciation}
          columns={[
            { title: '设备类别', dataIndex: 'category', render: (v: string) => (v === '合计' ? <b>{v}</b> : v) },
            { title: '原值', align: 'right', render: (_, d) => yuan(d.original) },
            { title: '年折旧额', align: 'right', render: (_, d) => yuan(d.annual) },
            { title: `${rates.deprecYears} 年累计折旧`, align: 'right', render: (_, d) => yuan(d.accumulated) },
            { title: '残值', align: 'right', render: (_, d) => yuan(d.residual) },
          ]}
        />
        <div>
          <div style={{ fontWeight: 600, marginBottom: 6 }}>年运行成本</div>
          {kv('设备维护', `${yuan(r.maintenance)} 元/年`)}
          {kv('电费', `${yuan(r.electricity)} 元/年`)}
          {kv('软件服务', `${yuan(r.software)} 元/年`)}
          {kv('合计', `${yuan(r.running)} 元/年`, true)}
          {kv('设备年折旧', `${yuan(r.annualDepreciation)} 元/年`)}
          <div style={{ color: COLORS.sub, fontSize: 12, marginTop: 6 }}>折旧不计入年运行成本，单列供金融组参考</div>
        </div>
      </div>
    </Card>
  )
}

/* ---------- ⑥ 敏感性分析 ---------- */

export function SensitivityCard({ r }: { r: QuoteResult }) {
  return (
    <Card className="hud" title={hudTitle('敏感性分析明细', 'SENSITIVITY')} extra={<span style={{ color: COLORS.sub, fontSize: 13 }}>每种情景只调整一个因素</span>}>
      <Table<SensitivityRow>
        size="small"
        rowKey="label"
        pagination={false}
        dataSource={r.sensitivity}
        columns={[
          { title: '变动因素', dataIndex: 'label' },
          { title: '项目总投资（元）', align: 'right', render: (_, s) => yuan(s.totalInvestment) },
          { title: '年净收益（元）', align: 'right', render: (_, s) => yuan(s.netBenefit) },
          { title: '静态回收期', align: 'right', render: (_, s) => (s.netBenefit !== null && s.netBenefit <= 0 ? '无法回收' : s.staticPayback === null ? PENDING : `${s.staticPayback.toFixed(2)} 年`) },
          {
            title: '较基准', align: 'right',
            render: (_, s) => (s.deltaPayback === null ? '—' : s.deltaPayback === 0 ? '—' : <span style={{ color: s.deltaPayback < 0 ? '#16a34a' : '#dc2626' }}>{s.deltaPayback > 0 ? '+' : ''}{s.deltaPayback.toFixed(2)} 年</span>),
          },
        ]}
      />
    </Card>
  )
}

/* ---------- 计算口径（只读） ---------- */

export function RatesPanel({ rates, defaultOpen = false }: { rates: QuoteRates; defaultOpen?: boolean }) {
  const finance = <Tag color="orange">待金融组确认</Tag>
  return (
    <Collapse
      defaultActiveKey={defaultOpen ? ['rates'] : []}
      items={[
        {
          key: 'rates',
          label: '计算口径（只读，取自南京资料）',
          children: (
            <div className="m-stack" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', columnGap: 32 }}>
              {kv('价格口径', '不含税；含税 = 工程费用 × (1 + 13%)')}
              {kv('建设单位管理费 / 勘察设计费 / 工程监理费', `${pct(rates.mgmt)} / ${pct(rates.design)} / ${pct(rates.supervision)}（× 工程费用）`)}
              {kv('工程保险费', `${pct(rates.insurance)}（× 工程费用）`)}
              {kv('招投标 / 环评 / 安评 / 节能', `${yuan(rates.bidding)} / ${yuan(rates.eia)} / ${yuan(rates.safetyEval)} / ${yuan(rates.energyEval)} 元`)}
              {kv('联合试运转 / 生产准备', '0（已含于安装调试与培训）')}
              {kv('基本预备费 / 价差预备费', `${pct(rates.prepBasic)} / ${pct(rates.prepPrice)}（×（工程费用 + 其他费用））`)}
              {kv(<span>贷款比例 / 利率 / 建设期 {finance}</span>, `${pct(rates.loanRatio)} / ${pct(rates.loanRate)} / ${rates.buildYears} 年`)}
              {kv('建设期利息', '建设投资 × 贷款比例 × 利率 × 建设期 × 0.5')}
              {kv('铺底流动资金', `年运行成本 × ${pct(rates.workingCapitalRatio)}`)}
              {kv('折旧', `${rates.deprecYears} 年直线法，残值率 ${pct(rates.residualRate)}`)}
              {kv('分析期', `${rates.analysisYears} 年`)}
              {kv('增值税率', pct(rates.vat))}
            </div>
          ),
        },
      ]}
    />
  )
}
