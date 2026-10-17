<script setup lang="ts">
import { computed } from 'vue'
import type { SceneSpec, SceneReport } from '../types/scene'

const props = defineProps<{
  scene: SceneSpec | null
  report: SceneReport | null
}>()
const resolvedObjects = computed(() => props.scene?.objects.filter(object => object.resolve_status === 'resolved').length ?? 0)
const sceneValid = computed(() => props.report ? Boolean(props.report.validation?.scene?.valid && !props.report.errors?.length) : null)
</script>

<template>
  <footer class="statusbar">
    <div class="status-row">
      <span>设备 / 部件 <b>{{ scene?.objects.length ?? '—' }}</b></span>
      <span>已解析 <b>{{ scene ? resolvedObjects : '—' }}</b></span>
      <span>坐标系 <b>{{ scene?.frames.length ?? '—' }}</b></span>
      <span v-if="sceneValid !== null">结构校验 <b :class="sceneValid ? 'text-ok' : 'text-error'">{{ sceneValid ? '通过' : '未通过' }}</b></span>
      <span v-else>结构报告待校验</span>
      <span v-if="report && ((report.errors?.length ?? 0) || (report.warnings?.length ?? 0))">错误 {{ report.errors?.length ?? 0 }} · 提示 {{ report.warnings?.length ?? 0 }}</span>
      <span class="interaction-hint">左键旋转 · 滚轮缩放 · 右键平移</span>
    </div>
    <div class="status-scope">
      <span class="connection-dot" aria-hidden="true"></span>
      <span>CAD 静态孪生 · 结构校验仅覆盖场景数据；现场、运动学、碰撞、节拍与安全未验证。</span>
      <details v-if="report?.notes?.length" class="report-notes">
        <summary>报告说明</summary>
        <div class="report-notes-content"><p v-for="(note, index) in report.notes" :key="index">{{ note }}</p></div>
      </details>
    </div>
  </footer>
</template>
