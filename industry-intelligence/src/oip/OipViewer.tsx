import { useEffect, useRef, useState } from 'react'
import { Button, Card, Spin } from 'antd'
import { InfoCircleOutlined, RedoOutlined, WarningOutlined } from '@ant-design/icons'
import { createOipBridge, OIP_LANGUAGE_KEY, type OipBridge, type OipStatus } from './oipBridge'

export type OipViewerStatus = OipStatus | 'loading'

export function oipSrc(mode: 'present' | 'editor'): string {
  return `/app/?scene=demo&hook${mode === 'present' ? '&present=1' : ''}`
}

const FAIL_TEXT: Partial<Record<OipStatus, { title: string; body: string }>> = {
  unreachable: {
    title: '3D 引擎未启动',
    body: '未连接到本地 OIP 服务。请在门户目录执行 npm run dev（会同时启动 OIP 与门户），启动后点「重试」。',
  },
  timeout: {
    title: '3D 引擎加载超时',
    body: 'OIP 服务已连接，但场景在 2 分钟内未加载完成。可点「重试」重新加载，或检查 OIP 终端输出。',
  },
}

/**
 * 同源 iframe 加载 OIP 码垛 Demo；就绪后通过 onBridge 交出控制桥。
 * 加载中与失败时由本组件覆盖遮罩与说明，任何页面都不会露出空白或报错的 iframe。
 */
export function OipViewer<P = void>(props: {
  mode: 'present' | 'editor'
  reloadKey?: number
  /** 外部场景与 PLC 程序：就绪后先换入（bridge.loadScene，镜头框选 focusIds），再交出控制桥；引用需稳定 */
  scene?: { scene: unknown; program: string; focusIds?: readonly string[] }
  /** 就绪后、交出控制桥前执行（如换入方案的设备变体），期间保持加载遮罩；失败不影响就绪；引用需稳定 */
  prepare?: (bridge: OipBridge) => Promise<P>
  /** prepare 的结果；只上报当前这次加载的（被重新加载取代的旧结果丢弃） */
  onPrepared?: (result: P) => void
  onBridge(bridge: OipBridge | null, status: OipViewerStatus): void
  /** 可注入（测试用） */
  createBridge?: (frame: HTMLIFrameElement) => OipBridge
}) {
  const ref = useRef<HTMLIFrameElement>(null)
  const { mode, reloadKey = 0, scene, prepare, onBridge } = props
  const onBridgeRef = useRef(onBridge)
  onBridgeRef.current = onBridge
  const onPreparedRef = useRef(props.onPrepared)
  onPreparedRef.current = props.onPrepared
  const factory = useRef(props.createBridge ?? ((f: HTMLIFrameElement) => createOipBridge(f)))
  const [status, setStatus] = useState<OipViewerStatus>('loading')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const frame = ref.current
    if (!frame) return
    let cancelled = false
    try {
      localStorage.setItem(OIP_LANGUAGE_KEY, 'en')
    } catch {
      /* 存储不可用时忽略 */
    }
    setStatus('loading')
    onBridgeRef.current(null, 'loading')
    const bridge = factory.current(frame)
    void (async () => {
      let s: OipStatus = await bridge.waitReady()
      // 外部场景：换入完成前保持加载遮罩，不交出控制桥（避免露出或操作内置演示）
      if (s === 'ready' && scene && !cancelled) s = await bridge.loadScene(scene.scene, scene.program, { focusIds: scene.focusIds })
      // 没有控制接口就换不了场景：按失败处理，不能让内置演示顶替案例场景
      if (s === 'no-hook' && scene) s = 'timeout'
      if (s === 'ready' && prepare && !cancelled) {
        try {
          const result = await prepare(bridge)
          if (!cancelled) onPreparedRef.current?.(result)
        } catch {
          /* 准备失败（如设备变体换不进去）不影响 3D 使用 */
        }
      }
      if (cancelled) return
      setStatus(s)
      onBridgeRef.current(s === 'ready' ? bridge : null, s)
    })()
    return () => {
      cancelled = true
    }
  }, [mode, reloadKey, attempt, scene, prepare])

  const fail = status !== 'loading' ? FAIL_TEXT[status] : undefined

  return (
    <div style={{ position: 'relative', width: '100%', height: '100%', background: '#17181c' }}>
      <iframe
        key={`${mode}-${reloadKey}-${attempt}`}
        ref={ref}
        title="OIP 3D 运行预览"
        src={oipSrc(mode)}
        allow="cross-origin-isolated; fullscreen"
        style={{ width: '100%', height: '100%', border: 0, display: 'block', background: '#17181c' }}
      />

      {status === 'loading' && (
        <div style={overlay}>
          <Spin size="large" />
          <div style={{ color: '#c5d2ea', marginTop: 16, fontSize: 15 }}>3D 引擎加载中…</div>
          <div style={{ color: '#8a97b3', marginTop: 6, fontSize: 13 }}>首次加载需编译着色器与模型，约 10–60 秒</div>
        </div>
      )}

      {fail && (
        <div style={{ ...overlay, background: 'rgba(15,27,45,.96)' }}>
          <Card style={{ width: 460 }}>
            <div style={{ fontSize: 18, fontWeight: 600, marginBottom: 8 }}>
              <WarningOutlined style={{ color: '#f26b1d', marginRight: 8 }} />
              {fail.title}
            </div>
            <p style={{ color: '#5b6b82', lineHeight: 1.8 }}>{fail.body}</p>
            <Button type="primary" icon={<RedoOutlined />} onClick={() => setAttempt((a) => a + 1)}>
              重试
            </Button>
          </Card>
        </div>
      )}

      {status === 'no-hook' && (
        <div style={{ position: 'absolute', top: 12, left: '50%', transform: 'translateX(-50%)', background: 'rgba(11,26,51,.85)', color: '#dbe4f5', fontSize: 13, padding: '6px 14px', borderRadius: 6 }}>
          <InfoCircleOutlined style={{ marginRight: 6 }} />
          当前 OIP 版本未暴露控制接口，播放与定位联动不可用，可直接在画面中操作
        </div>
      )}
    </div>
  )
}

const overlay: React.CSSProperties = {
  position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', background: '#17181c',
}
