import { Badge, Button, Card, Modal, Switch, Tooltip } from 'antd'
import { AimOutlined, RedoOutlined, SettingOutlined } from '@ant-design/icons'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { OipViewer, type OipViewerStatus } from '../../oip/OipViewer'
import { PlayerControls } from '../../oip/PlayerControls'
import type { OipBridge, PlayState } from '../../oip/oipBridge'
import { applyEquipment3D } from '../../oip/robotVariant'
import { equipmentIds, resolveEquipment } from '../../data/equipmentOptions'
import { KEY_DEVICES, keyDeviceById, partById, type DeviceCategory } from '../../data/devices'
import { COLORS } from '../../theme'
import { hudTitle } from '../../components/tech'
import type { DetailCtx } from './ProjectDetail'

const deg = (r: number) => Math.round((r * 180) / Math.PI)

export function Viewer3DTab({ ctx, active }: { ctx: DetailCtx; active: boolean }) {
  const { bridge, setBridge, selectedId, setSelectedId } = ctx
  const [status, setStatus] = useState<OipViewerStatus>('loading')
  const [play, setPlay] = useState<PlayState>('stopped')
  const [editor, setEditor] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)
  // 所选型号：3D 就绪后换入机器人变体（换色、抓手、动作速度）；型号变化时重新加载内置场景再换入
  const equipKey = JSON.stringify(equipmentIds(resolveEquipment(ctx.project.quoteParams.equipment)))
  const [variant3d, setVariant3d] = useState<'skipped' | 'applied' | 'failed'>('skipped')
  // 结果经 onPrepared 回来：重新加载（恢复默认、切换编辑器、再次更换）后，旧加载的结果会被丢弃
  const prepare = useCallback((b: OipBridge) => {
    setVariant3d('skipped')
    return applyEquipment3D(b, resolveEquipment(JSON.parse(equipKey) as { robot: string; gripper: string }))
  }, [equipKey])
  const choice = resolveEquipment(ctx.project.quoteParams.equipment)

  const groups = useMemo(() => {
    const m = new Map<DeviceCategory, typeof KEY_DEVICES>()
    for (const d of KEY_DEVICES) m.set(d.category, [...(m.get(d.category) ?? []), d])
    return [...m.entries()]
  }, [])

  // 就绪后：订阅 3D 中的选中（完整编辑器模式下可点选）
  useEffect(() => {
    if (!bridge) return
    return bridge.onSelect((id) => {
      if (id && keyDeviceById(id)) setSelectedId(id)
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bridge])

  // 2D 或设备列表选中设备后，切到 3D 时定位
  useEffect(() => {
    if (active && bridge && selectedId) bridge.select(selectedId)
  }, [active, bridge, selectedId])

  const toggleEditor = (on: boolean) => {
    if (on) {
      Modal.confirm({
        title: '切换到完整编辑器？',
        content: '可在 OIP 编辑器中查看和调整设备参数。此处修改仅用于体验，不会保存到方案；可随时点「恢复默认」还原。',
        okText: '切换',
        cancelText: '取消',
        onOk: () => setEditor(true),
      })
    } else setEditor(false)
  }

  const sel = selectedId ? keyDeviceById(selectedId) : undefined
  const selPart = selectedId ? partById(selectedId) : undefined
  const ready = status === 'ready'
  const statusBadge = ready
    ? play === 'playing' ? <Badge status="processing" color="#16a34a" text="运行中" /> : play === 'paused' ? <Badge status="warning" text="已暂停" /> : <Badge status="success" text="就绪" />
    : status === 'loading' ? <Badge status="processing" text="3D 引擎加载中" /> : status === 'no-hook' ? <Badge status="warning" text="仅画面（无联动）" /> : <Badge status="error" text="未就绪" />

  return (
    <div className="split-view" style={{ display: 'flex', height: 'calc(100vh - var(--nav-h) - var(--tabs-h))' }}>
      <div className="m-only mobile-hint">手机上仅供浏览，完整操作建议在电脑上进行</div>
      {/* 关键设备列表 */}
      <aside className="split-side" style={{ width: 272, flex: 'none', background: '#fff', borderRight: `1px solid ${COLORS.border}`, overflow: 'auto', padding: '16px 0' }}>
        <div style={{ padding: '0 20px 10px' }}>{hudTitle('关键设备', 'DEVICES')}</div>
        <div style={{ padding: '0 20px 12px', fontSize: 13, color: COLORS.sub }}>点击设备在 3D 中定位</div>
        {groups.map(([cat, list]) => (
          <div key={cat} style={{ marginBottom: 8 }}>
            <div style={{ padding: '6px 20px', fontSize: 13, color: COLORS.sub, letterSpacing: 1 }}>{cat}</div>
            {list.map((d) => {
              const on = d.id === selectedId
              return (
                <div
                  key={d.id}
                  onClick={() => {
                    setSelectedId(d.id)
                    bridge?.select(d.id)
                  }}
                  style={{
                    padding: '8px 20px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 8,
                    background: on ? '#eaf0ff' : undefined, borderLeft: `3px solid ${on ? COLORS.primary : 'transparent'}`,
                    color: on ? COLORS.primary : COLORS.text, fontSize: 14,
                  }}
                >
                  <AimOutlined style={{ opacity: on ? 1 : 0.35 }} />
                  <span style={{ flex: 1 }}>{d.name}</span>
                  <code style={{ fontSize: 12, color: COLORS.sub }}>{d.id}</code>
                </div>
              )
            })}
          </div>
        ))}
      </aside>

      {/* 3D 区域 */}
      <section className="split-main" style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12, padding: '10px 16px', background: '#fff', borderBottom: `1px solid ${COLORS.border}` }}>
          <PlayerControls bridge={bridge} onPlayState={setPlay} />
          <span style={{ flex: 1 }} />
          <Tooltip title="在 OIP 完整编辑器中查看和调整设备参数（修改不保存到方案）">
            <span className="m-hide" style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14, color: COLORS.sub }}>
              <SettingOutlined /> 完整编辑器 <Switch size="small" checked={editor} onChange={toggleEditor} />
            </span>
          </Tooltip>
          <Button icon={<RedoOutlined />} onClick={() => setReloadKey((k) => k + 1)}>恢复默认</Button>
          {ready && variant3d === 'failed' && (
            <Tooltip title="价格与节拍已按所选型号计算，3D 仍显示原配外观">
              <span style={{ fontSize: 13, color: '#d46b08' }}>3D 未能体现所选型号</span>
            </Tooltip>
          )}
          <span style={{ minWidth: 120, textAlign: 'right' }}>{statusBadge}</span>
        </div>

        <div style={{ flex: 1, position: 'relative', background: '#17181c' }}>
          <OipViewer
            key={equipKey}
            mode={editor ? 'editor' : 'present'}
            reloadKey={reloadKey}
            prepare={prepare}
            onPrepared={setVariant3d}
            onBridge={(b, s) => {
              setBridge(b)
              setStatus(s)
            }}
          />

          {/* 选中设备信息 */}
          {sel && selPart && ready && (
            <Card className="m-hide" size="small" style={{ position: 'absolute', top: 16, right: 16, width: 280, boxShadow: '0 8px 24px rgba(0,0,0,.25)' }}>
              <div style={{ fontWeight: 600, fontSize: 15, marginBottom: 8 }}>{sel.name}</div>
              {[
                ['设备 ID', <code key="id">{sel.id}</code>],
                ['所属工序', sel.process],
                ['位置 x, z', `${selPart.position[0].toFixed(2)}, ${selPart.position[2].toFixed(2)} m`],
                ['朝向', `${deg(selPart.rotationY)}°`],
                ...(sel.id === 'pt_160' ? [['型号', `${choice.robot.label} · ${choice.gripper.label}`]] : []),
              ].map(([k, v]) => (
                <div key={k as string} style={{ display: 'flex', fontSize: 13, padding: '3px 0' }}>
                  <span style={{ color: COLORS.sub, width: 72 }}>{k}</span>
                  <span>{v}</span>
                </div>
              ))}
              <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                <Button size="small" onClick={() => ctx.goTab('2d', sel.id)}>在 2D 中查看</Button>
                <Button size="small" onClick={() => ctx.goTab('takt', sel.id)}>设置节拍</Button>
              </div>
            </Card>
          )}

          {!editor && (
            <div style={{ position: 'absolute', left: 16, bottom: 16, background: 'rgba(11,26,51,.78)', color: '#dbe4f5', fontSize: 13, padding: '6px 12px', borderRadius: 6 }}>
              {variant3d === 'applied' ? '动作节拍按所选型号近似播放' : '动作节拍按默认参数播放'}
            </div>
          )}
        </div>
      </section>
    </div>
  )
}
