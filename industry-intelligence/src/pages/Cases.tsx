import { Card, Col, Row, Tag } from 'antd'
import { EnvironmentOutlined, ExpandOutlined } from '@ant-design/icons'
import { Link } from 'react-router'
import { CASES, type DemoCase } from '../data/cases'
import { COLORS } from '../theme'
import { PageHeader } from '../components/PageHeader'

export function CaseCard({ c }: { c: DemoCase }) {
  return (
    <Link to={`/cases/${c.id}`}>
      <Card
        hoverable
        style={{ height: '100%', overflow: 'hidden' }}
        styles={{ body: { padding: 20 } }}
        cover={
          <div style={{ position: 'relative', height: 190, background: '#f5f6f7', overflow: 'hidden', borderBottom: `1px solid ${COLORS.border}` }}>
            <img src={c.cover} alt={c.title} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
          </div>
        }
      >
        <div style={{ fontSize: 16, fontWeight: 600, marginBottom: 6, color: COLORS.text }}>{c.title}</div>
        <div style={{ color: COLORS.sub, fontSize: 14, display: 'flex', gap: 16, marginBottom: 10 }}>
          <span><EnvironmentOutlined /> {c.warehouse}</span>
        </div>
        <div style={{ color: COLORS.sub, fontSize: 14, display: 'flex', gap: 16, marginBottom: 12 }}>
          <span><ExpandOutlined /> 参考面积 {c.areaM2.toLocaleString()} m²</span>
          <span style={{ color: COLORS.primary }}>{c.capacity}</span>
        </div>
        {/* antd 6 的 Tag 没有默认外边距，用 gap 隔开 */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {c.tags.map((t) => <Tag key={t} color="blue" variant="filled" style={{ marginInlineEnd: 0 }}>{t}</Tag>)}
        </div>
      </Card>
    </Link>
  )
}

export function Cases() {
  return (
    <>
    <PageHeader
      title="案例库"
      subtitle="一期聚焦物流仓库末端的固定式箱件码垛，覆盖整层抓取、单箱码垛与多路线车间方案。"
      info={[
        { label: '案例', value: `${CASES.length} 个` },
        { label: '含 3D 运行', value: `${CASES.filter((c) => c.hasOip).length} 个` },
        { label: '仿真实测', value: `${CASES.filter((c) => c.tags.includes('仿真实测产出')).length} 个` },
      ]}
    />
    <div className="page" style={{ paddingTop: 24 }}>
      <Row gutter={[24, 24]}>
        {CASES.map((c) => (
          <Col xs={24} md={8} key={c.id}><CaseCard c={c} /></Col>
        ))}
      </Row>
    </div>
    </>
  )
}
