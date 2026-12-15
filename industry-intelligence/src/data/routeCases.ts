import type { OipPart } from '../oip/oipBridge'
import { sceneBounds, type FlowArrow } from '../components/Plan2D'
import fileA from './cases/food-cell-a.json'
import fileB from './cases/food-cell-b.json'
import fileC from './cases/food-cell-c.json'
import measuredJson from './cases/measured.json'

/** .oip 中 scene.json 的零件（只列门户用到的字段） */
export interface RawPart {
  id: string
  type: string
  packageId?: string
  parentId?: string
  name?: string
  position: [number, number, number]
  rotationY?: number
  params?: Record<string, unknown>
}
/** scripts/import-oip-cases.mjs 生成的案例文件 */
export interface CaseSceneFile { source: string; name: string; scene: { version: number; parts: RawPart[] }; program: string }
/** scripts/capture-case-covers.mjs 在 OIP 仿真中实测的产出 */
export interface Measured { casesPerHour: number; palletsPerHour: number; palletCycleS: number; casesPerPallet: number; layers: number }

export interface RouteCase {
  id: string
  file: CaseSceneFile
  /** 传给 OipViewer 的场景、程序与镜头框选的设备（模块级常量，引用稳定） */
  oip: { scene: unknown; program: string; focusIds: readonly string[] }
  parts: OipPart[]
  keyDeviceIds: string[]
  flows: FlowArrow[]
  steps: string[]
  measured: Measured | null
  /** 场景包围盒（外扩 1 m）面积，取整到 10 m² */
  areaM2: number
}

/** 原始零件 → 门户零件：只保留基本类型参数；皮带机没有 length 时取 segments 各段长度之和 */
export function toOipParts(scene: CaseSceneFile['scene']): OipPart[] {
  return scene.parts.map((p) => {
    const params: OipPart['params'] = {}
    for (const [k, v] of Object.entries(p.params ?? {})) {
      if (typeof v === 'number' || typeof v === 'string' || typeof v === 'boolean') params[k] = v
    }
    const segs = p.params?.segments
    if (params.length === undefined && Array.isArray(segs)) {
      params.length = segs.reduce((sum: number, s: unknown) => sum + (Array.isArray(s) && typeof s[0] === 'number' ? s[0] : 0), 0)
    }
    return {
      id: p.id,
      name: p.name ?? '',
      type: p.type,
      packageId: p.packageId,
      parentId: p.parentId,
      position: p.position,
      rotationY: p.rotationY ?? 0,
      params,
    }
  })
}

const KEY_IDS = ['infeed_cv_01', 'pick_pos_01', 'pal_robot_01', 'pallet_cv_01', 'pallet_stack_01', 'wrapper_01']
const STEPS = ['纸箱来料输送', '视觉定位取料', '机器人单箱码垛', '空托盘供给', '转盘缠膜', '输送出垛']
const measured = measuredJson as Record<string, Measured | undefined>

function routeCase(id: string, raw: unknown, flows: FlowArrow[]): RouteCase {
  const file = raw as CaseSceneFile
  const parts = toOipParts(file.scene)
  const b = sceneBounds(parts, 1)
  return {
    id,
    file,
    // 框选整个场景时相机退到屋顶之外；只框选关键设备，镜头落在工作站附近
    oip: { scene: file.scene, program: file.program, focusIds: KEY_IDS },
    parts,
    keyDeviceIds: KEY_IDS,
    flows,
    steps: STEPS,
    measured: measured[id] ?? null,
    areaM2: Math.round(((b.maxX - b.minX) * (b.maxZ - b.minZ)) / 10) * 10,
  }
}

/** 「食品包装车间 · 箱装成品自动码垛单元」三种路线方案。箭头画在首段来料线与末段出垛线旁 */
export const ROUTE_CASES: Record<string, RouteCase> = {
  'food-cell-a': routeCase('food-cell-a', fileA, [
    { from: [-2.6, 4.9], to: [0.2, 4.9], text: '来料' },
    { from: [14.9, 4.4], to: [17.2, 4.4], text: '出垛' },
  ]),
  'food-cell-b': routeCase('food-cell-b', fileB, [
    { from: [4.6, 7.6], to: [4.6, 5], text: '来料' },
    { from: [11.6, -9.6], to: [11.6, -12], text: '出垛' },
  ]),
  'food-cell-c': routeCase('food-cell-c', fileC, [
    { from: [-0.2, 8.6], to: [-0.2, 6], text: '来料' },
    { from: [16.6, -12.4], to: [16.6, -15], text: '出垛' },
  ]),
}
