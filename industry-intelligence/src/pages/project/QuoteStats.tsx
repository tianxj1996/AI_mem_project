/** 投资与报价顶部：工具条 + 4 张指标卡（总投资、静态回收期、年净收益、IRR / NPV），取代原深色驾驶舱 */
import { Button } from 'antd'
import { ControlOutlined, SaveOutlined } from '@ant-design/icons'
import type { ReactNode } from 'react'
import type { QuoteResult } from '../../domain/quote'
import { SegmentBar, Sparkline, StatCard, StatGrid } from '../../components/StatCard'
import { irrText, paybackText, pct, wan } from './QuoteParts'
import { compositionParts, cumulative } from './QuoteVisuals'

interface Saved {
  totalInvestment: number | null
  netBenefit: number | null
  staticPayback: number | null
}

/** 「较上次保存」：变化小于 0.005 时不显示；good 决定颜色 */
function delta(cur: number | null, old: number | null | undefined, goodWhenUp: boolean, unit: string, scale: number): ReactNode {
  if (cur === null || old === null || old === undefined || Math.abs(cur - old) / scale < 0.005) return null
  const up = cur > old
  return (
    <>
      较上次保存 <span className={up === goodWhenUp ? 'ok' : 'up'}>{up ? '▲' : '▼'} {(Math.abs(cur - old) / scale).toFixed(2)} {unit}</span>
    </>
  )
}

/** 「2.33 年」拆成数字与单位；「无法回收」「待填写」等原样显示 */
const splitYears = (t: string): [string, string | undefined] => (t.endsWith(' 年') ? [t.slice(0, -2), '年'] : [t, undefined])
const splitPct = (t: string): [string, string | undefined] => (t.endsWith('%') ? [t.slice(0, -1), '%'] : [t, undefined])

export function QuoteStats({ r, prev, years, dirty, savedText, onOpenParams, onSave, saving }: { r: QuoteResult; prev?: Saved; years: number; dirty: boolean; savedText: string; onOpenParams(): void; onSave(): void; saving: boolean }) {
  const total = r.totalInvestment
  const [pbValue, pbUnit] = splitYears(paybackText(r, 'static', years))
  const [irrValue, irrUnit] = splitPct(irrText(r))
  const cum = cumulative(r)
  const runCost = r.running
  const feasible = r.npv === null ? null : r.npv > 0
  return (
    <>
      <div className="quote-toolbar">
        <span>测算口径：参考价 · 待询价 · 不含税。单价参照南京项目《物料报价清单》折算</span>
        {dirty ? <span className="tag-lite orange">参数已修改，尚未保存</span> : <span className="quote-toolbar-saved">{savedText}</span>}
        {dirty && <Button size="small" type="primary" icon={<SaveOutlined />} loading={saving} onClick={onSave}>保存测算</Button>}
        <span style={{ flex: 1 }} />
        <Button icon={<ControlOutlined />} onClick={onOpenParams}>调整参数</Button>
      </div>
      <StatGrid>
        <StatCard
          label="项目总投资"
          value={wan(total)}
          unit={total === null ? undefined : '万元'}
          sub={[
            total ? <>设备费 <b>{(r.equipment / 10000).toFixed(2)} 万</b>，占 {pct(r.equipment / total)}</> : '补充经济参数后计算',
            delta(total, prev?.totalInvestment, false, '万', 10000),
          ].filter(Boolean)}
          visual={total ? <SegmentBar parts={compositionParts(r)} /> : undefined}
        />
        <StatCard
          label="静态回收期"
          tag={r.staticPayback !== null && r.staticPayback <= years && <span className="tag-lite green">{years} 年内回本</span>}
          value={pbValue}
          unit={pbUnit}
          sub={[<>动态回收期 <b>{paybackText(r, 'dynamic', years)}</b></>, delta(r.staticPayback, prev?.staticPayback, false, '年', 1)].filter(Boolean)}
          visual={cum && <Sparkline points={cum} markIndex={r.staticPayback ?? undefined} />}
        />
        <StatCard
          label="年净收益"
          value={wan(r.netBenefit)}
          unit={r.netBenefit === null ? undefined : '万元'}
          sub={[
            r.laborSaving !== null && runCost !== null ? <>节省人工 <b className="ok">+{wan(r.laborSaving)} 万</b> · 运行成本 <b className="up">−{wan(runCost)} 万</b></> : '补充经济参数后计算',
            delta(r.netBenefit, prev?.netBenefit, true, '万', 10000),
          ].filter(Boolean)}
          visual={
            r.laborSaving !== null && runCost !== null && r.laborSaving > 0 ? (
              <SegmentBar parts={[{ label: '年净收益', value: Math.max(0, r.netBenefit ?? 0), color: '#2ea121' }, { label: '运行成本', value: runCost, color: '#ffba6b' }]} />
            ) : undefined
          }
        />
        <StatCard
          label="内部收益率 IRR"
          tag={feasible === null ? undefined : <span className={`tag-lite ${feasible ? 'green' : 'red'}`}>{feasible ? '可行' : '不可行'}</span>}
          value={irrValue}
          unit={irrUnit}
          sub={[<>净现值 NPV <b>{wan(r.npv)}{r.npv === null ? '' : ' 万元'}</b></>, <>投资收益率 <b>{pct(r.roi)}</b></>]}
        />
      </StatGrid>
    </>
  )
}
