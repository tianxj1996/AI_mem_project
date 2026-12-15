import { fireEvent, render, screen } from '@testing-library/react'
import { PlayerControls, SPEED_KEY, storedSpeed } from './PlayerControls'
import type { OipBridge, PlayState } from './oipBridge'

function fakeBridge(state: PlayState, labels = true) {
  const calls: string[] = []
  let notifyLabels: (v: boolean) => void = () => {}
  const bridge = {
    labelsShown: () => labels,
    setLabelsShown: (v: boolean) => calls.push(`labels(${v})`),
    onLabelsChange: (cb: (v: boolean) => void) => { notifyLabels = cb; return () => {} },
    playState: () => state,
    onPlayStateChange: () => () => {},
    setTimeScale: (s: number) => calls.push(`speed(${s})`),
    play: async () => void calls.push('play'),
    pause: () => calls.push('pause'),
    stop: () => calls.push('stop'),
  } as unknown as OipBridge
  return { bridge, calls, notifyLabels: (v: boolean) => notifyLabels(v) }
}

beforeEach(() => localStorage.clear())

test('倍率档位为 1× 2× 4× 8×', () => {
  render(<PlayerControls bridge={fakeBridge('stopped').bridge} />)
  for (const s of ['1×', '2×', '4×', '8×']) expect(screen.getByText(s)).toBeTruthy()
  expect(screen.queryByText('0.5×')).toBeNull()
})

test('选择 4× 推送给 OIP 并记住', () => {
  const { bridge, calls } = fakeBridge('playing')
  render(<PlayerControls bridge={bridge} />)
  fireEvent.click(screen.getByText('4×'))
  expect(calls).toContain('speed(4)')
  expect(localStorage.getItem(SPEED_KEY)).toBe('4')
})

test('运行中显示暂停，点击后暂停', () => {
  const { bridge, calls } = fakeBridge('playing')
  render(<PlayerControls bridge={bridge} />)
  fireEvent.click(screen.getByRole('button', { name: /暂\s*停/ }))
  expect(calls).toContain('pause')
})

test('暂停中显示继续，点击后继续播放', async () => {
  const { bridge, calls } = fakeBridge('paused')
  render(<PlayerControls bridge={bridge} />)
  fireEvent.click(screen.getByRole('button', { name: /继\s*续/ }))
  await Promise.resolve()
  expect(calls).toContain('play')
})

test('记住的旧倍率不在档位内时回到 1×', () => {
  localStorage.setItem(SPEED_KEY, '0.5')
  expect(storedSpeed()).toBe(1)
  localStorage.setItem(SPEED_KEY, '8')
  expect(storedSpeed()).toBe(8)
})

test('启动中（Start 脉冲未结束）就暂停，「继续」仍可点击', async () => {
  const { act } = await import('@testing-library/react')
  const calls: string[] = []
  let notify: (s: PlayState, a: number | null) => void = () => {}
  let state: PlayState = 'stopped'
  const bridge = {
    playState: () => state,
    onPlayStateChange: (cb: typeof notify) => { notify = cb; return () => {} },
    setTimeScale: () => {},
    // 第一次播放：Start 脉冲迟迟不结束
    play: () => { calls.push('play'); return calls.length === 1 ? new Promise<void>(() => {}) : Promise.resolve() },
    pause: () => calls.push('pause'),
    stop: () => {},
    labelsShown: () => true,
    setLabelsShown: () => {},
    onLabelsChange: () => () => {},
  } as unknown as OipBridge
  render(<PlayerControls bridge={bridge} />)
  fireEvent.click(screen.getByRole('button', { name: /播\s*放/ }))
  act(() => { state = 'playing'; notify('playing', null) })
  fireEvent.click(screen.getByRole('button', { name: /暂\s*停/ }))
  act(() => { state = 'paused'; notify('paused', null) })
  fireEvent.click(screen.getByRole('button', { name: /继\s*续/ }))
  expect(calls).toEqual(['play', 'pause', 'play'])
})

const labelSwitch = () => screen.getByRole('switch', { name: '设备名称' })

test('设备名称开关反映 OIP 当前状态，关闭后隐藏名称', () => {
  const { bridge, calls } = fakeBridge('playing')
  render(<PlayerControls bridge={bridge} />)
  expect(labelSwitch().getAttribute('aria-checked')).toBe('true')
  fireEvent.click(labelSwitch())
  expect(calls).toContain('labels(false)')
  expect(labelSwitch().getAttribute('aria-checked')).toBe('false')
})

test('OIP 记住的是隐藏时开关为关，OIP 里改了也同步', async () => {
  const { act } = await import('@testing-library/react')
  const { bridge, notifyLabels } = fakeBridge('stopped', false)
  render(<PlayerControls bridge={bridge} />)
  expect(labelSwitch().getAttribute('aria-checked')).toBe('false')
  act(() => notifyLabels(true))
  expect(labelSwitch().getAttribute('aria-checked')).toBe('true')
})

test('3D 未就绪时设备名称开关不可用', () => {
  render(<PlayerControls bridge={null} />)
  expect((labelSwitch() as HTMLButtonElement).disabled).toBe(true)
})
