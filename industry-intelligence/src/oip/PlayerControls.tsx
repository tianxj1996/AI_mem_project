import { Button, Segmented, Space, Switch, Tooltip } from 'antd'
import { BorderOutlined, CaretRightOutlined, PauseOutlined } from '@ant-design/icons'
import { useEffect, useState } from 'react'
import type { OipBridge, PlayState } from './oipBridge'

/** 播放倍率档位（OIP 自身的倍率阶梯也含这几档） */
export const SPEEDS = [1, 2, 4, 8] as const
export const SPEED_KEY = 'ii.timeScale'

/** 记住的倍率；不在档位内（如旧版的 0.5×）时回到 1× */
export function storedSpeed(): number {
  const v = Number(localStorage.getItem(SPEED_KEY))
  return (SPEEDS as readonly number[]).includes(v) ? v : 1
}

/**
 * OIP 3D 播放控制：播放 / 暂停 / 继续、停止、倍率 1×–8×、设备名称（场景标注）显示开关。
 * 方案详情的 3D 页签与案例详情共用。
 */
export function PlayerControls(props: {
  bridge: OipBridge | null
  size?: 'small' | 'middle'
  onPlayState?(state: PlayState): void
}) {
  const { bridge, size = 'middle', onPlayState } = props
  const [state, setState] = useState<PlayState>('stopped')
  const [actual, setActual] = useState<number | null>(null)
  const [speed, setSpeed] = useState<number>(storedSpeed)
  const [starting, setStarting] = useState(false)
  const [labels, setLabels] = useState(true)

  // 就绪后：应用记住的倍率，订阅播放状态
  useEffect(() => {
    if (!bridge) {
      setState('stopped')
      setActual(null)
      onPlayState?.('stopped')
      return
    }
    bridge.setTimeScale(speed)
    const s0 = bridge.playState()
    setState(s0)
    onPlayState?.(s0)
    setLabels(bridge.labelsShown())
    const offLabels = bridge.onLabelsChange(setLabels)
    const offPlay = bridge.onPlayStateChange((s, a) => {
      setState(s)
      setActual(a)
      onPlayState?.(s)
    })
    return () => {
      offLabels()
      offPlay()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bridge])

  const play = async () => {
    if (!bridge) return
    setStarting(state === 'stopped')
    try {
      await bridge.play()
    } finally {
      setStarting(false)
    }
  }

  const changeLabels = (v: boolean) => {
    setLabels(v)
    bridge?.setLabelsShown(v)
  }

  const changeSpeed = (v: number) => {
    setSpeed(v)
    localStorage.setItem(SPEED_KEY, String(v))
    bridge?.setTimeScale(v)
  }

  return (
    <Space size={8} align="center" wrap>
      {state === 'playing' ? (
        <Button size={size} icon={<PauseOutlined />} onClick={() => bridge?.pause()}>
          暂停
        </Button>
      ) : (
        // 「启动中」只在停止态显示：Start 脉冲可能还在等待时线体已开始运行，此时若被暂停，「继续」必须可点
        <Button size={size} type="primary" icon={<CaretRightOutlined />} loading={starting && state === 'stopped'} disabled={!bridge} onClick={play}>
          {state === 'paused' ? '继续' : '播放'}
        </Button>
      )}
      <Tooltip title="停止并复位（清空箱子与托盘）">
        <Button size={size} icon={<BorderOutlined />} disabled={!bridge || state === 'stopped'} onClick={() => bridge?.stop()}>
          停止
        </Button>
      </Tooltip>
      <Tooltip title="3D 中设备上方的名称标签；运行时可关闭，避免遮挡">
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: '#5b6b82', fontSize: size === 'small' ? 13 : 14, marginLeft: 8 }}>
          设备名称
          <Switch size="small" aria-label="设备名称" checked={labels} disabled={!bridge} onChange={changeLabels} />
        </span>
      </Tooltip>
      <span style={{ color: '#5b6b82', fontSize: size === 'small' ? 13 : 14, marginLeft: 8 }}>倍速</span>
      <Segmented
        size={size === 'small' ? 'small' : undefined}
        value={speed}
        options={SPEEDS.map((s) => ({ label: `${s}×`, value: s }))}
        onChange={(v) => changeSpeed(Number(v))}
      />
      {state === 'playing' && actual !== null && (
        <Tooltip title="电脑性能不足以达到所选倍速，显示的是实际达到的倍速">
          <span style={{ color: '#c2410c', fontSize: 13 }}>实际约 {actual.toFixed(1)}×</span>
        </Tooltip>
      )}
    </Space>
  )
}
