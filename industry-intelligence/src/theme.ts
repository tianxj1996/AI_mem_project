import type { ThemeConfig } from 'antd'

/** 门户视觉：浅色为主、深蓝顶栏、工业蓝主色、橙色只用于瓶颈与提醒；字号比默认大一号便于投屏 */
export const COLORS = {
  primary: '#3370ff',
  navy: '#0b1a33',
  navy2: '#132a52',
  accent: '#f26b1d',
  bg: '#f5f6f7',
  border: '#dee0e3',
  text: '#1f2329',
  sub: '#646a73',
}

export const theme: ThemeConfig = {
  token: {
    colorPrimary: COLORS.primary,
    colorWarning: COLORS.accent,
    colorText: COLORS.text,
    colorTextSecondary: COLORS.sub,
    colorBorderSecondary: COLORS.border,
    colorBgLayout: COLORS.bg,
    borderRadius: 6,
    fontSize: 14,
    fontFamily: '"PingFang SC", "Microsoft YaHei", "Hiragino Sans GB", -apple-system, "Segoe UI", sans-serif',
  },
  components: {
    Layout: { headerBg: '#fff', headerHeight: 56, headerPadding: '0 24px', bodyBg: COLORS.bg },
    Card: { headerFontSize: 15, borderRadiusLG: 8 },
    Tabs: { titleFontSize: 14 },
    Menu: { itemColor: COLORS.sub, horizontalItemSelectedColor: COLORS.primary, itemHoverColor: COLORS.text },
  },
}
