import { DEMO_QUOTE_ITEMS } from './demoQuote'
import {
  GRIPPER_CODE, GRIPPER_OPTIONS, ROBOT_CODE, ROBOT_OPTIONS, equipmentIds, isOriginalChoice, modelCycleS, payloadCheck, resolveEquipment,
} from './equipmentOptions'

const robot = (id: string) => ROBOT_OPTIONS.find((o) => o.id === id)!
const gripper = (id: string) => GRIPPER_OPTIONS.find((o) => o.id === id)!
const choice = (r: string, g: string) => ({ robot: robot(r), gripper: gripper(g) })

test('original options match the quote list', () => {
  for (const [code, options] of [[ROBOT_CODE, ROBOT_OPTIONS], [GRIPPER_CODE, GRIPPER_OPTIONS]] as const) {
    const item = DEMO_QUOTE_ITEMS.find((i) => i.code === code)!
    const originals = options.filter((o) => o.original)
    expect(originals).toHaveLength(1)
    const o = originals[0]!
    expect({ name: o.name, spec: o.spec, unitPrice: o.unitPrice, basis: o.basis, basisNote: o.basisNote })
      .toEqual({ name: item.name, spec: item.spec, unitPrice: item.unitPrice, basis: item.basis, basisNote: item.basisNote })
  }
})

test('new options are estimates', () => {
  for (const o of [robot('r210'), robot('r130'), gripper('gc')]) expect(o.basis).toBe('估算价')
  expect(gripper('gc').basisNote).toContain('45,000')
  expect(robot('r210').unitPrice).toBe(395000)
  expect(robot('r130').unitPrice).toBe(248000)
  expect(gripper('gc').unitPrice).toBe(48000)
})

test('resolveEquipment falls back to original', () => {
  expect(equipmentIds(resolveEquipment(undefined))).toEqual({ robot: 'r180', gripper: 'gv' })
  expect(equipmentIds(resolveEquipment({ robot: 'r210' }))).toEqual({ robot: 'r210', gripper: 'gv' })
  expect(equipmentIds(resolveEquipment({ robot: 'r999', gripper: 'gc' }))).toEqual({ robot: 'r180', gripper: 'gc' })
  expect(isOriginalChoice(resolveEquipment(undefined))).toBe(true)
  expect(isOriginalChoice(resolveEquipment({ gripper: 'gc' }))).toBe(false)
})

test('modelCycleS', () => {
  expect(modelCycleS(choice('r180', 'gv'))).toBe(20)
  expect(modelCycleS(choice('r210', 'gc'))).toBe(18)
  expect(modelCycleS(choice('r130', 'gv'))).toBe(24)
})

test('payloadCheck', () => {
  expect(payloadCheck(choice('r130', 'gc'))).toEqual({ ok: false, neededKg: 145, ratedKg: 130 })
  expect(payloadCheck(choice('r130', 'gc'))).toEqual(payloadCheck(choice('r130', 'gc'), 5, 10))
  expect(payloadCheck(choice('r130', 'gv'))).toEqual({ ok: true, neededKg: 120, ratedKg: 130 })
  expect(payloadCheck(choice('r180', 'gv'), 5, 30)).toEqual({ ok: false, neededKg: 220, ratedKg: 180 })
})
