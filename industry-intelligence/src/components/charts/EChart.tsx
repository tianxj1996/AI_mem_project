/**
 * ECharts 图表容器：懒加载、SVG 渲染、随容器尺寸变化。
 * aria-label 用一句话写出关键数值；table 渲染为读屏数据表（关键数字因此也在页面文字里）。
 */
import { useEffect, useRef } from 'react'
import { loadECharts, type ChartInstance } from './loadECharts'
import { CHART_THEME } from './theme'

export interface ChartTable {
  head: string[]
  rows: (string | number)[][]
}

export function EChart({ option, ariaLabel, height, table }: { option: unknown; ariaLabel: string; height: number; table?: ChartTable }) {
  const el = useRef<HTMLDivElement>(null)
  const chart = useRef<ChartInstance | null>(null)
  const latest = useRef(option)
  latest.current = option

  useEffect(() => {
    let disposed = false
    const node = el.current
    if (!node) return
    // 藏在未显示的分屏里时宽度为 0：等显示出来（尺寸变化）再初始化，避免 ECharts 按 0 尺寸绘制
    const tryInit = () => {
      if (disposed || chart.current || node.clientWidth === 0) return
      void loadECharts().then((ec) => {
        if (disposed || chart.current) return
        const c = ec.init(node, CHART_THEME, { renderer: 'svg' })
        chart.current = c
        c.setOption(latest.current, true)
      })
    }
    const ro = new ResizeObserver(() => {
      if (chart.current) chart.current.resize()
      else tryInit()
    })
    ro.observe(node)
    tryInit()
    return () => {
      disposed = true
      ro.disconnect()
      chart.current?.dispose()
      chart.current = null
    }
  }, [])

  useEffect(() => {
    chart.current?.setOption(option, true)
  }, [option])

  return (
    <div className="echart">
      <div ref={el} role="img" aria-label={ariaLabel} style={{ height }} />
      {/* 表格元素不受 1px 宽度约束，读屏表格包在隐藏容器里，避免撑宽页面 */}
      {table && (
        <div className="sr-only">
        <table>
          <caption>{ariaLabel}</caption>
          <thead>
            <tr>{table.head.map((h) => <th key={h}>{h}</th>)}</tr>
          </thead>
          <tbody>
            {table.rows.map((r, i) => (
              <tr key={i}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>
            ))}
          </tbody>
        </table>
        </div>
      )}
    </div>
  )
}
