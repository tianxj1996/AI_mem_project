import { Button, Card, Empty, Tag } from 'antd'
import { AimOutlined, ControlOutlined } from '@ant-design/icons'
import { Plan2D } from '../../components/Plan2D'
import { KEY_DEVICES, keyDeviceById, partById, SCENE } from '../../data/devices'
import { DEMO_DESIGN } from '../../data/designMock'
import { COLORS } from '../../theme'
import { hudTitle } from '../../components/tech'
import type { DetailCtx } from './ProjectDetail'

const deg = (r: number) => Math.round((r * 180) / Math.PI)

export function Layout2DTab({ ctx }: { ctx: DetailCtx }) {
  const { selectedId, setSelectedId } = ctx
  const sel = selectedId ? keyDeviceById(selectedId) : undefined
  const part = selectedId ? partById(selectedId) : undefined
  const step = sel ? DEMO_DESIGN.steps.find((s) => s.deviceIds.includes(sel.id)) : undefined

  return (
    <div className="split-view" style={{ display: 'flex', height: 'calc(100vh - var(--nav-h) - var(--tabs-h))' }}>
      <div className="m-only mobile-hint">手机上仅供浏览，完整操作建议在电脑上进行</div>
      <div className="split-main" style={{ flex: 1, minWidth: 0, borderRight: `1px solid ${COLORS.border}` }}>
        <Plan2D parts={SCENE.parts} selectedId={selectedId} onSelect={setSelectedId} />
      </div>
      <aside className="split-side" style={{ width: 340, flex: 'none', background: '#fff', overflow: 'auto', padding: 20 }}>
        {sel && part ? (
          <>
            <div style={{ marginBottom: 6 }}>{hudTitle('已选设备', 'SELECTED')}</div>
            <div style={{ fontSize: 20, fontWeight: 600, marginBottom: 12 }}>{sel.name}</div>
            <Card size="small" style={{ marginBottom: 16 }}>
              {[
                ['设备 ID', <code key="i">{sel.id}</code>],
                ['类别', <Tag key="c">{sel.category}</Tag>],
                ['所属工序', step && step.name !== sel.process ? `${step.name} · ${sel.process}` : sel.process],
                ['位置 x, z', `${part.position[0].toFixed(2)}, ${part.position[2].toFixed(2)} m`],
                ['安装高度', `${part.position[1].toFixed(2)} m`],
                ['朝向', `${deg(part.rotationY)}°`],
                ['模型', <span key="m" style={{ color: COLORS.sub }}>{sel.model}</span>],
              ].map(([k, v]) => (
                <div key={k as string} style={{ display: 'flex', padding: '6px 0', fontSize: 14, borderBottom: `1px dashed ${COLORS.border}` }}>
                  <span style={{ color: COLORS.sub, width: 84, flex: 'none' }}>{k}</span>
                  <span>{v}</span>
                </div>
              ))}
            </Card>
            <div style={{ display: 'flex', gap: 8 }}>
              <Button type="primary" icon={<AimOutlined />} onClick={() => ctx.goTab('3d', sel.id)}>在 3D 中定位</Button>
              <Button icon={<ControlOutlined />} onClick={() => ctx.goTab('takt', sel.id)}>设置节拍</Button>
            </div>
            {step && (
              <div style={{ marginTop: 20, color: COLORS.sub, fontSize: 14, lineHeight: 1.8 }}>
                <div style={{ color: COLORS.text, fontWeight: 600, marginBottom: 4 }}>工序说明</div>
                {step.desc}
              </div>
            )}
          </>
        ) : (
          <Empty description="在平面图中点击蓝色设备查看参数" image={Empty.PRESENTED_IMAGE_SIMPLE} />
        )}
        <div style={{ marginTop: 28, marginBottom: 10 }}>{hudTitle('关键设备', 'DEVICES')}</div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {KEY_DEVICES.map((d) => (
            <Tag.CheckableTag key={d.id} checked={d.id === selectedId} onChange={() => setSelectedId(d.id)} style={{ border: `1px solid ${COLORS.border}` }}>
              {d.name}
            </Tag.CheckableTag>
          ))}
        </div>
        <div style={{ marginTop: 20, fontSize: 13, color: COLORS.sub, lineHeight: 1.7 }}>
          平面图由方案的结构化布局绘制，与 3D 场景共用同一批设备 ID。滚轮缩放，拖拽平移。设备占地为示意尺寸。
        </div>
      </aside>
    </div>
  )
}
