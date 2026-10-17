<script setup lang="ts">
import { computed } from 'vue'
import type { SceneObject, Frame, Vec3, Quat } from '../types/scene'

const props = defineProps<{
  object: SceneObject | null
  frame: Frame | null
}>()
const emit = defineEmits<{ (e: 'close'): void }>()

function vec(value: Vec3 | null | undefined): string {
  return value ? `[${value.map(number => Number(number).toFixed(1)).join(', ')}]` : '—'
}

function quat(value: Quat | null | undefined): string {
  return value ? `[${value.map(number => Number(number).toFixed(4)).join(', ')}]` : '—'
}

function text(value: unknown): string {
  if (Array.isArray(value)) return value.map(String).join(' / ')
  return value === undefined || value === null || value === '' ? '—' : String(value)
}

function resolveLabel(status?: string): string {
  if (status === 'resolved') return '已解析'
  if (status === 'unresolved_kinematic') return '运动学待接入'
  if (status === 'unresolved_missing_ref') return '坐标引用缺失'
  return status ? `待解析（${status}）` : '待解析'
}

const rotationText = computed(() => {
  const rotation = props.object?.rotation ?? props.frame?.rotation
  if (!rotation) return '—'
  if (rotation.rotation_euler_zyx_deg) return `${vec(rotation.rotation_euler_zyx_deg)}°（ZYX）`
  if (rotation.rotation_quaternion) return `${quat(rotation.rotation_quaternion)}（四元数）`
  return '—'
})
const sourcePath = computed(() => props.object?.properties?.cad_source_path ?? props.object?.cad_source_path)
const productName = computed(() => props.object?.properties?.cad_product_name ?? props.object?.cad_product_name)
const instancePath = computed(() => props.object?.properties?.cad_instance_path ?? props.object?.cad_instance_path)
const bounds = computed(() => props.object?.properties?.world_bounds_mm ?? props.object?.world_bounds_mm)
const cadScale = computed(() => props.object?.properties?.cad_to_world?.scale)
</script>

<template>
  <aside class="panel right">
    <div class="panel-heading">
      <h2>{{ frame && !object ? '坐标系详情' : '对象详情' }}</h2>
      <button class="icon-button" aria-label="收起对象详情" @click="emit('close')">×</button>
    </div>
    <template v-if="object">
      <div class="inspector-title">{{ object.name ?? object.id }}</div>
      <div class="section">
        <dl class="kv">
          <dt>对象 ID</dt><dd>{{ object.id }}</dd>
          <dt>对象类型</dt><dd>{{ object.type }}</dd>
          <dt>父坐标系</dt><dd>{{ object.parent }}</dd>
          <dt>资料来源</dt><dd>{{ object.source === 'cad' ? 'CAD 资料' : object.source }}</dd>
          <dt>数据类别</dt><dd>{{ object.data_class ?? '—' }}</dd>
          <dt>资料追溯</dt>
          <dd><span class="tag" :class="object.trusted ? 'trusted' : ''">{{ object.trusted ? '可追溯' : '待核对' }}</span></dd>
          <dt>姿态解析</dt><dd>{{ resolveLabel(object.resolve_status) }}</dd>
        </dl>
        <p class="panel-hint">资料可追溯表示具有 CAD 来源，不代表现场位置已标定或机器人运行已验证。</p>
      </div>

      <div v-if="object.source === 'cad' || sourcePath || productName" class="section">
        <h3>CAD 源资料</h3>
        <dl class="kv stacked">
          <dt>源文件路径</dt><dd>{{ text(sourcePath) }}</dd>
          <dt>产品名称</dt><dd>{{ text(productName) }}</dd>
          <dt>装配路径</dt><dd>{{ text(instancePath) }}</dd>
          <dt v-if="object.model">显示模型</dt><dd v-if="object.model">{{ object.model }}</dd>
          <dt v-if="cadScale">CAD → 场景缩放</dt><dd v-if="cadScale">{{ vec(cadScale) }}</dd>
        </dl>
      </div>

      <div class="section">
        <h3>局部变换 · 相对 {{ object.parent }}</h3>
        <dl class="kv">
          <dt>位置 / mm</dt><dd>{{ vec(object.position) }}</dd>
          <dt>旋转</dt><dd>{{ rotationText }}</dd>
          <dt>缩放</dt><dd>{{ vec(object.scale) }}</dd>
          <dt v-if="object.dimensions">尺寸 / mm</dt><dd v-if="object.dimensions">{{ vec(object.dimensions) }}</dd>
        </dl>
      </div>

      <div class="section">
        <h3>CAD 装配坐标 · mm / Z 向上</h3>
        <dl class="kv">
          <dt>装配位置 / mm</dt><dd>{{ vec(object.world_position) }}</dd>
          <dt>旋转四元数</dt><dd>{{ quat(object.world_rotation_quaternion) }}</dd>
          <dt>装配缩放</dt><dd>{{ vec(object.world_scale) }}</dd>
        </dl>
        <p v-if="object.resolve_status !== 'resolved'" class="panel-hint">该对象的装配位姿尚未解析，请核对父坐标引用与来源数据。</p>
      </div>

      <div v-if="object.source === 'cad' || bounds" class="section">
        <h3>装配包围盒</h3>
        <dl class="kv">
          <dt>最小值 / mm</dt><dd>{{ vec(bounds?.min) }}</dd>
          <dt>最大值 / mm</dt><dd>{{ vec(bounds?.max) }}</dd>
        </dl>
        <p class="panel-hint">源 CAD 装配的几何边界。拖动编辑后以保存的布局记录为准。</p>
      </div>
    </template>

    <template v-else-if="frame">
      <div class="inspector-title">{{ frame.id }}</div>
      <div class="section">
        <dl class="kv">
          <dt>父坐标系</dt><dd>{{ frame.parent }}</dd>
          <dt>局部位置 / mm</dt><dd>{{ vec(frame.position) }}</dd>
          <dt>局部旋转</dt><dd>{{ rotationText }}</dd>
          <dt>装配位置 / mm</dt><dd>{{ vec(frame.world_position) }}</dd>
          <dt>旋转四元数</dt><dd>{{ quat(frame.world_rotation_quaternion) }}</dd>
          <dt>姿态解析</dt><dd>{{ resolveLabel(frame.resolve_status) }}</dd>
          <dt>资料来源</dt><dd>{{ frame.source === 'cad' ? 'CAD 资料' : frame.source ?? '—' }}</dd>
          <dt>资料追溯</dt><dd>{{ frame.trusted === true ? '可追溯' : '待核对' }}</dd>
        </dl>
        <p class="panel-hint">坐标来自 CAD 装配，未进行现场标定。</p>
      </div>
    </template>

    <div v-else class="empty-state">
      <div class="empty-icon" aria-hidden="true">⌖</div>
      <p>选择设备或装配部件</p>
      <span class="muted small">点击 3D 模型或设备列表，查看 CAD 来源、装配路径和几何边界。</span>
    </div>
  </aside>
</template>
