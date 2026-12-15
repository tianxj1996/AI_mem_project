/** 图表主题（控制台配色）：与全站色值一致 */
export const CHART_COLORS = {
  blue: '#3370ff',
  cyan: '#14c0ff',
  purple: '#a17cf5',
  orange: '#ffba6b',
  green: '#2ea121',
  red: '#f54a45',
  gray: '#c3c7cd',
  text: '#1f2329',
  sub: '#646a73',
  muted: '#8f959e',
  line: '#dee0e3',
  split: '#eff0f1',
}

export const CHART_THEME = {
  color: [CHART_COLORS.blue, CHART_COLORS.cyan, CHART_COLORS.purple, CHART_COLORS.orange, CHART_COLORS.green, CHART_COLORS.gray],
  textStyle: { fontFamily: '"PingFang SC", "Microsoft YaHei", -apple-system, sans-serif', color: CHART_COLORS.sub, fontSize: 12 },
  categoryAxis: { axisLine: { lineStyle: { color: CHART_COLORS.line } }, axisTick: { show: false }, axisLabel: { color: CHART_COLORS.muted }, splitLine: { show: false } },
  valueAxis: { axisLine: { show: false }, axisTick: { show: false }, axisLabel: { color: CHART_COLORS.muted }, splitLine: { lineStyle: { color: CHART_COLORS.split } } },
  tooltip: {
    backgroundColor: '#fff',
    borderColor: CHART_COLORS.line,
    borderWidth: 1,
    textStyle: { color: CHART_COLORS.text, fontSize: 12 },
    extraCssText: 'box-shadow: 0 4px 12px rgba(31,35,41,.1); border-radius: 6px;',
  },
  legend: { textStyle: { color: CHART_COLORS.sub } },
}
