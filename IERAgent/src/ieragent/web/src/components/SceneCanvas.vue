<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { SceneViewer } from '../scene/SceneViewer'
import type { ModelLoadStatus } from '../scene/SceneViewer'
import type { SceneSpec } from '../types/scene'

const props = defineProps<{
  scene: SceneSpec | null
  selectedId: string | null
  showAxes: boolean
  showFrames: boolean
  showSafety: boolean
}>()

const emit = defineEmits<{
  (e: 'select', id: string | null): void
  (e: 'load-status', status: ModelLoadStatus): void
}>()

const container = ref<HTMLDivElement | null>(null)
let viewer: SceneViewer | null = null

onMounted(() => {
  if (container.value) {
    viewer = new SceneViewer(container.value)
    viewer.setOnSelect((id) => emit('select', id))
    viewer.setOnLoadStatus((status) => emit('load-status', status))
    if (props.scene) viewer.loadScene(props.scene)
    viewer.setShowWorldAxes(props.showAxes)
    viewer.setShowLocalFrames(props.showFrames)
    viewer.setShowSafetyZones(props.showSafety)
  }
})

watch(
  () => props.scene,
  (s) => {
    if (s && viewer) viewer.loadScene(s)
  },
)

watch(
  () => props.selectedId,
  (id) => viewer?.selectObject(id),
)

watch(
  () => props.showAxes,
  (v) => viewer?.setShowWorldAxes(v),
)
watch(
  () => props.showFrames,
  (v) => viewer?.setShowLocalFrames(v),
)
watch(
  () => props.showSafety,
  (v) => viewer?.setShowSafetyZones(v),
)

onBeforeUnmount(() => {
  viewer?.dispose()
  viewer = null
})

defineExpose({
  resetView: () => viewer?.resetView(),
  fitAll: () => viewer?.fitAll(),
  setDebugMode: (v: boolean) => viewer?.setDebugMode(v),
  setCameraPreset: (name: string) => viewer?.setCameraPreset(name),
  setShowReference: (v: boolean) => viewer?.setShowReference(v),
  setRobotRotation: (d: number) => viewer?.setRobotRotation(d),
  setDragEnabled: (v: boolean) => viewer?.setDragEnabled(v),
  setTransformMode: (m: string) => viewer?.setTransformMode(m as 'translate' | 'rotate' | 'scale'),
  getModifiedTransforms: () => viewer?.getModifiedTransforms() ?? {},
  clearModified: () => viewer?.clearModified(),
})
</script>

<template>
  <div ref="container" class="canvas"></div>
</template>
