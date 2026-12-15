import { Card, Empty, Table, Tag, Timeline } from 'antd'
import { COLORS } from '../../theme'
import type { CalcRecord, QuoteRecord } from '../../services/api'
import type { DetailCtx } from './ProjectDetail'

const wan = (v: number | null) => (v === null ? '—' : `${(v / 10000).toFixed(2)} 万元`)
const years = (r: QuoteRecord, v: number | null) => (r.summary.netBenefit !== null && r.summary.netBenefit <= 0 ? '无法回收' : v === null ? '—' : `${v.toFixed(2)} 年`)
const fmt = (v: number | null) => (v === null ? '—' : v.toLocaleString('zh-CN', { maximumFractionDigits: 0 }))
const time = (iso: string) => new Date(iso).toLocaleString('zh-CN')

/** 测算时间；有说明（如更换型号）时在下方显示 */
function TimeWithNote({ at, note }: { at: string; note?: string }) {
  return (
    <div>
      {time(at)}
      {note && <div style={{ fontSize: 12, color: COLORS.sub }}>{note}</div>}
    </div>
  )
}

export function VersionsTab({ ctx }: { ctx: DetailCtx }) {
  const { project } = ctx
  const latest = project.versions[project.versions.length - 1]!.version
  const versions = [...project.versions].reverse()

  return (
    <div className="page" style={{ paddingTop: 24, maxWidth: 1100 }}>
      <p className="page-sub">
        数据关系：输入资料 → 方案版本与设备实例 → 2D/3D 预览与设备节拍 → 产出结果。修改资料会生成新的方案版本，旧版本的测算保留并标注需重算；只修改节拍不会产生新版本。
      </p>
      <Timeline
        items={versions.map((v) => {
          const calcs = project.calcs.filter((c) => c.designVersion === v.version).reverse()
          const quotes = project.quotes.filter((q) => q.designVersion === v.version).reverse()
          const isLatest = v.version === latest
          return {
            color: isLatest ? COLORS.primary : 'gray',
            content: (
              <Card
                size="small"
                style={{ marginBottom: 8 }}
                title={
                  <span>
                    方案 v{v.version} {isLatest ? <Tag color="blue">当前版本</Tag> : <Tag>历史版本</Tag>}
                    <span style={{ color: COLORS.sub, fontWeight: 400, fontSize: 13, marginLeft: 8 }}>{time(v.createdAt)} · {v.note}</span>
                  </span>
                }
              >
                <div className="m-stack" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '4px 24px', fontSize: 14, marginBottom: 12 }}>
                  <span><span style={{ color: COLORS.sub }}>图纸：</span>{v.input.drawingFile?.name ?? '未上传'}</span>
                  <span><span style={{ color: COLORS.sub }}>可用面积：</span>{v.input.area.toLocaleString()} m²</span>
                  <span><span style={{ color: COLORS.sub }}>垛型：</span>{v.input.pattern}</span>
                  <span style={{ gridColumn: '1 / -1' }}><span style={{ color: COLORS.sub }}>来料 / 出站：</span>{v.input.infeedLocation}；{v.input.outfeedLocation}</span>
                </div>
                {calcs.length ? (
                  <Table<CalcRecord>
                    size="small"
                    rowKey="id"
                    pagination={false}
                    dataSource={calcs}
                    columns={[
                      { title: '测算时间', dataIndex: 'at', render: (at: string, r: { note?: string }) => <TimeWithNote at={at} note={r.note} /> },
                      { title: '理论产能', render: (_, c) => `${fmt(c.result.casesPerHour)} 箱/h` },
                      { title: '预计班产', render: (_, c) => `${fmt(c.result.casesPerShift)} 箱/班` },
                      { title: '瓶颈', render: (_, c) => c.result.stages.filter((s) => s.isBottleneck).map((s) => s.label).join('、') || '—' },
                      { title: '', width: 90, render: () => (isLatest ? null : <Tag color="orange">需重算</Tag>) },
                    ]}
                  />
                ) : (
                  <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="该版本暂无测算记录" style={{ margin: 0 }} />
                )}
                {quotes.length > 0 && (
                  <>
                    <div style={{ fontWeight: 600, fontSize: 14, margin: '14px 0 6px' }}>报价测算</div>
                    <Table<QuoteRecord>
                      size="small"
                      rowKey="id"
                      pagination={false}
                      dataSource={quotes}
                      columns={[
                        { title: '测算时间', dataIndex: 'at', render: (at: string, r: { note?: string }) => <TimeWithNote at={at} note={r.note} /> },
                        { title: '项目总投资', render: (_, q) => wan(q.summary.totalInvestment) },
                        { title: '年净收益', render: (_, q) => wan(q.summary.netBenefit) },
                        { title: '静态回收期', render: (_, q) => years(q, q.summary.staticPayback) },
                        { title: '动态回收期', render: (_, q) => years(q, q.summary.dynamicPayback) },
                        { title: '替代人数', render: (_, q) => (q.replaced === null ? '—' : `${q.replaced} 人`) },
                      ]}
                    />
                  </>
                )}
              </Card>
            ),
          }
        })}
      />
    </div>
  )
}
