/**
 * 页头（控制台风格，浅色，随页面滚动）：面包屑、标题、标签、操作，一行「标签：数值」基本信息，底部插槽放步骤条等。
 */
import { Fragment, type ReactNode } from 'react'
import { Link } from 'react-router'

export interface InfoItem {
  label: string
  value: ReactNode
  /** warn 警告色（如瓶颈）；muted 弱化（如「未测算」） */
  tone?: 'warn' | 'muted'
  /** 附加小标签，如「需重算」 */
  note?: string
}

export interface PageHeaderProps {
  title: ReactNode
  breadcrumb?: { title: ReactNode; to?: string }[]
  tags?: ReactNode
  subtitle?: ReactNode
  actions?: ReactNode
  info?: InfoItem[]
  /** page：内容与 .page 同宽居中；full：左右各 24px */
  width?: 'page' | 'full'
  children?: ReactNode
}

export function PageHeader({ title, breadcrumb, tags, subtitle, actions, info, width = 'page', children }: PageHeaderProps) {
  return (
    <header className="page-header">
      <div className={`page-header-inner${width === 'page' ? ' page-w' : ''}`}>
        {breadcrumb && (
          <nav className="page-header-crumb" aria-label="面包屑">
            {breadcrumb.map((b, i) => (
              <Fragment key={i}>
                {i > 0 && <span className="sep">/</span>}
                {b.to ? <Link to={b.to}>{b.title}</Link> : <span>{b.title}</span>}
              </Fragment>
            ))}
          </nav>
        )}
        <div className="page-header-head">
          <h1 className="page-header-title">{title}</h1>
          {tags && <span className="page-header-tags">{tags}</span>}
          {actions && <div className="page-header-actions">{actions}</div>}
        </div>
        {subtitle && <p className="page-header-sub">{subtitle}</p>}
        {info && info.length > 0 && (
          <div className="page-header-info">
            {info.map((it) => (
              <span key={it.label}>
                {it.label}
                <b className={it.tone}>{it.value}</b>
                {it.note && <span className="page-header-note">{it.note}</span>}
              </span>
            ))}
          </div>
        )}
        {children && <div className="page-header-foot">{children}</div>}
      </div>
    </header>
  )
}
