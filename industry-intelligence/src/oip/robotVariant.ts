/**
 * 3D 中体现所选型号：复制 OIP 的六轴机器人模型包，只改材质颜色，作为场景自带的包（SceneJSON.packages）换入。
 * 不改 OIP 源码；设备 ID 仍为 pt_160。
 *
 * OIP 只在模型结构签名变化时才重建 3D 对象，签名含每段机械臂引用的材质 ID、不含材质颜色，
 * 所以机械臂材质要换一个新 ID 并同步改各段引用，颜色才会生效（实验结论，见设计文档）。
 */
import { isOriginalChoice, type EquipmentChoice } from '../data/equipmentOptions'
import type { OipBridge } from './oipBridge'

const ROBOT_PACKAGE = 'oip.six-axis-robot'
const ROBOT_PART = 'pt_160'
const ARM_MATERIAL = 'sixaxis'
const TOOL_PAINT = 'eoatPaint'

interface Material { id: string; color?: number[]; [k: string]: unknown }
interface Link { shape?: { material?: string; [k: string]: unknown }; [k: string]: unknown }
interface Package { id: string; materials?: Material[]; geometry?: { links?: Link[]; [k: string]: unknown }; [k: string]: unknown }
interface Part { id: string; packageId?: string; params?: Record<string, unknown>; [k: string]: unknown }
interface Scene { packages?: Package[]; parts?: Part[]; [k: string]: unknown }

/** sRGB 十六进制颜色 → OIP 材质用的线性颜色 */
export function srgbToLinear(hex: string): [number, number, number] {
  const n = parseInt(hex.replace('#', ''), 16)
  const lin = (c: number) => {
    const v = c / 255
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  }
  return [lin((n >> 16) & 255), lin((n >> 8) & 255), lin(n & 255)]
}

/** 生成带机器人变体包的场景；缺六轴机器人包或 pt_160 时返回 null。不修改入参 */
export function buildRobotVariantScene(scene: unknown, choice: EquipmentChoice): { scene: unknown; packageId: string } | null {
  if (!scene || typeof scene !== 'object') return null
  const out = structuredClone(scene) as Scene
  const base = out.packages?.find((p) => p.id === ROBOT_PACKAGE)
  const part = out.parts?.find((p) => p.id === ROBOT_PART)
  if (!base || !part || !out.packages) return null

  const { robot, gripper } = choice
  const packageId = `ii.six-axis-robot.${robot.id}-${gripper.id}`
  const armId = `${ARM_MATERIAL}-${robot.id}`
  const variant = structuredClone(base)
  variant.id = packageId
  variant.materials = (variant.materials ?? []).map((m) => {
    if (m.id === ARM_MATERIAL) return robot.armColor ? { id: armId, color: srgbToLinear(robot.armColor), metalness: 0.2, roughness: 0.45 } : { ...m, id: armId }
    if (m.id === TOOL_PAINT && gripper.paintColor) return { ...m, color: srgbToLinear(gripper.paintColor) }
    return m
  })
  for (const l of variant.geometry?.links ?? []) if (l.shape?.material === ARM_MATERIAL) l.shape = { ...l.shape, material: armId }
  out.packages = [...out.packages.filter((p) => p.id !== packageId), variant]

  part.packageId = packageId
  part.params = { ...part.params, tool: gripper.tool, speed: robot.jointSpeed }
  return { scene: out, packageId }
}

/** 3D 就绪后换入所选型号；原配跳过；任一步失败（含抛错）返回 failed（3D 保持原样，页面给出提示） */
export async function applyEquipment3D(bridge: OipBridge, choice: EquipmentChoice): Promise<'skipped' | 'applied' | 'failed'> {
  if (isOriginalChoice(choice)) return 'skipped'
  try {
    const live = bridge.currentScene()
    const built = live && buildRobotVariantScene(live.scene, choice)
    if (!live || !built) return 'failed'
    const s = await bridge.loadScene(built.scene, live.program, { keepStart: true, keepCamera: true })
    if (s !== 'ready') return 'failed'
    // 确认确实换入（OIP 只读时换入不生效）
    const after = bridge.currentScene()?.scene as Scene | undefined
    return after?.parts?.find((p) => p.id === ROBOT_PART)?.packageId === built.packageId ? 'applied' : 'failed'
  } catch {
    // OIP 内部结构变化等导致的异常：按失败处理
    return 'failed'
  }
}
