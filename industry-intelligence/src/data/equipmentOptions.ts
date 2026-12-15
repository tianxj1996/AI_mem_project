/**
 * 可更换型号的两项设备（码垛机器人本体、整层抓手）的候选型号。
 * 原配型号与报价清单一致；新增候选为示例数据，价格依据为「估算价」。
 * 原配字段直接写死，不从 demoQuote 引入（避免循环依赖），一致性由测试保证。
 */
import type { PriceBasis, QuoteParams } from '../domain/quote'

export const ROBOT_CODE = '010101010001'
export const GRIPPER_CODE = '010101020001'

export type SwapKind = 'robot' | 'gripper'
export const SWAP_TITLE: Record<SwapKind, string> = { robot: '码垛机器人本体', gripper: '整层抓手' }
export const SWAP_CODE: Record<SwapKind, string> = { robot: ROBOT_CODE, gripper: GRIPPER_CODE }

interface OptionBase {
  id: string
  /** 清单中的名称 */
  name: string
  /** 型号简称（弹窗、说明文字、3D 信息卡） */
  label: string
  spec: string
  unitPrice: number
  basis: PriceBasis
  basisNote?: string
  original: boolean
}

export interface RobotOption extends OptionBase {
  payloadKg: number
  /** 基础抓放周期 s/次 */
  cycleS: number
  /** 3D 机身颜色（sRGB）；null 保留原贴图 */
  armColor: string | null
  /** 3D 关节速度 °/s */
  jointSpeed: number
}

export interface GripperOption extends OptionBase {
  weightKg: number
  /** 抓放周期增量 s/次 */
  extraCycleS: number
  /** 3D 抓手类型 */
  tool: 'vacuum' | 'gripper'
  /** 3D 抓手漆色（sRGB）；null 保留原色 */
  paintColor: string | null
}

export const ROBOT_OPTIONS: RobotOption[] = [
  {
    id: 'r180', original: true, name: '码垛机器人本体', label: '六轴 180 kg 级', spec: '六轴，180 kg 级（整层 5 箱 × 10 kg + 吸盘）',
    unitPrice: 320000, basis: '参照南京折算', basisNote: '南京四轴 60 kg 为 280,000', payloadKg: 180, cycleS: 20, armColor: null, jointSpeed: 120,
  },
  {
    id: 'r210', original: false, name: '码垛机器人本体', label: '高速六轴 210 kg 级', spec: '六轴，210 kg 级，高速型',
    unitPrice: 395000, basis: '估算价', payloadKg: 210, cycleS: 16, armColor: '#1f6feb', jointSpeed: 150,
  },
  {
    id: 'r130', original: false, name: '码垛机器人本体', label: '经济型六轴 130 kg 级', spec: '六轴，130 kg 级，经济型',
    unitPrice: 248000, basis: '估算价', payloadKg: 130, cycleS: 24, armColor: '#16a34a', jointSpeed: 100,
  },
]

export const GRIPPER_OPTIONS: GripperOption[] = [
  {
    id: 'gv', original: true, name: '整层真空吸盘抓手', label: '整层真空吸盘', spec: '吸盘尺寸约 1.2 × 1.0 m，一次抓一层',
    unitPrice: 60000, basis: '参照南京折算', basisNote: '南京夹板式为 45,000', weightKg: 70, extraCycleS: 0, tool: 'vacuum', paintColor: null,
  },
  {
    id: 'gc', original: false, name: '整层夹板式抓手', label: '整层夹板式', spec: '两侧夹板，一次夹一层',
    unitPrice: 48000, basis: '估算价', basisNote: '参照南京夹板式 45,000', weightKg: 95, extraCycleS: 2, tool: 'gripper', paintColor: '#f5b301',
  },
]

export interface EquipmentChoice {
  robot: RobotOption
  gripper: GripperOption
}
export type EquipmentIds = { robot: string; gripper: string }

const ORIGINAL_ROBOT = ROBOT_OPTIONS.find((o) => o.original)!
const ORIGINAL_GRIPPER = GRIPPER_OPTIONS.find((o) => o.original)!

/** 缺省或未知 ID 按原配处理 */
export function resolveEquipment(e: QuoteParams['equipment']): EquipmentChoice {
  return {
    robot: ROBOT_OPTIONS.find((o) => o.id === e?.robot) ?? ORIGINAL_ROBOT,
    gripper: GRIPPER_OPTIONS.find((o) => o.id === e?.gripper) ?? ORIGINAL_GRIPPER,
  }
}

export const equipmentIds = (c: EquipmentChoice): EquipmentIds => ({ robot: c.robot.id, gripper: c.gripper.id })
export const isOriginalChoice = (c: EquipmentChoice): boolean => c.robot.original && c.gripper.original

/** 型号决定的抓放周期 = 机器人基础周期 + 抓手周期增量 */
export const modelCycleS = (c: EquipmentChoice): number => c.robot.cycleS + c.gripper.extraCycleS

const DEFAULT_CASES_PER_CYCLE = 5
const DEFAULT_CASE_WEIGHT_KG = 10
const positive = (v: number | undefined): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0

/** 负载校验：额定负载 ≥ 每层重量（每周期箱数 × 箱重）+ 抓手自重；箱数缺省 5，箱重缺省 10 kg */
export function payloadCheck(c: EquipmentChoice, casesPerCycle?: number, caseWeightKg?: number): { ok: boolean; neededKg: number; ratedKg: number } {
  const cases = positive(casesPerCycle) ? casesPerCycle : DEFAULT_CASES_PER_CYCLE
  const weight = positive(caseWeightKg) ? caseWeightKg : DEFAULT_CASE_WEIGHT_KG
  const neededKg = Math.round((cases * weight + c.gripper.weightKg) * 100) / 100
  return { ok: neededKg <= c.robot.payloadKg, neededKg, ratedKg: c.robot.payloadKg }
}

export const optionOf = (c: EquipmentChoice, kind: SwapKind): RobotOption | GripperOption => (kind === 'robot' ? c.robot : c.gripper)

/** 说明文字：「更换码垛机器人本体：A → B」，多项用「；」连接；没有变化时为空串 */
export function describeSwap(prev: EquipmentChoice, next: EquipmentChoice): string {
  return (Object.keys(SWAP_TITLE) as SwapKind[])
    .filter((k) => optionOf(prev, k).id !== optionOf(next, k).id)
    .map((k) => `更换${SWAP_TITLE[k]}：${optionOf(prev, k).label} → ${optionOf(next, k).label}`)
    .join('；')
}
