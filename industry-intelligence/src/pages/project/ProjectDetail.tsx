import { Button, Spin, Tabs, Empty } from 'antd'
import { EditOutlined } from '@ant-design/icons'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router'
import { api, type Project } from '../../services/api'
import type { OipBridge } from '../../oip/oipBridge'
import { PageHeader } from '../../components/PageHeader'
import { summarizeProject, summaryStats } from './projectSummary'
import { DesignTab } from './DesignTab'
import { Viewer3DTab } from './Viewer3DTab'
import { Layout2DTab } from './Layout2DTab'
import { TaktTab } from './TaktTab'
import { QuoteTab } from './QuoteTab'
import { FinanceTab } from './FinanceTab'
import type { QuoteParams } from '../../domain/quote'
import type { EnterpriseProfile } from '../../domain/financing'
import { DEFAULT_PROFILE } from '../../data/demoFinancing'
import { VersionsTab } from './VersionsTab'

export type TabKey = 'design' | '2d' | '3d' | 'takt' | 'quote' | 'finance' | 'versions'
/** 已访问但不是当前的页签：保留在 DOM 里（3D iframe 不重载），不占高度、不可见 */
const HIDDEN_PANE = { position: 'absolute', top: 0, left: 0, right: 0, height: 0, overflow: 'hidden', visibility: 'hidden', pointerEvents: 'none' } as const

/** 更新时间精确到分钟：2026-11-20 18:20 */
const minuteText = (iso: string) => {
  const d = new Date(iso)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
}
const TABS: { key: TabKey; label: string }[] = [
  { key: 'design', label: '设计方案' },
  { key: '2d', label: '2D 布局' },
  { key: '3d', label: '3D 预览' },
  { key: 'takt', label: '节拍与产出' },
  { key: 'quote', label: '投资与报价' },
  { key: 'finance', label: '融资与贷款' },
  { key: 'versions', label: '版本记录' },
]

export interface DetailCtx {
  project: Project
  setProject(p: Project): void
  selectedId: string | null
  setSelectedId(id: string | null): void
  bridge: OipBridge | null
  setBridge(b: OipBridge | null): void
  goTab(tab: TabKey, deviceId?: string): void
  /** 投资与报价页签当前的经济参数（含未保存的修改），融资与贷款页签据此测算 */
  quoteDraft?: QuoteParams
  setQuoteDraft?(params: QuoteParams): void
  /** 融资与贷款页签的企业条件，切换页签时保留；投资与报价的融资入口也按它匹配 */
  financeProfile?: EnterpriseProfile
  setFinanceProfile?(profile: EnterpriseProfile): void
  /** 投资与报价页签当前分屏；其他页签可据此直接打开「设备清单」 */
  quoteView?: string
  setQuoteView?(view: string): void
}

export function ProjectDetail() {
  const { id = '' } = useParams()
  const nav = useNavigate()
  const [sp, setSp] = useSearchParams()
  const tab = (TABS.some((t) => t.key === sp.get('tab')) ? sp.get('tab') : 'design') as TabKey
  const [project, setProject] = useState<Project | null | undefined>(undefined)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [bridge, setBridge] = useState<OipBridge | null>(null)
  const [quoteDraft, setQuoteDraft] = useState<QuoteParams | undefined>(undefined)
  const [financeProfile, setFinanceProfile] = useState<EnterpriseProfile>(DEFAULT_PROFILE)
  const [quoteView, setQuoteView] = useState('overview')
  // 页签首次进入才渲染，之后只隐藏不卸载（3D iframe 只加载一次）
  const [visited, setVisited] = useState<Set<TabKey>>(() => new Set([tab]))

  useEffect(() => {
    void api.getProject(id).then(setProject)
    setQuoteDraft(undefined)
  }, [id])

  useEffect(() => {
    setVisited((v) => (v.has(tab) ? v : new Set(v).add(tab)))
  }, [tab])

  // 2D / 3D 的画布会截走滚轮：进入这两个页签时把页头滚走，让画布完整可见。
  // 目标按页头（不吸顶）底边计算；本次渲染已把新页签挂上（见 shown），滚动终点不会被截短。
  const headRef = useRef<HTMLDivElement>(null)
  const ready = !!project
  useEffect(() => {
    if (!ready || (tab !== '2d' && tab !== '3d') || !headRef.current) return
    const navH = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--nav-h')) || 48
    const top = headRef.current.getBoundingClientRect().bottom + window.scrollY - navH
    window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' })
  }, [tab, ready])

  if (project === undefined) return <div style={{ padding: 80, textAlign: 'center' }}><Spin size="large" /></div>
  if (project === null) return <div className="page"><Empty description="方案不存在或已被删除" /></div>

  const current = project.versions[project.versions.length - 1]!
  // 当前页签在本次渲染就挂上（visited 由 effect 更新，要晚一轮）
  const shown = visited.has(tab) ? visited : new Set(visited).add(tab)
  const ctx: DetailCtx = {
    project, setProject, selectedId, setSelectedId, bridge, setBridge,
    quoteDraft, setQuoteDraft, financeProfile, setFinanceProfile, quoteView, setQuoteView,
    goTab(next, deviceId) {
      if (deviceId) setSelectedId(deviceId)
      // 切换页签只改地址参数，不重置滚动位置（2D / 3D 的定位由下方的 effect 负责）
      setSp((p) => { p.set('tab', next); return p }, { replace: true, preventScrollReset: true })
    },
  }

  const panes: Record<TabKey, ReactNode> = {
    design: <DesignTab ctx={ctx} />,
    '2d': <Layout2DTab ctx={ctx} />,
    '3d': <Viewer3DTab ctx={ctx} active={tab === '3d'} />,
    takt: <TaktTab ctx={ctx} />,
    quote: <QuoteTab ctx={ctx} active={tab === 'quote'} />,
    finance: <FinanceTab ctx={ctx} active={tab === 'finance'} />,
    versions: <VersionsTab ctx={ctx} />,
  }

  return (
    <div>
      <div className="detail-head" ref={headRef}>
      <PageHeader
        width="full"
        breadcrumb={[{ title: '我的方案', to: '/projects' }, { title: project.name }]}
        title={project.name}
        tags={
          <>
            <span className="tag-lite">方案 v{current.version}</span>
            <span className="tag-lite purple">AI 设计结果</span>
          </>
        }
        info={[{ label: '更新时间', value: minuteText(project.updatedAt) }, ...summaryStats(summarizeProject(project, quoteDraft))]}
        actions={<Button icon={<EditOutlined />} onClick={() => nav(`/projects/new?from=${project.id}`)}>修改资料重新生成</Button>}
      />
      </div>
      <div className="sticky-tabs">
        <Tabs activeKey={tab} items={TABS.map((t) => ({ key: t.key, label: t.label }))} onChange={(k) => ctx.goTab(k as TabKey)} />
      </div>
      <div style={{ position: 'relative' }}>
        {TABS.filter((t) => shown.has(t.key)).map((t) => (
          <div key={t.key} style={t.key === tab ? undefined : HIDDEN_PANE}>
            {panes[t.key]}
          </div>
        ))}
      </div>
    </div>
  )
}
