import { KEY_DEVICES, SCENE } from './devices'

test('关键设备 ID 与快照中的 OIP 零件名一致', () => {
  for (const d of KEY_DEVICES) {
    const p = SCENE.parts.find((x) => x.id === d.id)
    expect(p, d.id).toBeDefined()
    expect(p!.name).toBe(d.oipName)
    expect(p!.packageId).toBe(d.model)
  }
})
