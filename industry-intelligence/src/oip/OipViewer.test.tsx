import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { App as AntApp } from 'antd'
import { OipViewer } from './OipViewer'
import type { OipBridge, OipStatus } from './oipBridge'

const fakeBridge = (status: OipStatus) => ({ waitReady: async () => status }) as unknown as OipBridge

const renderWith = (status: OipStatus) =>
  render(
    <AntApp>
      <OipViewer mode="present" onBridge={() => {}} createBridge={() => fakeBridge(status)} />
    </AntApp>,
  )

test('加载中显示遮罩，不露出空白或报错的 iframe', () => {
  render(<OipViewer mode="present" onBridge={() => {}} createBridge={() => ({ waitReady: () => new Promise(() => {}) }) as unknown as OipBridge} />)
  expect(screen.getByText('3D 引擎加载中…')).toBeTruthy()
})

test('OIP 不可达时显示启动说明与重试', async () => {
  renderWith('unreachable')
  expect(await screen.findByText('3D 引擎未启动')).toBeTruthy()
  expect(screen.getByRole('button', { name: /重\s*试/ })).toBeTruthy()
})

test('加载超时时显示说明与重试', async () => {
  renderWith('timeout')
  expect(await screen.findByText('3D 引擎加载超时')).toBeTruthy()
})

test('缺少控制接口时只显示提示条，不遮挡画面', async () => {
  renderWith('no-hook')
  expect(await screen.findByText(/联动不可用/)).toBeTruthy()
  expect(screen.queryByRole('button', { name: /重\s*试/ })).toBeNull()
})

const sceneProp = { scene: { parts: [] }, program: 'VAR_INPUT END_VAR', focusIds: ['r'] }

test('传入场景时先载入场景再交出控制桥', async () => {
  const loadScene = vi.fn(async () => 'ready' as const)
  const bridge = { waitReady: async () => 'ready', loadScene } as unknown as OipBridge
  const onBridge = vi.fn()
  render(<OipViewer mode="present" scene={sceneProp} onBridge={onBridge} createBridge={() => bridge} />)
  await waitFor(() => expect(onBridge).toHaveBeenCalledWith(bridge, 'ready'))
  expect(loadScene).toHaveBeenCalledWith(sceneProp.scene, sceneProp.program, { focusIds: ['r'] })
  expect(loadScene.mock.invocationCallOrder[0]!).toBeLessThan(onBridge.mock.invocationCallOrder.at(-1)!)
})

test('场景载入完成前保持加载遮罩，不交出控制桥', async () => {
  const bridge = { waitReady: async () => 'ready', loadScene: () => new Promise(() => {}) } as unknown as OipBridge
  const onBridge = vi.fn()
  render(<OipViewer mode="present" scene={sceneProp} onBridge={onBridge} createBridge={() => bridge} />)
  await new Promise((r) => setTimeout(r, 50))
  expect(screen.getByText('3D 引擎加载中…')).toBeTruthy()
  expect(onBridge.mock.calls.every(([b]) => b === null)).toBe(true)
})

test('场景载入超时显示超时说明，重试会重新载入场景', async () => {
  const loadScene = vi.fn(async () => 'timeout' as const)
  const bridge = { waitReady: async () => 'ready', loadScene } as unknown as OipBridge
  render(<AntApp><OipViewer mode="present" scene={sceneProp} onBridge={() => {}} createBridge={() => bridge} /></AntApp>)
  expect(await screen.findByText('3D 引擎加载超时')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: /重\s*试/ }))
  await waitFor(() => expect(loadScene).toHaveBeenCalledTimes(2))
})

test('传入场景但 OIP 没有控制接口时显示超时说明，不把内置演示当作案例', async () => {
  const loadScene = vi.fn(async () => 'ready' as const)
  const bridge = { waitReady: async () => 'no-hook', loadScene } as unknown as OipBridge
  const onBridge = vi.fn()
  render(<AntApp><OipViewer mode="present" scene={sceneProp} onBridge={onBridge} createBridge={() => bridge} /></AntApp>)
  expect(await screen.findByText('3D 引擎加载超时')).toBeTruthy()
  expect(screen.queryByText(/联动不可用/)).toBeNull()
  expect(loadScene).not.toHaveBeenCalled()
  expect(onBridge).toHaveBeenLastCalledWith(null, 'timeout')
})

test('prepare runs after ready and before handing over the bridge', async () => {
  const bridge = { waitReady: async () => 'ready' } as unknown as OipBridge
  const onBridge = vi.fn()
  const prepare = vi.fn(() => new Promise<void>(() => {}))
  render(<OipViewer mode="present" prepare={prepare} onBridge={onBridge} createBridge={() => bridge} />)
  await waitFor(() => expect(prepare).toHaveBeenCalledWith(bridge))
  await new Promise((r) => setTimeout(r, 50))
  expect(screen.getByText('3D 引擎加载中…')).toBeTruthy()
  expect(onBridge.mock.calls.every(([b]) => b === null)).toBe(true)
})

test('prepare failure still hands over the bridge', async () => {
  const bridge = { waitReady: async () => 'ready' } as unknown as OipBridge
  const onBridge = vi.fn()
  const prepare = vi.fn(async () => { throw new Error('boom') })
  render(<OipViewer mode="present" prepare={prepare} onBridge={onBridge} createBridge={() => bridge} />)
  await waitFor(() => expect(onBridge).toHaveBeenCalledWith(bridge, 'ready'))
})

test('stale prepare result is dropped after a reload', async () => {
  const bridge = { waitReady: async () => 'ready' } as unknown as OipBridge
  let resolveFirst: (v: string) => void = () => {}
  const prepare = vi
    .fn<(b: OipBridge) => Promise<string>>()
    .mockImplementationOnce(() => new Promise<string>((r) => (resolveFirst = r)))
    .mockImplementation(async () => 'applied')
  const onPrepared = vi.fn()
  const props = { mode: 'present' as const, prepare, onPrepared, onBridge: () => {}, createBridge: () => bridge }
  const { rerender } = render(<OipViewer {...props} reloadKey={0} />)
  await waitFor(() => expect(prepare).toHaveBeenCalledTimes(1))
  rerender(<OipViewer {...props} reloadKey={1} />)
  await waitFor(() => expect(onPrepared).toHaveBeenCalledWith('applied'))
  resolveFirst('failed')
  await new Promise((r) => setTimeout(r, 30))
  expect(onPrepared).not.toHaveBeenCalledWith('failed')
  expect(onPrepared).toHaveBeenCalledTimes(1)
})
