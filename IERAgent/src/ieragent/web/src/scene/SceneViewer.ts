import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import type { SceneSpec, SceneObject } from '../types/scene'
import {
  buildBoxObject,
  buildConveyor,
  buildWarehouse,
  buildPallet,
  buildSafetyZone,
  buildMockRobot,
  buildGripper,
  makeTextSprite,
} from './factories'

const WORLD_AXES_LEN = 1500
const FRAME_AXES_LEN = 600

export interface ModelLoadStatus {
  total: number
  loaded: number
  failed: string[]
}

/**
 * Three.js scene viewer. Rendering only — no physics / kinematics.
 * Consumes the resolved world matrices/quaternions produced by the Python
 * Scene Builder (column-major, Three.js Matrix4.elements order).
 */
export class SceneViewer {
  private container: HTMLElement
  private renderer: THREE.WebGLRenderer
  private scene: THREE.Scene
  private camera: THREE.PerspectiveCamera
  private controls: OrbitControls
  private raycaster = new THREE.Raycaster()
  private pointer = new THREE.Vector2()

  private objectsGroup = new THREE.Group()
  private objectSpecs: SceneObject[] = []
  private framesGroup = new THREE.Group()
  private overlayGroup = new THREE.Group()
  private debugGroup = new THREE.Group()
  private worldAxes: THREE.AxesHelper
  private grid: THREE.GridHelper
  private ground: THREE.Mesh
  private environment: THREE.WebGLRenderTarget

  private pickMeshes: THREE.Object3D[] = []
  private idToObject = new Map<string, THREE.Object3D>()
  private safetyZones: THREE.Object3D[] = []
  private selectionHelper: THREE.BoxHelper | null = null
  private selectedId: string | null = null
  private mockTcpWorld: THREE.Vector3 | null = null
  private robotPivot: THREE.Group | null = null
  private robotRzDeg = 0
  private onSelectCb: ((id: string | null) => void) | null = null
  private gltfLoader = new GLTFLoader()
  private loadGeneration = 0
  private loadStatus: ModelLoadStatus = { total: 0, loaded: 0, failed: [] }
  private onLoadStatusCb: ((status: ModelLoadStatus) => void) | null = null
  private transformControls: TransformControls
  private dragEnabled = false
  private modified = new Map<string, { position: number[]; rotation_euler_zyx_deg: number[] }>()

  private resizeObserver: ResizeObserver
  private raf = 0

  constructor(container: HTMLElement) {
    this.container = container
    this.renderer = new THREE.WebGLRenderer({ antialias: true })
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    this.renderer.setSize(container.clientWidth || 800, container.clientHeight || 600)
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap
    container.appendChild(this.renderer.domElement)

    this.scene = new THREE.Scene()
    this.scene.background = new THREE.Color(0xf5f7fa)
    // CAD metallic materials need reflected light to remain readable.
    const pmrem = new THREE.PMREMGenerator(this.renderer)
    const room = new RoomEnvironment()
    this.environment = pmrem.fromScene(room, 0.04)
    this.scene.environment = this.environment.texture
    room.dispose()
    pmrem.dispose()

    this.camera = new THREE.PerspectiveCamera(
      50,
      (container.clientWidth || 800) / (container.clientHeight || 600),
      10,
      100000,
    )
    this.camera.up.set(0, 0, 1) // Z-up world (matches IERAgent convention)
    this.camera.position.set(9000, 14000, 11000)

    this.controls = new OrbitControls(this.camera, this.renderer.domElement)
    this.controls.target.set(6000, 4500, 500)
    this.controls.enableDamping = true
    this.controls.update()

    const hemi = new THREE.HemisphereLight(0xffffff, 0xd8dde6, 1.05)
    this.scene.add(hemi)
    const dir = new THREE.DirectionalLight(0xffffff, 1.9)
    dir.position.set(8000, 12000, 15000)
    dir.castShadow = true
    dir.shadow.mapSize.set(2048, 2048)
    dir.shadow.camera.left = -12000
    dir.shadow.camera.right = 12000
    dir.shadow.camera.top = 12000
    dir.shadow.camera.bottom = -12000
    dir.shadow.camera.far = 40000
    dir.shadow.bias = -0.0005
    this.scene.add(dir)

    // 地面（浅灰，SolidWorks 风格，接收阴影）
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(30000, 30000),
      new THREE.MeshStandardMaterial({ color: 0xe9edf3, roughness: 0.95, metalness: 0.02 }),
    )
    // PlaneGeometry already lies in XY, which is the floor in our Z-up world.
    ground.receiveShadow = true
    ground.userData.isGround = true
    this.scene.add(ground)
    this.ground = ground

    this.worldAxes = new THREE.AxesHelper(WORLD_AXES_LEN)
    this.scene.add(this.worldAxes)

    this.grid = new THREE.GridHelper(20000, 100, 0xc8ced8, 0xdde2ea)
    this.grid.rotation.x = Math.PI / 2 // GridHelper is XZ-plane; rotate to XY-plane (floor)
    this.scene.add(this.grid)

    this.scene.add(this.objectsGroup)
    this.scene.add(this.framesGroup)
    this.scene.add(this.overlayGroup)
    this.scene.add(this.debugGroup)

    // 拖动控件（默认隐藏，选中后可移动/旋转）
    this.transformControls = new TransformControls(this.camera, this.renderer.domElement)
    this.transformControls.setSize(1.2)
    this.transformControls.addEventListener('dragging-changed', (e) => {
      this.controls.enabled = !(e as unknown as { value: boolean }).value
    })
    this.transformControls.addEventListener('objectChange', () => this.recordModified())
    const tcHelper = (this.transformControls as unknown as { getHelper?: () => THREE.Object3D }).getHelper?.()
    this.scene.add(tcHelper ?? (this.transformControls as unknown as THREE.Object3D))
    this.transformControls.enabled = false

    this.renderer.domElement.addEventListener('click', this.onClick)
    this.resizeObserver = new ResizeObserver(() => this.onResize())
    this.resizeObserver.observe(container)

    this.animate()
  }

  // ------------------------------------------------------------ public API
  setOnSelect(cb: (id: string | null) => void): void {
    this.onSelectCb = cb
  }

  setOnLoadStatus(cb: (status: ModelLoadStatus) => void): void {
    this.onLoadStatusCb = cb
  }

  private emitLoadStatus(): void {
    this.onLoadStatusCb?.({ ...this.loadStatus, failed: [...this.loadStatus.failed] })
  }

  loadScene(spec: SceneSpec): void {
    this.loadGeneration += 1
    this.clearObjects()
    this.idToObject.clear()
    this.pickMeshes = []
    this.safetyZones = []
    this.mockTcpWorld = null
    this.objectSpecs = spec.objects
    this.modified.clear()
    this.loadStatus = {
      total: spec.objects.filter((o) => o.model?.endsWith('.glb')
        && o.resolve_status !== 'unresolved_kinematic' && o.resolve_status !== 'unresolved_missing_ref').length,
      loaded: 0,
      failed: [],
    }
    this.emitLoadStatus()

    for (const obj of spec.objects) {
      const built = this.buildObject(obj)
      if (built) this.attach(built, obj)
    }

    this.buildFrames(spec)
    if (this.loadStatus.total === 0) this.fitAll()
  }

  selectObject(id: string | null): void {
    this.selectedId = id
    if (this.selectionHelper) {
      this.overlayGroup.remove(this.selectionHelper)
      this.selectionHelper.dispose?.()
      this.selectionHelper = null
    }
    if (id) {
      const target = this.idToObject.get(id)
      if (target) {
        this.selectionHelper = new THREE.BoxHelper(target, 0x4da3ff)
        this.selectionHelper.material.depthTest = false
        this.overlayGroup.add(this.selectionHelper)
      }
    }
    // 拖动控件随选中对象挂载（开启拖动时）
    if (this.dragEnabled && id) {
      const target = this.idToObject.get(id)
      if (target) {
        target.matrix.decompose(target.position, target.quaternion, target.scale)
        target.matrixAutoUpdate = true
        this.transformControls.attach(target)
      }
    } else {
      this.transformControls.detach()
    }
  }

  setShowWorldAxes(v: boolean): void {
    this.worldAxes.visible = v
  }

  setShowLocalFrames(v: boolean): void {
    this.framesGroup.visible = v
  }

  setShowSafetyZones(v: boolean): void {
    for (const z of this.safetyZones) z.visible = v
  }

  private referenceVisible = false

  setShowReference(v: boolean): void {
    this.referenceVisible = v
    for (const [id, obj] of this.idToObject) {
      const spec = this.objectSpecs.find((s) => s.id === id)
      if (spec?.data_class === 'REFERENCE_ONLY') obj.visible = v
    }
  }

  resetView(): void {
    this.fitAll()
  }

  private visibleBounds(): THREE.Box3 {
    const box = new THREE.Box3()
    this.objectsGroup.updateMatrixWorld(true)
    for (const object of this.objectsGroup.children) {
      if (object.visible) box.expandByObject(object)
    }
    return box
  }

  fitAll(): void {
    const box = this.visibleBounds()
    if (box.isEmpty()) return
    const center = box.getCenter(new THREE.Vector3())
    const size = box.getSize(new THREE.Vector3())
    const radius = Math.max(size.length() / 2, 250)
    const vfov = THREE.MathUtils.degToRad(this.camera.fov / 2)
    const hfov = Math.atan(Math.tan(vfov) * this.camera.aspect)
    const dist = radius / Math.sin(Math.min(vfov, hfov)) * 1.12
    const dir = new THREE.Vector3(1, -1.1, 0.85).normalize()
    this.camera.up.set(0, 0, 1)
    this.camera.position.copy(center).addScaledVector(dir, dist)
    this.camera.near = Math.max(1, radius / 2000)
    this.camera.far = Math.max(100000, dist + radius * 10)
    this.camera.updateProjectionMatrix()
    const floorZ = box.min.z - 5
    this.ground.position.set(center.x, center.y, floorZ)
    const floorSize = Math.max(size.x, size.y, 10000) * 1.6
    this.ground.scale.set(floorSize / 30000, floorSize / 30000, 1)
    this.grid.position.set(center.x, center.y, floorZ + 1)
    this.controls.target.copy(center)
    this.controls.update()
  }

  setDebugMode(v: boolean): void {
    this.debugGroup.visible = v
    if (v && this.debugGroup.children.length === 0) this.buildDebugLabels()
  }

  setRobotRotation(deg: number): void {
    this.robotRzDeg = deg
    if (this.robotPivot) this.robotPivot.rotation.z = THREE.MathUtils.degToRad(deg)
  }

  // ---- 拖动编辑 ----
  setDragEnabled(v: boolean): void {
    this.dragEnabled = v
    this.transformControls.enabled = v
    if (!v) {
      this.transformControls.detach()
    } else if (this.selectedId) {
      this.selectObject(this.selectedId)
    }
  }

  setTransformMode(mode: 'translate' | 'rotate' | 'scale'): void {
    this.transformControls.setMode(mode)
  }

  private recordModified(): void {
    const obj = (this.transformControls as unknown as { object?: THREE.Object3D }).object
    if (!obj) return
    const id = obj.userData.objectId as string | undefined
    if (!id) return
    const e = new THREE.Euler().setFromQuaternion(obj.quaternion, 'ZYX')
    this.modified.set(id, {
      position: [obj.position.x, obj.position.y, obj.position.z],
      rotation_euler_zyx_deg: [
        THREE.MathUtils.radToDeg(e.x),
        THREE.MathUtils.radToDeg(e.y),
        THREE.MathUtils.radToDeg(e.z),
      ],
    })
  }

  getModifiedTransforms(): Record<string, { position: number[]; rotation_euler_zyx_deg: number[] }> {
    return Object.fromEntries(this.modified)
  }

  clearModified(): void {
    this.modified.clear()
  }

  setCameraPreset(name: string): void {
    const box = this.visibleBounds()
    if (box.isEmpty()) return
    const center = box.getCenter(new THREE.Vector3())
    const radius = Math.max(box.getSize(new THREE.Vector3()).length() / 2, 250)
    const angle = Math.min(THREE.MathUtils.degToRad(this.camera.fov / 2),
      Math.atan(Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * this.camera.aspect))
    const d = radius / Math.sin(angle) * 1.12
    switch (name) {
      case 'top':
        this.camera.position.set(center.x, center.y, center.z + d)
        this.camera.up.set(0, 1, 0)
        break
      case 'front':
        this.camera.position.set(center.x, center.y - d, center.z)
        this.camera.up.set(0, 0, 1)
        break
      case 'side':
        this.camera.position.set(center.x + d, center.y, center.z)
        this.camera.up.set(0, 0, 1)
        break
      case 'isometric':
        this.camera.position.set(center.x + d * 0.7, center.y + d * 0.7, center.z + d * 0.5)
        this.camera.up.set(0, 0, 1)
        break
      case 'overview':
      default:
        this.fitAll()
        return
    }
    this.controls.target.copy(center)
    this.controls.update()
  }

  private buildDebugLabels(): void {
    for (const [id, obj] of this.idToObject) {
      const wp = new THREE.Vector3()
      obj.getWorldPosition(wp)
      const label = makeTextSprite(
        `${id}\n[${wp.x.toFixed(0)},${wp.y.toFixed(0)},${wp.z.toFixed(0)}]`,
        '#93c5fd', 'rgba(0,0,0,0.65)', [900, 160],
      )
      label.position.copy(wp)
      label.position.z += 300
      this.debugGroup.add(label)
    }
  }

  dispose(): void {
    this.loadGeneration += 1
    cancelAnimationFrame(this.raf)
    this.resizeObserver.disconnect()
    this.renderer.domElement.removeEventListener('click', this.onClick)
    this.renderer.dispose()
    this.environment.dispose()
    this.renderer.domElement.remove()
  }

  // ------------------------------------------------------------ internals
  private buildObject(obj: SceneObject): THREE.Object3D | null {
    if (obj.resolve_status === 'unresolved_kinematic' || obj.resolve_status === 'unresolved_missing_ref') {
      return null
    }
    if ((obj.model ?? '').endsWith('.glb')) {
      this.loadGlbObject(obj)
      return null // GLB added asynchronously
    }
    switch (obj.type) {
      case 'warehouse':
        return buildWarehouse(obj)
      case 'conveyor':
        return buildConveyor(obj)
      case 'pallet':
        return buildPallet(obj)
      case 'safety_zone': {
        const g = buildSafetyZone(obj)
        this.safetyZones.push(g)
        return g
      }
      case 'robot': {
        const r = buildMockRobot(obj)
        r.group.userData.objectId = obj.id
        this.idToObject.set(r.gripperId!, this.findChildById(r.group, r.gripperId!) ?? r.group)
        const m = new THREE.Matrix4().fromArray(obj.world_matrix ?? [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1])
        const local = new THREE.Vector3(...r.tcpLocal)
        this.mockTcpWorld = local.applyMatrix4(m)
        return r.group
      }
      case 'gripper':
        return buildGripper(obj)
      default:
        return buildBoxObject(obj)
    }
  }

  private findChildById(root: THREE.Object3D, id: string): THREE.Object3D | null {
    let found: THREE.Object3D | null = null
    root.traverse((o) => {
      if (found) return
      if (o.userData.objectId === id) found = o
    })
    return found
  }

  private attach(obj3d: THREE.Object3D, spec: SceneObject): void {
    if (spec.world_matrix) {
      obj3d.matrix.fromArray(spec.world_matrix)
    } else {
      const q = spec.world_rotation_quaternion
        ? new THREE.Quaternion(...spec.world_rotation_quaternion)
        : new THREE.Quaternion().setFromEuler(
            new THREE.Euler(
              ...((spec.rotation?.rotation_euler_zyx_deg ?? [0, 0, 0]).map(THREE.MathUtils.degToRad) as [number, number, number]),
              'ZYX',
            ),
          )
      obj3d.matrix.compose(
        new THREE.Vector3(...(spec.world_position ?? spec.position)),
        q,
        new THREE.Vector3(...(spec.world_scale ?? [1, 1, 1])),
      )
    }
    obj3d.matrixAutoUpdate = false
    obj3d.updateMatrixWorld(true)
    obj3d.userData.objectId = spec.id
    this.objectsGroup.add(obj3d)
    this.idToObject.set(spec.id, obj3d)
    obj3d.traverse((o) => {
      if ((o as THREE.Mesh).isMesh || (o as THREE.Sprite).isSprite) this.pickMeshes.push(o)
    })
  }

  private loadGlbObject(obj: SceneObject): void {
    const generation = this.loadGeneration
    const cad = obj.properties?.cad_to_world as { scale?: number[]; z_offset_mm?: number } | undefined
    const scale = cad?.scale?.[0] ?? 1000.0
    const zOffset = cad?.z_offset_mm ?? 0
    this.gltfLoader.load(
      obj.model!,
      (gltf) => {
        if (generation !== this.loadGeneration) {
          this.disposeObject(gltf.scene)
          return
        }
        const holder = new THREE.Group()
        holder.userData.objectId = obj.id
        holder.userData.isRealCad = true
        const glb = gltf.scene
        glb.scale.setScalar(scale)
        glb.traverse((o) => {
          const mesh = o as THREE.Mesh
          if (mesh.isMesh) {
            mesh.castShadow = true
            mesh.receiveShadow = true
          }
        })
        const rot = (obj.properties?.device_rotation as [number, number, number]) ?? [0, 0, 0]
        const off = (obj.properties?.geometry_offset as [number, number, number]) ?? [0, 0, 0]
        const pose = new THREE.Group()
        pose.rotation.set(
          THREE.MathUtils.degToRad(rot[0]),
          THREE.MathUtils.degToRad(rot[1]),
          THREE.MathUtils.degToRad(rot[2]),
          'ZYX',
        )
        pose.position.set(off[0], off[1], off[2])
        pose.add(glb)
        holder.add(pose)
        this.attach(holder, obj)
        if (obj.data_class === 'REFERENCE_ONLY') {
          this.idToObject.get(obj.id)!.visible = this.referenceVisible
        }
        this.loadStatus.loaded += 1
        this.emitLoadStatus()
        if (this.loadStatus.loaded === 1 || this.loadStatus.loaded + this.loadStatus.failed.length === this.loadStatus.total) {
          this.fitAll()
        }
      },
      undefined,
      (err) => {
        if (generation !== this.loadGeneration) return
        this.loadStatus.failed.push(obj.name ?? obj.id)
        this.emitLoadStatus()
        console.error(`[SceneViewer] failed to load GLB: ${obj.model}`, err)
        if (this.loadStatus.loaded + this.loadStatus.failed.length === this.loadStatus.total) this.fitAll()
      },
    )
  }

  private buildFrames(spec: SceneSpec): void {
    for (const f of spec.frames) {
      if (f.id === 'tcp_01' || f.resolve_status === 'unresolved_kinematic') {
        if (this.mockTcpWorld) this.addTcpMarker(f.id)
        continue
      }
      if (!f.world_position) continue
      const axes = new THREE.AxesHelper(FRAME_AXES_LEN)
      axes.position.set(...f.world_position)
      if (f.world_rotation_quaternion) {
        axes.setRotationFromQuaternion(
          new THREE.Quaternion(...f.world_rotation_quaternion),
        )
      }
      const label = makeTextSprite(
        f.id === 'robot_base' ? 'ROBOT BASE' : f.id.toUpperCase(),
        '#93c5fd',
        'rgba(0,0,0,0.55)',
        [700, 160],
      )
      label.position.copy(axes.position)
      label.position.z += 700
      const grp = new THREE.Group()
      grp.add(axes)
      grp.add(label)
      this.framesGroup.add(grp)
    }
  }

  private addTcpMarker(id: string): void {
    const grp = new THREE.Group()
    const axes = new THREE.AxesHelper(400)
    axes.position.copy(this.mockTcpWorld!)
    grp.add(axes)
    const dot = new THREE.Mesh(
      new THREE.SphereGeometry(40, 16, 16),
      new THREE.MeshBasicMaterial({ color: 0xf59e0b }),
    )
    dot.position.copy(this.mockTcpWorld!)
    grp.add(dot)
    const label = makeTextSprite('TCP（MOCK 示意 / 未可信）', '#fbbf24', 'rgba(0,0,0,0.6)')
    label.position.copy(this.mockTcpWorld!)
    label.position.z += 600
    grp.add(label)
    grp.userData.objectId = id
    this.framesGroup.add(grp)
    this.idToObject.set(id, grp)
    grp.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) this.pickMeshes.push(o)
    })
  }

  private clearObjects(): void {
    const disposeGroup = (g: THREE.Group) => {
      while (g.children.length) {
        const c = g.children[0]
        g.remove(c)
        this.disposeObject(c)
      }
    }
    disposeGroup(this.objectsGroup)
    disposeGroup(this.framesGroup)
    disposeGroup(this.overlayGroup)
    disposeGroup(this.debugGroup)
    this.transformControls.detach()
    this.robotPivot = null
    this.selectionHelper = null
    this.selectedId = null
  }

  private disposeObject(o: THREE.Object3D): void {
    o.traverse((c) => {
      const mesh = c as THREE.Mesh
      if (mesh.geometry) mesh.geometry.dispose()
      const mat = mesh.material as THREE.Material | THREE.Material[] | undefined
      if (Array.isArray(mat)) mat.forEach((m) => m.dispose())
      else if (mat) mat.dispose()
    })
  }

  private onClick = (e: MouseEvent): void => {
    const rect = this.renderer.domElement.getBoundingClientRect()
    this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1
    this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1
    this.raycaster.setFromCamera(this.pointer, this.camera)
    const hits = this.raycaster.intersectObjects(this.pickMeshes, false)
    let id: string | null = null
    for (const hit of hits) {
      let cur: THREE.Object3D | null = hit.object
      while (cur) {
        if (cur.userData.objectId) {
          id = cur.userData.objectId as string
          break
        }
        cur = cur.parent
      }
      if (id) break
    }
    this.onSelectCb?.(id)
  }

  private onResize = (): void => {
    const w = this.container.clientWidth || 800
    const h = this.container.clientHeight || 600
    const oldAspect = this.camera.aspect
    this.camera.aspect = w / h
    if (this.camera.aspect < oldAspect) {
      const offset = this.camera.position.clone().sub(this.controls.target)
      offset.multiplyScalar(oldAspect / this.camera.aspect)
      this.camera.position.copy(this.controls.target).add(offset)
      this.camera.far = Math.max(this.camera.far, offset.length() * 3)
    }
    this.camera.updateProjectionMatrix()
    this.renderer.setSize(w, h)
  }

  private animate = (): void => {
    this.raf = requestAnimationFrame(this.animate)
    this.controls.update()
    this.renderer.render(this.scene, this.camera)
  }
}
