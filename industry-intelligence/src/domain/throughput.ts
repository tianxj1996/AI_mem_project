/**
 * 产出计算（架构说明 3.3）：各工序能力统一折算为 箱/h，单线稳态理论产出取最小值。
 * 简化估算：不计有限缓冲、重启、缺料与堵塞。
 */

export interface TaktInput {
  /** 来料频率 箱/min */
  infeedPerMin?: number
  /** 输送带速 m/s（与节距一起估算输送能力） */
  beltSpeed?: number
  /** 节距 mm（箱长 + 间隙） */
  pitchMm?: number
  /** 机器人一次完整抓放循环 s/次 */
  robotCycleS?: number
  /** 每周期处理箱数 箱/次 */
  casesPerCycle?: number
  /** 每托箱数 */
  casesPerPallet?: number
  /** 换托用时 s/托 */
  palletChangeS?: number
  /** 换托期间码垛位是否停等 */
  palletChangeBlocks?: boolean
  /** 缠膜/出站处理周期 s/托 */
  wrapCycleS?: number
  /** 缠膜/出站能否与码垛并行 */
  wrapParallel?: boolean
  /** 班次时长 h/班 */
  shiftHours?: number
  /** 可用率 0–1 */
  availability?: number
  /** 每日班次 */
  shiftsPerDay?: number
}

export type StageKey = 'infeed' | 'conveyor' | 'palletizing' | 'palletChange' | 'wrap'

export interface StageResult {
  key: StageKey
  label: string
  casesPerHour: number | null
  missing: (keyof TaktInput)[]
  isBottleneck: boolean
}

export interface ThroughputResult {
  stages: StageResult[]
  complete: boolean
  casesPerHour: number | null
  palletsPerHour: number | null
  casesPerShift: number | null
  casesPerDay: number | null
  stationCycleS: number | null
  bottleneck: StageKey[]
  assumptions: string[]
}

/** 演示假设（待 OIP 实测）：来料、每次箱数、每托箱数取自 OIP Demo 场景，节拍为假设值 */
export const OIP_DEMO_TAKT: TaktInput = {
  infeedPerMin: 30,
  robotCycleS: 20,
  casesPerCycle: 5,
  casesPerPallet: 15,
  palletChangeS: 30,
  palletChangeBlocks: true,
  wrapCycleS: 45,
  wrapParallel: true,
  shiftHours: 8,
  availability: 0.9,
}

const SIMPLIFIED = '简化估算：未计有限缓冲、重启、缺料与堵塞'
const WRAP_ASSUMED = '缠膜/出站能力视为足够'

/** 缺失：未填写、≤ 0 或非有限数 */
const valid = (v: number | undefined): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0

const round2 = (v: number) => Math.round(v * 100) / 100

export function computeThroughput(input: TaktInput): ThroughputResult {
  const stages: StageResult[] = []
  const assumptions: string[] = [SIMPLIFIED]
  const missingOf = (...keys: (keyof TaktInput)[]) => keys.filter((k) => !valid(input[k] as number | undefined))

  // 来料
  {
    const missing = missingOf('infeedPerMin')
    stages.push({ key: 'infeed', label: '来料', casesPerHour: missing.length ? null : round2(input.infeedPerMin! * 60), missing, isBottleneck: false })
  }

  // 输送（可选：带速与节距都填写时才校核）
  if (input.beltSpeed !== undefined || input.pitchMm !== undefined) {
    const missing = missingOf('beltSpeed', 'pitchMm')
    stages.push({
      key: 'conveyor',
      label: '输送',
      casesPerHour: missing.length ? null : round2((input.beltSpeed! * 3600) / (input.pitchMm! / 1000)),
      missing,
      isBottleneck: false,
    })
  }

  // 码垛工位：每托工位周期 = ⌈每托箱数 ÷ 每周期箱数⌉ × 循环 + (停等 ? 换托 : 0) + (缠膜不能并行 ? 缠膜 : 0)
  const blocks = input.palletChangeBlocks ?? true
  const wrapGiven = valid(input.wrapCycleS)
  const wrapSerial = wrapGiven && input.wrapParallel === false
  let stationCycleS: number | null = null
  {
    const keys: (keyof TaktInput)[] = ['robotCycleS', 'casesPerCycle', 'casesPerPallet']
    if (blocks) keys.push('palletChangeS')
    const missing = missingOf(...keys)
    const label = wrapSerial ? '码垛、换托与缠膜' : blocks ? '码垛与换托' : '码垛'
    let cap: number | null = null
    if (!missing.length) {
      stationCycleS =
        Math.ceil(input.casesPerPallet! / input.casesPerCycle!) * input.robotCycleS! +
        (blocks ? input.palletChangeS! : 0) +
        (wrapSerial ? input.wrapCycleS! : 0)
      cap = round2((input.casesPerPallet! * 3600) / stationCycleS)
    }
    stages.push({ key: 'palletizing', label, casesPerHour: cap, missing, isBottleneck: false })
  }

  // 不停等时，换托作为独立工序校核
  if (!blocks) {
    const missing = missingOf('palletChangeS', 'casesPerPallet')
    stages.push({
      key: 'palletChange',
      label: '换托',
      casesPerHour: missing.length ? null : round2((input.casesPerPallet! * 3600) / input.palletChangeS!),
      missing,
      isBottleneck: false,
    })
  }

  // 缠膜/出站：能并行时独立校核；未填写时视为足够
  if (!wrapGiven) assumptions.push(WRAP_ASSUMED)
  else if (!wrapSerial) {
    const missing = missingOf('casesPerPallet')
    stages.push({
      key: 'wrap',
      label: '缠膜/出站',
      casesPerHour: missing.length ? null : round2((input.casesPerPallet! * 3600) / input.wrapCycleS!),
      missing,
      isBottleneck: false,
    })
  }

  const complete = stages.every((s) => s.casesPerHour !== null)
  let casesPerHour: number | null = null
  let bottleneck: StageKey[] = []
  if (complete) {
    casesPerHour = Math.min(...stages.map((s) => s.casesPerHour!))
    bottleneck = stages.filter((s) => s.casesPerHour === casesPerHour).map((s) => s.key)
    for (const s of stages) s.isBottleneck = bottleneck.includes(s.key)
  }

  const palletsPerHour = casesPerHour !== null && valid(input.casesPerPallet) ? round2(casesPerHour / input.casesPerPallet) : null
  const shiftOk = valid(input.shiftHours) && valid(input.availability)
  const casesPerShift = casesPerHour !== null && shiftOk ? Math.round(casesPerHour * input.shiftHours! * input.availability!) : null
  const casesPerDay = casesPerShift !== null && valid(input.shiftsPerDay) ? Math.round(casesPerShift * input.shiftsPerDay) : null

  return { stages, complete, casesPerHour, palletsPerHour, casesPerShift, casesPerDay, stationCycleS, bottleneck, assumptions }
}
