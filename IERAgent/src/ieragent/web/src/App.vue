<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import SceneCanvas from './components/SceneCanvas.vue'
import ObjectList from './components/ObjectList.vue'
import ObjectInspector from './components/ObjectInspector.vue'
import StatusBar from './components/StatusBar.vue'
import type { SceneSpec, SceneReport, SceneObject, Frame, ModelLoadStatus } from './types/scene'

const scene = ref<SceneSpec | null>(null)
const report = ref<SceneReport | null>(null)
const selectedId = ref<string | null>(null)
const loadError = ref<string | null>(null)
const modelLoad = ref<ModelLoadStatus | null>(null)
const showAxes = ref(true)
const showFrames = ref(false)
const showSafety = ref(true)
const debugMode = ref(false)
const compact = ref(window.innerWidth < 1280)
const showList = ref(!compact.value)
const showInspector = ref(!compact.value)
const canvasRef = ref<InstanceType<typeof SceneCanvas> | null>(null)
const dragMode = ref(false)
const transformMode = ref<'translate' | 'rotate'>('translate')
const savedJson = ref('')
const saveState = ref<'idle' | 'saving' | 'success' | 'error'>('idle')
const saveMessage = ref('')
const copyMessage = ref('')

const selectedObject = computed<SceneObject | null>(
  () => scene.value?.objects.find((o) => o.id === selectedId.value) ?? null,
)
const selectedFrame = computed<Frame | null>(
  () => scene.value?.frames.find((f) => f.id === selectedId.value) ?? null,
)
const structureValid = computed(() => Boolean(report.value?.validation?.scene?.valid && !report.value?.errors?.length))
const sourceLabel = computed(() => scene.value?.source === 'cad' ? 'CAD 资料' : scene.value?.source ?? '加载资料中')
const loadComplete = computed(() => modelLoad.value && modelLoad.value.loaded + modelLoad.value.failed.length >= modelLoad.value.total)

function updateViewport() {
  const nextCompact = window.innerWidth < 1280
  if (nextCompact !== compact.value) {
    compact.value = nextCompact
    showList.value = !nextCompact
    showInspector.value = !nextCompact
  }
}

function togglePanel(panel: 'list' | 'inspector') {
  if (panel === 'list') {
    showList.value = !showList.value
    if (compact.value && showList.value) showInspector.value = false
  } else {
    showInspector.value = !showInspector.value
    if (compact.value && showInspector.value) showList.value = false
  }
}

function selectObject(id: string | null) {
  selectedId.value = id
}

function selectFromList(id: string) {
  selectedId.value = id
  if (compact.value) {
    showList.value = false
    showInspector.value = true
  }
}

function onDragToggle() {
  dragMode.value = !dragMode.value
  canvasRef.value?.setDragEnabled(dragMode.value)
}

function onTransformMode(mode: 'translate' | 'rotate') {
  transformMode.value = mode
  canvasRef.value?.setTransformMode(mode)
}

async function savePositions() {
  const objects = canvasRef.value?.getModifiedTransforms() ?? {}
  const payload = {
    scene: scene.value?.name ?? 'scene',
    source_sha256: scene.value?.constraints?.source_sha256,
    count: Object.keys(objects).length,
    objects,
  }
  savedJson.value = JSON.stringify(payload, null, 2)
  saveState.value = 'saving'
  saveMessage.value = '正在保存布局改动…'
  copyMessage.value = ''
  try {
    const response = await fetch('/api/save-positions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
    if (!response.ok) throw new Error(`HTTP ${response.status} ${response.statusText}`.trim())
    saveState.value = 'success'
    saveMessage.value = `已保存 ${payload.count} 个对象的布局改动。`
  } catch (error) {
    saveState.value = 'error'
    saveMessage.value = `保存失败：${error instanceof Error ? error.message : '服务不可用'}。可复制下方 JSON 保留改动。`
  }
}

async function copyPositions() {
  try {
    await navigator.clipboard.writeText(savedJson.value)
    copyMessage.value = 'JSON 已复制'
  } catch {
    copyMessage.value = '请在文本框中全选并复制 JSON'
  }
}

async function fetchJson<T>(urls: string[]): Promise<T | null> {
  for (const url of urls) {
    try {
      const response = await fetch(url, { cache: 'no-store' })
      if (response.ok) return await response.json() as T
    } catch {
      // A static export can serve the viewer when the local API is unavailable.
    }
  }
  return null
}

onMounted(async () => {
  window.addEventListener('resize', updateViewport)
  const loadedScene = await fetchJson<SceneSpec>(['/api/scene', '/scene.json'])
  if (loadedScene) scene.value = loadedScene
  else loadError.value = '场景资料加载失败，请检查本地服务。'
  const loadedReport = await fetchJson<SceneReport>(['/api/scene/report', '/scene_report.json'])
  if (loadedReport && loadedReport.scene === loadedScene?.name
    && loadedReport.stats?.object_count === loadedScene?.objects.length
    && loadedReport.stats?.frame_count === loadedScene?.frames.length
    && (loadedScene?.source !== 'cad' || (loadedReport.source_sha256
      && loadedReport.source_sha256 === loadedScene.constraints?.source_sha256))
    && typeof loadedReport.validation?.scene?.valid === 'boolean') {
    report.value = loadedReport
  }
})

onBeforeUnmount(() => window.removeEventListener('resize', updateViewport))
</script>

<template>
  <div class="app">
    <header class="header">
      <div class="header-title">
        <div>
          <span class="eyebrow">IERAgent · 建模组 DOC</span>
          <h1>码垛工作站数字孪生</h1>
        </div>
        <div class="header-badges">
          <span class="badge cad">{{ sourceLabel }}</span>
          <span class="badge">CAD 静态孪生</span>
          <span class="badge warn">未连接现场</span>
          <span v-if="report" class="badge" :class="structureValid ? 'ok' : 'err'">
            结构校验：{{ structureValid ? '通过' : '未通过' }}
          </span>
          <span v-else-if="scene" class="badge warn">结构待校验</span>
        </div>
      </div>
      <div class="toolbar" aria-label="场景工具栏">
        <div class="tool-group">
          <button :class="{ active: showList }" :aria-pressed="showList" @click="togglePanel('list')">设备列表</button>
          <button :class="{ active: showInspector }" :aria-pressed="showInspector" @click="togglePanel('inspector')">对象详情</button>
        </div>
        <div class="tool-group" aria-label="视角">
          <button @click="canvasRef?.fitAll()">工作站总览</button>
          <button @click="canvasRef?.resetView()">重置视角</button>
          <button @click="canvasRef?.setCameraPreset('top')">俯视</button>
          <button @click="canvasRef?.setCameraPreset('front')">前视</button>
          <button @click="canvasRef?.setCameraPreset('side')">侧视</button>
          <button @click="canvasRef?.setCameraPreset('isometric')">等轴</button>
        </div>
        <div class="tool-group" aria-label="显示选项">
          <button :class="{ active: showAxes }" :aria-pressed="showAxes" @click="showAxes = !showAxes">装配坐标轴</button>
          <button :class="{ active: showFrames }" :aria-pressed="showFrames" @click="showFrames = !showFrames">局部坐标系</button>
          <button v-if="scene?.objects.some(object => object.type === 'safety_zone')" :class="{ active: showSafety }" :aria-pressed="showSafety" @click="showSafety = !showSafety">区域显示</button>
          <button :class="{ active: debugMode }" :aria-pressed="debugMode" @click="debugMode = !debugMode; canvasRef?.setDebugMode(debugMode)">布局辅助</button>
        </div>
        <div class="tool-group" aria-label="布局编辑">
          <button :class="{ active: dragMode }" :aria-pressed="dragMode" @click="onDragToggle()">拖动编辑</button>
          <template v-if="dragMode">
            <button :class="{ active: transformMode === 'translate' }" @click="onTransformMode('translate')">移动</button>
            <button :class="{ active: transformMode === 'rotate' }" @click="onTransformMode('rotate')">旋转</button>
            <button class="primary" :disabled="saveState === 'saving'" @click="savePositions()">{{ saveState === 'saving' ? '保存中…' : '保存位置' }}</button>
          </template>
        </div>
      </div>
      <p v-if="loadError" class="header-error" role="alert">{{ loadError }}</p>
    </header>

    <main class="main" :class="{ 'with-list': showList, 'with-inspector': showInspector }">
      <ObjectList
        v-show="showList"
        class="list-panel"
        :objects="scene?.objects ?? []"
        :frames="scene?.frames ?? []"
        :selected-id="selectedId"
        @select="selectFromList"
        @close="showList = false"
      />
      <div class="center">
        <SceneCanvas
          ref="canvasRef"
          :scene="scene"
          :selected-id="selectedId"
          :show-axes="showAxes"
          :show-frames="showFrames"
          :show-safety="showSafety"
          @select="selectObject"
          @load-status="modelLoad = $event"
        />
        <div class="canvas-context">
          <span>CAD 装配坐标 · mm / Z 向上</span>
          <span v-if="modelLoad" :class="{ 'text-error': modelLoad.failed.length }" role="status">
            {{ loadComplete ? '模型资源' : '正在加载模型' }} {{ modelLoad.loaded }} / {{ modelLoad.total }}
            <template v-if="modelLoad.failed.length"> · {{ modelLoad.failed.length }} 项失败</template>
          </span>
        </div>
        <div v-if="modelLoad?.failed.length" class="canvas-error" role="alert">
          部分 CAD 模型未加载：{{ modelLoad.failed.join('、') }}。请检查模型资源后刷新。
        </div>
        <div v-if="selectedId" class="selection-chip">
          <span>{{ selectedObject?.name ?? selectedFrame?.id ?? selectedId }}</span>
          <button @click="showInspector = true; compact && (showList = false)">查看详情</button>
          <button class="icon-button" aria-label="取消选择" @click="selectedId = null">×</button>
        </div>
        <div v-if="dragMode" class="edit-notice">布局编辑 · 选择对象后使用操作轴{{ transformMode === 'translate' ? '移动' : '旋转' }}，完成后保存位置。</div>
      </div>
      <ObjectInspector
        v-show="showInspector"
        class="inspector-panel"
        :object="selectedObject"
        :frame="selectedFrame"
        @close="showInspector = false"
      />
    </main>

    <StatusBar :report="report" :scene="scene" />

    <section v-if="savedJson" class="save-panel" aria-label="布局保存结果">
      <div class="save-head">
        <strong :class="{ 'text-error': saveState === 'error' }" role="status">{{ saveMessage }}</strong>
        <button class="icon-button" aria-label="关闭保存结果" @click="savedJson = ''">×</button>
      </div>
      <p class="small muted">保存的是布局编辑记录。CAD 源文件保持原装配内容。</p>
      <textarea readonly aria-label="布局改动 JSON" :value="savedJson" @focus="($event.target as HTMLTextAreaElement).select()"></textarea>
      <div class="save-actions">
        <button @click="copyPositions()">复制 JSON</button>
        <button v-if="saveState === 'error'" @click="savePositions()">重试保存</button>
        <span class="small muted" role="status">{{ copyMessage }}</span>
      </div>
    </section>
  </div>
</template>
