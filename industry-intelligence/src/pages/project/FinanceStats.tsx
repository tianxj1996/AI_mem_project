/** 融资与贷款顶部：工具条、免责提示 + 4 张指标卡（拟融资金额、综合年化成本、DSCR、融资后回收期），取代原深色驾驶舱 */
import { Alert, Button } from 'antd'
import { SolutionOutlined } from '@ant-design/icons'
import { DSCR_FLOOR, MAX_FINANCING_RATIO, type ComboResult, type FinancingResult } from '../../domain/financing'
import type { QuoteResult } from '../../domain/quote'
import { COMPANY_NAME } from '../../data/demoFinancing'
import { QUOTE_RATES } from '../../data/demoQuote'
import { paybackText } from './QuoteParts'
import { BulletBar, StatCard, StatGrid } from '../../components/StatCard'

const w = (v: number) => (v / 10000).toFixed(2)
const rate = (v: number) => {
  const s = (v * 100).toFixed(2)
  return s.endsWith('0') ? s.slice(0, -1) : s
}

export function FinanceStats({ fin, combo, r, onOpenProfile }: { fin: FinancingResult; combo: ComboResult; r: QuoteResult; onOpenProfile(): void }) {
  const { need } = fin
  const share = need.total > 0 ? need.amount / need.total : null
  const d = combo.dscr
  const dscrOk = d.worst !== null && d.worst >= DSCR_FLOOR
  const dscrTag =
    combo.status === 'fail' ? (
      <span className="tag-lite red">组合不成立</span>
    ) : d.worst === null ? undefined : (
      <span className={`tag-lite ${dscrOk ? 'green' : 'red'}`}>{dscrOk ? '达标' : '不达标'}</span>
    )
  const postDelta = combo.postPayback !== null && r.staticPayback !== null ? combo.postPayback - r.staticPayback : null
  return (
    <>
      <div className="quote-toolbar">
        <span>申请主体：{COMPANY_NAME} · 依据《制造业贷款方案 v1.4》</span>
        <span style={{ flex: 1 }} />
        <Button icon={<SolutionOutlined />} onClick={onOpenProfile}>企业条件</Button>
      </div>
      <Alert type="info" showIcon style={{ marginBottom: 16 }} title="产品利率、额度与条款为参考值，以金融机构审批为准；匹配结果用于准备融资方案，不代表获贷概率" />
      <StatGrid>
        <StatCard
          label="拟融资金额"
          value={w(need.amount)}
          unit="万元"
          sub={[<>占总投资 <b>{share === null ? '—' : `${(share * 100).toFixed(1)}%`}</b>，上限 {MAX_FINANCING_RATIO * 100}%</>]}
          visual={<BulletBar value={share} max={1} mark={MAX_FINANCING_RATIO} good={share !== null && share <= MAX_FINANCING_RATIO} />}
        />
        <StatCard
          label="综合年化成本"
          value={rate(combo.summary.effectiveAnnualCost)}
          unit="%"
          sub={[
            combo.tranches.map((t, i) => (
              <span key={t.product.id}>
                {i > 0 && ' · '}
                {t.product.name.replace(/（.*?）/g, '').split(' / ')[0]} <b>{rate(t.rate)}%</b>
              </span>
            )),
            <>利息与费用合计 <b>{w(combo.summary.totalInterest + combo.summary.totalFees)} 万元</b></>,
          ]}
        />
        <StatCard
          label="偿债覆盖率 DSCR"
          tag={dscrTag}
          value={d.worst === null ? '—' : d.worst.toFixed(2)}
          sub={[<>最低年度{d.worstYear ? `（第 ${d.worstYear} 年）` : ''}，红线 <b style={{ color: '#f54a45' }}>{DSCR_FLOOR}</b> · 平均 {d.avg === null ? '—' : d.avg.toFixed(2)}</>]}
          visual={<BulletBar value={d.worst} max={3} mark={DSCR_FLOOR} good={dscrOk && combo.status !== 'fail'} />}
        />
        <StatCard
          label="融资后回收期"
          value={combo.postPayback === null ? paybackText(r, 'static', QUOTE_RATES.analysisYears) : combo.postPayback.toFixed(2)}
          unit={combo.postPayback === null ? undefined : '年'}
          sub={[
            postDelta === null ? (r.netBenefit !== null && r.netBenefit <= 0 ? '年净收益不为正，融资后同样无法回收' : '补充经济参数后计算') : <>较不融资 <b className="up">+{postDelta.toFixed(2)} 年</b>（含建设期）</>,
            <>当前组合 <span className="tag-lite">{combo.def.name}</span></>,
          ]}
        />
      </StatGrid>
    </>
  )
}
