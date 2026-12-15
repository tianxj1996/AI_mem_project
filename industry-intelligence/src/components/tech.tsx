/**
 * 方案详情的导航组件：吸顶分屏导航、步骤导航，以及卡片标题。
 */
import { useRef, type ReactNode } from 'react'

export interface NavItem { key: string; label: string; icon?: ReactNode; hint?: ReactNode }

/** 切换分屏：若导航已吸顶（页面已滚过导航原位置），先滚回导航原位置，新内容从导航下方开始显示 */
function useNavJump(onChange: (key: string) => void) {
  const anchor = useRef<HTMLDivElement>(null)
  const wrap = useRef<HTMLDivElement>(null)
  const jump = (key: string) => {
    onChange(key)
    const a = anchor.current?.getBoundingClientRect()
    const w = wrap.current?.getBoundingClientRect()
    if (a && w && a.top < w.top - 1) anchor.current?.scrollIntoView?.({ block: 'start' })
  }
  return { anchor, wrap, jump }
}

/** 吸顶子导航（分屏） */
export function SubNav({ items, active, onChange, ariaLabel }: { items: NavItem[]; active: string; onChange(key: string): void; ariaLabel: string }) {
  const { anchor, wrap, jump } = useNavJump(onChange)
  return (
    <>
    <div ref={anchor} className="nav-anchor" />
    <div className="subnav-wrap" ref={wrap}>
      <div className="subnav" role="tablist" aria-label={ariaLabel}>
        {items.map((it) => (
          <button key={it.key} type="button" role="tab" aria-selected={it.key === active} className={`subnav-item${it.key === active ? ' on' : ''}`} onClick={() => jump(it.key)}>
            {it.icon}
            <span>{it.label}</span>
            {it.hint !== undefined && <span className="subnav-hint">{it.hint}</span>}
          </button>
        ))}
      </div>
    </div>
    </>
  )
}

/** 步骤导航：编号节点 + 流动连线，节点下方显示该步的关键结果 */
export function StepNav({ items, active, onChange, ariaLabel, jumpRef }: { items: NavItem[]; active: string; onChange(key: string): void; ariaLabel: string; jumpRef?: { current: ((key: string) => void) | null } }) {
  const idx = items.findIndex((i) => i.key === active)
  const { anchor, wrap, jump } = useNavJump(onChange)
  if (jumpRef) jumpRef.current = jump
  return (
    <>
    <div ref={anchor} className="nav-anchor" />
    <div className="subnav-wrap" ref={wrap}>
      <div className="stepnav" role="tablist" aria-label={ariaLabel}>
        {items.map((it, i) => (
          <div key={it.key} className="stepnav-cell">
            <button
              type="button"
              role="tab"
              aria-selected={it.key === active}
              className={`stepnav-node${it.key === active ? ' on' : i < idx ? ' done' : ''}`}
              onClick={() => jump(it.key)}
            >
              <span className="stepnav-no">{i + 1}</span>
              <span className="stepnav-text">
                <span className="stepnav-label">{it.label}</span>
                {it.hint !== undefined && <span className="stepnav-hint">{it.hint}</span>}
              </span>
            </button>
            {i < items.length - 1 && <span className={`stepnav-line${i < idx ? ' done' : ''}`} />}
          </div>
        ))}
      </div>
    </div>
    </>
  )
}

/** 浅色科技卡片标题：蓝条 + 中文标题 + 英文代号 */
export const hudTitle = (title: ReactNode, code: string) => (
  <span className="hud-title">
    <span>{title}</span>
    <span className="hud-code">{code}</span>
  </span>
)
