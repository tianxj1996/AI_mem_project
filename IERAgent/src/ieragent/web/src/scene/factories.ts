import * as THREE from 'three'
import type { SceneObject } from '../types/scene'

// ---------------------------------------------------------------------------
// Phase 1 has no real 3D assets, so every geometry below is a clearly-marked
// MOCK placeholder. It must never be presented as a real robot/tool model.
// ---------------------------------------------------------------------------

const COLORS: Record<string, number> = {
  warehouse: 0xcfd4dc,
  robot: 0x9aa3b2,
  conveyor: 0xb8bec9,
  pallet: 0xb0804a,
  product: 0xd9a441,
  gripper: 0x4a7fd4,
  safety_zone: 0xef4444,
  obstacle: 0xaab2bf,
  default: 0xaab2bf,
}

export function colorForType(type: string): number {
  return COLORS[type] ?? COLORS.default
}

export function makeTextSprite(
  text: string,
  color = '#ffffff',
  bg = 'rgba(0,0,0,0.6)',
  scale: [number, number] = [900, 220],
): THREE.Sprite {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 128
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.font = 'bold 56px sans-serif'
  ctx.fillStyle = color
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(text, canvas.width / 2, canvas.height / 2)
  const tex = new THREE.CanvasTexture(canvas)
  tex.minFilter = THREE.LinearFilter
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }),
  )
  sprite.scale.set(scale[0], scale[1], 1)
  return sprite
}

function boxMesh(
  dims: [number, number, number],
  color: number,
  opts: { opacity?: number; emissive?: number } = {},
): THREE.Mesh {
  const mat = new THREE.MeshStandardMaterial({
    color,
    roughness: 0.75,
    metalness: 0.15,
    transparent: opts.opacity !== undefined,
    opacity: opts.opacity ?? 1,
    emissive: opts.emissive ?? 0x000000,
    depthWrite: opts.opacity === undefined || opts.opacity >= 0.99,
  })
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(dims[0], dims[1], dims[2]), mat)
  return mesh
}

function edges(mesh: THREE.Mesh, color = 0x111827): THREE.LineSegments {
  const e = new THREE.EdgesGeometry(mesh.geometry as THREE.BoxGeometry)
  return new THREE.LineSegments(
    e,
    new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.35 }),
  )
}

export function buildBoxObject(obj: SceneObject): THREE.Group {
  const g = new THREE.Group()
  const dims = (obj.dimensions ?? [100, 100, 100]) as [number, number, number]
  let mesh: THREE.Mesh
  if (obj.model === 'cylinder') {
    mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(dims[0] / 2, dims[0] / 2, dims[2], 32),
      new THREE.MeshStandardMaterial({ color: colorForType(obj.type), roughness: 0.7, metalness: 0.2 }),
    )
  } else {
    mesh = boxMesh(dims, colorForType(obj.type))
  }
  g.add(mesh)
  if (obj.type === 'product') {
    // 捆带 + 标签（MOCK 外观）
    const strapMat = new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.6 })
    for (const zOff of [-dims[2] / 4, dims[2] / 4]) {
      const strap = new THREE.Mesh(new THREE.BoxGeometry(dims[0] + 4, dims[1] + 4, 28), strapMat)
      strap.position.z = zOff
      g.add(strap)
    }
    const label = new THREE.Mesh(
      new THREE.BoxGeometry(dims[0] * 0.55, 3, dims[2] * 0.4),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.5 }),
    )
    label.position.set(0, dims[1] / 2 + 2, dims[2] * 0.25)
    g.add(label)
  } else {
    g.add(edges(mesh))
  }
  return g
}

export function buildConveyor(obj: SceneObject): THREE.Group {
  const g = new THREE.Group()
  const dims = (obj.dimensions ?? [1000, 500, 300]) as [number, number, number]
  const main = boxMesh(dims, colorForType('conveyor'))
  g.add(main)
  g.add(edges(main))
  // belt strip on top surface
  const beltH = 30
  const belt = boxMesh([dims[0], dims[1], beltH], 0x1f2937)
  belt.position.z = dims[2] / 2 - beltH / 2
  g.add(belt)
  return g
}

export function buildWarehouse(obj: SceneObject): THREE.Group {
  const g = new THREE.Group()
  const dims = (obj.dimensions ?? [10000, 10000, 5000]) as [number, number, number]
  // translucent walls
  const shell = boxMesh(dims, colorForType('warehouse'), { opacity: 0.06 })
  g.add(shell)
  g.add(edges(shell, 0x374151))
  // floor slab (a little thickness so it is visible)
  const floor = boxMesh([dims[0], dims[1], 30], 0x2a3038, { opacity: 0.9 })
  floor.position.z = -15
  g.add(floor)
  return g
}

export function buildPallet(obj: SceneObject): THREE.Group {
  const g = new THREE.Group()
  const dims = (obj.dimensions ?? [1200, 1000, 150]) as [number, number, number]
  const deck = boxMesh([dims[0], dims[1], 40], colorForType('pallet'))
  deck.position.z = -dims[2] / 2 + 20
  g.add(deck)
  g.add(edges(deck))
  // three feet for a lightweight look
  for (const fx of [-0.35, 0, 0.35]) {
    const foot = boxMesh([dims[0] * 0.22, dims[1] * 0.9, 40], 0x8a5a2e)
    foot.position.set(fx * dims[0], 0, -dims[2] / 2 + 20)
    g.add(foot)
  }
  return g
}

export function buildSafetyZone(obj: SceneObject): THREE.Group {
  // 安全区域：半透明立体盒（3D 方形）+ 轮廓线
  const g = new THREE.Group()
  const dims = (obj.dimensions ?? [2700, 3700, 2000]) as [number, number, number]
  const vol = boxMesh(dims, 0xef4444, { opacity: 0.1 })
  g.add(vol)
  g.add(edges(vol, 0xef4444))
  return g
}

export interface MockRobotBuild {
  group: THREE.Group
  flangeLocal: [number, number, number]
  tcpLocal: [number, number, number]
  gripperId: string | null
}

/**
 * A clearly-MOCK 6-axis palletizing robot placeholder.
 * This is NOT a kinematic model — no joint frames/angles are claimed.
 */
export function buildMockRobot(obj: SceneObject): MockRobotBuild {
  const g = new THREE.Group()
  const gray = colorForType('robot')
  const dark = 0x6b7280

  const mat = (c: number) =>
    new THREE.MeshStandardMaterial({ color: c, roughness: 0.6, metalness: 0.4 })

  // base
  const base = new THREE.Mesh(new THREE.CylinderGeometry(430, 540, 90, 32), mat(dark))
  base.position.z = 45
  g.add(base)
  // column
  const column = new THREE.Mesh(new THREE.BoxGeometry(520, 520, 820), mat(gray))
  column.position.z = 500
  g.add(column)
  // shoulder
  const shoulder = new THREE.Mesh(new THREE.BoxGeometry(720, 460, 360), mat(gray))
  shoulder.position.set(260, 0, 940)
  g.add(shoulder)
  // upper arm
  const upperArm = new THREE.Mesh(new THREE.BoxGeometry(900, 320, 320), mat(gray))
  upperArm.position.set(1030, 0, 940)
  g.add(upperArm)
  // forearm
  const foreArm = new THREE.Mesh(new THREE.BoxGeometry(700, 260, 260), mat(gray))
  foreArm.position.set(1700, 0, 940)
  g.add(foreArm)
  // wrist / flange
  const flangeLocal: [number, number, number] = [2050, 0, 940]
  const flange = new THREE.Mesh(new THREE.BoxGeometry(180, 180, 220), mat(dark))
  flange.position.set(...flangeLocal)
  g.add(flange)

  // gripper (MOCK, its true pose depends on flange kinematics)
  const gripperId = (obj.properties?.tool as { ref?: string } | undefined)?.ref ?? 'gripper_01'
  const gripper = new THREE.Mesh(new THREE.BoxGeometry(400, 300, 250), mat(colorForType('gripper')))
  gripper.position.set(flangeLocal[0], 0, flangeLocal[2] - 125)
  gripper.userData.objectId = gripperId
  g.add(gripper)

  const tcpLocal: [number, number, number] = [flangeLocal[0], 0, flangeLocal[2] - 250]

  const label = makeTextSprite('MOCK ROBOT（占位，非真实模型）', '#fbbf24', 'rgba(0,0,0,0.6)')
  label.position.set(0, 0, 1500)
  g.add(label)

  return { group: g, flangeLocal, tcpLocal, gripperId }
}

/**
 * Simple parallel gripper (MOCK) from scene properties.
 * body {length,width,height}, finger {length,width,height}, opening (mm).
 */
export function buildGripper(obj: SceneObject): THREE.Group {
  const g = new THREE.Group()
  const cfg = (obj.properties?.gripper as any) ?? {
    body: { length: 300, width: 180, height: 100 },
    finger: { length: 180, width: 30, height: 80 },
    opening: 350,
  }
  const b = cfg.body
  const body = boxMesh([b.length, b.width, b.height], colorForType('gripper'))
  g.add(body)
  const f = cfg.finger
  const half = cfg.opening / 2
  const fingerMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.5, metalness: 0.4 })
  for (const sx of [-1, 1]) {
    const finger = new THREE.Mesh(new THREE.BoxGeometry(f.width, f.height, f.length), fingerMat)
    finger.position.set(sx * (half - f.width / 2), 0, -(b.height / 2 + f.length / 2))
    g.add(finger)
  }
  return g
}

