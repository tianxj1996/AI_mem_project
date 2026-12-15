import { Button, Space, Spin } from 'antd'
import { AppstoreOutlined, CalculatorOutlined, PlusOutlined } from '@ant-design/icons'
import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { api, type Project } from '../services/api'
import { PageHeader } from '../components/PageHeader'
import { StatCard, StatGrid } from '../components/StatCard'
import { summarizeProject, type ProjectSummary, type StepState } from './project/projectSummary'

const STATE_TEXT: Record<StepState, string> = { done: '已完成', stale: '需重算', todo: '未做', unsaved: '未保存' }
const time = (iso: string) => new Date(iso).toLocaleString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
const int = (v: number) => v.toLocaleString('zh-CN', { maximumFractionDigits: 0 })

function ProjectCard({ p, s }: { p: Project; s: ProjectSummary }) {
  const nav = useNavigate()
  const steps: [string, StepState][] = [
    ['设计方案', s.progress.design],
    ['产出测算', s.progress.takt],
    ['投资测算', s.progress.quote],
  ]
  const num = (label: string, v: string | null) => (
    <span className="project-card-num">
      {label}
      <b className={v === null ? 'muted' : undefined}>{v ?? '未测算'}</b>
    </span>
  )
  return (
    <div className="project-card">
      <div className="project-card-main">
        <div className="project-card-title">
          <Link to={`/projects/${p.id}`}>{p.name}</Link>
          <span className="tag-lite">v{p.versions.length}</span>
          <span className="project-card-time">更新于 {time(p.updatedAt)}</span>
        </div>
        <div className="project-card-nums">
          {num('产能', s.casesPerHour === null ? null : `${int(s.casesPerHour)} 箱/h`)}
          {num('总投资', s.totalInvestment === null ? null : `${s.totalInvestment.toFixed(2)} 万元`)}
          {s.staticPayback === null ? <span className="project-card-num">静态回收期<b className={s.paybackText === '无法回收' ? 'warn' : 'muted'}>{s.paybackText}</b></span> : num('静态回收期', `${s.staticPayback.toFixed(2)} 年`)}
        </div>
        <ul className="progress-steps" aria-label="方案进度">
          {steps.map(([name, st]) => (
            <li key={name} className={st}>
              <span>{name}</span>
              <em>{STATE_TEXT[st]}</em>
            </li>
          ))}
        </ul>
      </div>
      <Space wrap>
        <Button onClick={() => nav(`/projects/${p.id}`)}>打开</Button>
        <Button icon={<AppstoreOutlined />} onClick={() => nav(`/projects/${p.id}?tab=3d`)}>3D 预览</Button>
        <Button icon={<CalculatorOutlined />} onClick={() => nav(`/projects/${p.id}?tab=takt`)}>测算</Button>
      </Space>
    </div>
  )
}

export function Projects() {
  const nav = useNavigate()
  const [list, setList] = useState<Project[] | null>(null)
  useEffect(() => void api.listProjects().then(setList), [])

  const rows = (list ?? []).map((p) => ({ p, s: summarizeProject(p) }))
  const paybacks = rows.map((r) => r.s.staticPayback).filter((v): v is number => v !== null)
  const invest = rows.map((r) => r.s.totalInvestment).filter((v): v is number => v !== null)
  const completed = rows.filter((r) => r.s.progress.takt === 'done' && r.s.progress.quote === 'done').length
  return (
    <>
      <PageHeader
        title="我的方案"
        subtitle="查看方案进度、版本与测算结果"
        actions={<Button type="primary" icon={<PlusOutlined />} onClick={() => nav('/projects/new')}>创建方案</Button>}
      />
      <div className="page" style={{ paddingTop: 20 }}>
        {!list ? (
          <div style={{ padding: 80, textAlign: 'center' }}><Spin /></div>
        ) : (
          <>
            <section aria-label="方案统计" style={{ marginBottom: 16 }}>
              <StatGrid>
                <StatCard label="方案总数" value={list.length} unit="个" />
                <StatCard label="已完成测算" value={completed} unit="个" sub={['产出测算与投资测算均已完成']} />
                <StatCard label="平均静态回收期" value={paybacks.length ? (paybacks.reduce((a, b) => a + b, 0) / paybacks.length).toFixed(2) : '—'} unit={paybacks.length ? '年' : undefined} />
                <StatCard label="总投资合计" value={invest.reduce((a, b) => a + b, 0).toFixed(2)} unit="万元" />
              </StatGrid>
            </section>
            <div style={{ display: 'grid', gap: 12 }}>
              {rows.map(({ p, s }) => <ProjectCard key={p.id} p={p} s={s} />)}
            </div>
          </>
        )}
      </div>
    </>
  )
}
