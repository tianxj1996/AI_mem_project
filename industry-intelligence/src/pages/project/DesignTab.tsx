import { Button, Card, Col, Collapse, Row, Steps, Table, Tag, Tooltip } from 'antd'
import { CheckCircleOutlined, EditOutlined, ExclamationCircleOutlined, SwapOutlined } from '@ant-design/icons'
import { useMemo, useState } from 'react'
import { payloadCheck, resolveEquipment, type SwapKind } from '../../data/equipmentOptions'
import { SwapModal } from './SwapModal'
import { DEMO_DESIGN } from '../../data/designMock'
import { KEY_DEVICES } from '../../data/devices'
import { DEFAULT_QUOTE_PARAMS } from '../../data/demoQuote'
import { buildEquipmentRows, groupItems, type EquipmentRow } from './equipmentRows'
import { yuan } from './QuoteParts'
import { COLORS } from '../../theme'
import { hudTitle } from '../../components/tech'
import type { DetailCtx } from './ProjectDetail'

export function DesignTab({ ctx }: { ctx: DetailCtx }) {
  const input = ctx.project.versions[ctx.project.versions.length - 1]!.input
  return (
    <div className="page" style={{ paddingTop: 24 }}>
      <Row gutter={[20, 16]}>
        <Col xs={24} md={16}>
          <Card title={hudTitle('方案概要', 'OVERVIEW')} style={{ marginBottom: 20 }}>
            <p style={{ lineHeight: 1.9, margin: 0 }}>{DEMO_DESIGN.summary(input.area)}</p>
          </Card>
          <Card title={hudTitle('工艺步骤与物料流向', 'PROCESS')} style={{ marginBottom: 20 }}>
            <Steps
              orientation="vertical"
              size="small"
              current={DEMO_DESIGN.steps.length}
              items={DEMO_DESIGN.steps.map((s) => ({
                title: <span style={{ fontWeight: 600 }}>{s.name}</span>,
                content: (
                  <div style={{ paddingBottom: 6 }}>
                    <div style={{ color: COLORS.sub, marginBottom: 6 }}>{s.desc}</div>
                    {s.deviceIds.map((id) => (
                      <Tag key={id} color="blue" style={{ cursor: 'pointer' }} onClick={() => ctx.goTab('2d', id)}>
                        {KEY_DEVICES.find((d) => d.id === id)?.name} · {id}
                      </Tag>
                    ))}
                  </div>
                ),
              }))}
            />
          </Card>
        </Col>
        <Col xs={24} md={8}>
          <Card title={hudTitle('输入资料（当前版本）', 'INPUTS')} size="small" style={{ marginBottom: 20 }}>
            {[
              ['图纸', input.drawingFile?.name ?? '未上传'],
              ['可用面积', `${input.area.toLocaleString()} m²`],
              ['比例', input.scale ?? '未提供'],
              ['来料', input.infeedLocation],
              ['出站', input.outfeedLocation],
              ['箱件', `${input.caseSize}，${input.caseWeightKg ?? '-'} kg`],
              ['托盘', input.palletSize],
              ['垛型', input.pattern],
              ['抓取', input.gripper],
            ].map(([k, v]) => (
              <div key={k} style={{ display: 'flex', gap: 12, padding: '6px 0', borderBottom: `1px dashed ${COLORS.border}`, fontSize: 14 }}>
                <span style={{ color: COLORS.sub, width: 64, flex: 'none' }}>{k}</span>
                <span>{v}</span>
              </div>
            ))}
          </Card>
          <Card title={hudTitle('布局依据', 'RATIONALE')} size="small" style={{ marginBottom: 20 }}>
            {DEMO_DESIGN.basis.map((b) => (
              <div key={b} style={{ display: 'flex', gap: 8, padding: '5px 0', fontSize: 14 }}>
                <CheckCircleOutlined style={{ color: '#16a34a', marginTop: 4 }} />
                <span>{b}</span>
              </div>
            ))}
          </Card>
          <Card title={hudTitle('待确认项', 'TO CONFIRM')} size="small">
            {DEMO_DESIGN.pending.map((b) => (
              <div key={b} style={{ display: 'flex', gap: 8, padding: '5px 0', fontSize: 14 }}>
                <ExclamationCircleOutlined style={{ color: COLORS.accent, marginTop: 4 }} />
                <span>{b}</span>
              </div>
            ))}
          </Card>
        </Col>
      </Row>
      <EquipmentCard ctx={ctx} />
    </div>
  )
}

/** 设备清单：与「投资与报价」的报价清单一一对应，只读；单价在投资与报价里调整 */
function EquipmentCard({ ctx }: { ctx: DetailCtx }) {
  const { quoteDraft } = ctx
  const saved = ctx.project.quoteParams
  const [swapKind, setSwapKind] = useState<SwapKind | null>(null)
  const input = ctx.project.versions[ctx.project.versions.length - 1]!.input
  // 当前组合的负载校验（箱数取已保存节拍，箱重取当前版本输入），与保存接口同源
  const payload = payloadCheck(resolveEquipment(saved.equipment), ctx.project.takt.casesPerCycle, input.caseWeightKg)
  // 调整情况与页头同源：优先用投资与报价里未保存的草稿
  const rows = useMemo(() => buildEquipmentRows(quoteDraft ?? { ...DEFAULT_QUOTE_PARAMS, ...saved }), [quoteDraft, saved])
  const rowByCode = new Map(rows.map((r) => [r.item.code, r]))
  const groups = groupItems(rows.map((r) => r.item), (i) => i.refPrice)
  const refTotal = groups.reduce((s, g) => s + g.subtotal, 0)
  const adjustedCount = rows.filter((r) => r.item.adjusted).length
  const goAdjust = () => {
    ctx.setQuoteView?.('items')
    ctx.goTab('quote')
  }

  const table = (list: EquipmentRow[]) => (
    <Table<EquipmentRow>
      size="small"
      rowKey={(r) => r.item.code}
      pagination={false}
      // 窄屏时整表横向滚动，避免名称列被挤成竖排；桌面端仍铺满容器
      scroll={{ x: 1040 }}
      dataSource={list}
      onRow={(r) => (r.keyDeviceId ? { onClick: () => ctx.goTab('2d', r.keyDeviceId!), style: { cursor: 'pointer' } } : {})}
      columns={[
        {
          title: '名称',
          render: (_, r) => (
            <div>
              <Tooltip title={r.modelHint}>
                <span style={{ fontWeight: 500, borderBottom: `1px dashed ${COLORS.border}` }}>{r.item.name}</span>
              </Tooltip>
              {r.item.bundled && <Tag style={{ marginLeft: 6 }}>配套项</Tag>}
              {r.item.swap && (
                <>
                  <Tag color={r.item.swap.original ? undefined : 'blue'} style={{ marginLeft: 6 }}>{r.item.swap.original ? '原配' : '已更换'}</Tag>
                  {r.item.swap.kind === 'robot' && !payload.ok && (
                    <Tooltip title={`负载不足：需 ${payload.neededKg} kg，额定 ${payload.ratedKg} kg`}>
                      <Tag color="red">负载不足</Tag>
                    </Tooltip>
                  )}
                  <Button
                    size="small"
                    type="link"
                    icon={<SwapOutlined />}
                    aria-label={`更换${r.item.name}`}
                    style={{ paddingInline: 4 }}
                    onClick={(e) => {
                      e.stopPropagation()
                      setSwapKind(r.item.swap!.kind)
                    }}
                  >
                    更换
                  </Button>
                </>
              )}
              {r.item.spec && <div style={{ fontSize: 12, color: COLORS.sub }}>{r.item.spec}</div>}
            </div>
          ),
        },
        { title: '设备 ID', width: 160, render: (_, r) => (r.deviceIds === '—' ? '—' : <code style={{ whiteSpace: 'nowrap' }}>{r.deviceIds}</code>) },
        { title: '所属工序', width: 120, render: (_, r) => r.process },
        { title: '位置 x, z (m)', width: 130, render: (_, r) => r.position ?? '—' },
        { title: '朝向', width: 70, render: (_, r) => r.rotation ?? '—' },
        { title: '数量', width: 90, align: 'right', render: (_, r) => `${r.item.qty.toLocaleString('zh-CN')} ${r.item.unit}` },
        {
          title: '参考单价（元）', width: 150, align: 'right',
          render: (_, r) => (
            <span style={{ whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
              {r.item.adjusted && (
                <Tooltip title={`投资与报价中为 ${yuan(r.item.unitPrice)} 元`}>
                  <Tag color="orange" style={{ marginInlineEnd: 6 }}>已调整</Tag>
                </Tooltip>
              )}
              {yuan(r.item.refPrice)}
            </span>
          ),
        },
        { title: '参考合价（元）', width: 120, align: 'right', render: (_, r) => <span style={{ fontVariantNumeric: 'tabular-nums' }}>{yuan(r.item.qty * r.item.refPrice)}</span> },
      ]}
    />
  )

  return (
    <Card
      title={hudTitle('设备清单', 'EQUIPMENT')}
      extra={<span style={{ color: COLORS.sub, fontSize: 13 }}>共 {rows.length} 项，与「投资与报价」的设备清单一一对应；设备 ID 与 2D / 3D 视图一致</span>}
    >
      <Collapse
        defaultActiveKey={groups.map((g) => g.key)}
        items={groups.map((g) => ({
          key: g.key,
          label: (
            <span style={{ display: 'flex', justifyContent: 'space-between', width: '100%', gap: 12 }}>
              <span><code style={{ color: COLORS.sub, marginRight: 8 }}>{g.code}</code>{g.title}（{g.list.length} 项）</span>
              <span style={{ fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>{yuan(g.subtotal)} 元</span>
            </span>
          ),
          children: table(g.list.map((i) => rowByCode.get(i.code)!)),
        }))}
      />
      <div className="m-wrap" style={{ display: 'flex', alignItems: 'center', gap: 16, marginTop: 12, fontSize: 14 }}>
        <span>参考价合计 <b style={{ fontVariantNumeric: 'tabular-nums' }}>{yuan(refTotal)}</b> 元（不含税）</span>
        <span style={{ color: COLORS.sub, fontSize: 13 }}>
          价格为参考价{adjustedCount > 0 ? `，其中 ${adjustedCount} 项已在投资与报价中调整` : ''}；调整单价请到「投资与报价 → 设备清单」
        </span>
        <span style={{ flex: 1 }} />
        <Button icon={<EditOutlined />} onClick={goAdjust}>去调整单价</Button>
      </div>
      {swapKind && <SwapModal ctx={ctx} kind={swapKind} open onClose={() => setSwapKind(null)} />}
    </Card>
  )
}
