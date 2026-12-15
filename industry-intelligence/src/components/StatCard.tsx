/** 指标卡与迷你图示（控制台风格）：大数字 + 说明 + 小图，用于投资、融资等数据密集的页面 */
import type { ReactNode } from 'react'

export interface StatCardProps {
  label: string
  tag?: ReactNode
  value: ReactNode
  unit?: string
  sub?: ReactNode[]
  visual?: ReactNode
  ariaLabel?: string
}

export function StatCard({ label, tag, value, unit, sub, visual, ariaLabel }: StatCardProps) {
  return (
    <div className="stat-card" aria-label={ariaLabel}>
      <div className="stat-card-label">
        <span>{label}</span>
        {tag}
      </div>
      <div className="stat-card-value">
        {value}
        {unit && <small>{unit}</small>}
      </div>
      {sub?.map((s, i) => (
        <div key={i} className="stat-card-sub">
          {s}
        </div>
      ))}
      {visual && <div className="stat-card-visual">{visual}</div>}
    </div>
  )
}

export function StatGrid({ children }: { children: ReactNode }) {
  return <div className="stat-grid">{children}</div>
}

/** 百分比保留两位小数，避免浮点误差 */
const pct = (v: number, max: number) => Math.round((Math.max(0, Math.min(v, max)) * 10000) / max) / 100

/** 构成条：各段按占比排列 */
export function SegmentBar({ parts }: { parts: { value: number; color: string; label: string }[] }) {
  const total = parts.reduce((s, p) => s + Math.max(0, p.value), 0) || 1
  return (
    <div className="seg-bar" role="img" aria-label={parts.map((p) => `${p.label} ${((p.value / total) * 100).toFixed(1)}%`).join('，')}>
      {parts.map((p) => (
        <i key={p.label} title={p.label} style={{ width: `${pct(p.value, total)}%`, background: p.color }} />
      ))}
    </div>
  )
}

/** 带阈值线的进度条：value 为空时只画阈值线；good 决定数值条颜色 */
export function BulletBar({ value, max, mark, good }: { value: number | null; max: number; mark: number; good: boolean }) {
  return (
    <div className="bullet">
      <div className="bullet-track" />
      {value !== null && <div className={`bullet-value${good ? '' : ' bad'}`} style={{ width: `${pct(value, max)}%` }} />}
      <div className="bullet-mark" style={{ left: `${pct(mark, max)}%` }} />
    </div>
  )
}

/** 迷你曲线：markIndex 为标记点在序列中的位置（可为小数，如回本 2.33 年） */
export function Sparkline({ points, markIndex }: { points: number[]; markIndex?: number }) {
  if (points.length < 2) return null
  const W = 200
  const H = 24
  const min = Math.min(...points, 0)
  const max = Math.max(...points, 0)
  const span = max - min || 1
  const x = (i: number) => (i / (points.length - 1)) * W
  const y = (v: number) => H - 2 - ((v - min) / span) * (H - 4)
  return (
    <svg className="sparkline" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
      <line x1={0} y1={y(0)} x2={W} y2={y(0)} stroke="#dee0e3" strokeDasharray="3 3" />
      <polyline fill="none" stroke="#3370ff" strokeWidth={2} points={points.map((v, i) => `${x(i)},${y(v)}`).join(' ')} />
      {markIndex !== undefined && <circle cx={x(markIndex)} cy={y(0)} r={3} fill="#de7802" />}
    </svg>
  )
}
