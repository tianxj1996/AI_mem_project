export type Vec3 = [number, number, number]
export type Quat = [number, number, number, number]

export interface Bounds3 {
  min: Vec3
  max: Vec3
}

export interface ModelLoadStatus {
  total: number
  loaded: number
  failed: string[]
}

export interface CADProperties extends Record<string, unknown> {
  cad_source_path?: string
  cad_product_name?: string
  cad_instance_path?: string | string[]
  world_bounds_mm?: Bounds3
  cad_to_world?: { scale?: Vec3; z_offset_mm?: number; [key: string]: unknown }
}

export interface Rotation {
  rotation_euler_zyx_deg?: Vec3
  rotation_quaternion?: Quat
}

export interface SceneObject {
  id: string
  type: string
  name?: string
  parent: string
  position: Vec3
  rotation: Rotation
  scale?: Vec3
  dimensions?: Vec3 | null
  model?: string
  coordinate_frame?: string
  source: string
  data_class?: 'REAL_CAD' | 'REAL_LAYOUT' | 'MOCK' | 'UNRESOLVED' | 'REFERENCE_ONLY' | string
  properties?: CADProperties
  cad_source_path?: string
  cad_product_name?: string
  cad_instance_path?: string | string[]
  world_bounds_mm?: Bounds3
  world_position: Vec3 | null
  world_rotation_quaternion: Quat | null
  world_scale: Vec3 | null
  world_matrix: number[] | null
  resolve_status: 'resolved' | 'unresolved_kinematic' | 'unresolved_missing_ref' | string
  trusted: boolean
}

export interface Frame {
  id: string
  type: string
  parent: string
  position: Vec3
  rotation: Rotation
  properties?: Record<string, unknown>
  source?: string
  world_position?: Vec3 | null
  world_rotation_quaternion?: Quat | null
  world_matrix?: number[] | null
  resolve_status?: string
  trusted?: boolean
}

export interface SceneSpec {
  schema_version: string
  name: string
  description?: string
  source: string
  units?: Record<string, string>
  world_frame: {
    id: string
    position?: Vec3
    rotation_euler_zyx_deg?: Vec3
    convention?: string
  }
  objects: SceneObject[]
  frames: Frame[]
  constraints?: Record<string, unknown>
}

export interface SceneReport {
  scene?: string
  generated_at?: string
  source?: string
  source_sha256?: string
  stats?: { object_count: number; frame_count: number; resolved_count: number; unresolved_count: number }
  errors: unknown[]
  warnings: unknown[]
  notes?: string[]
  validation?: { scene?: { valid: boolean; error_count: number; warning_count: number } }
}
