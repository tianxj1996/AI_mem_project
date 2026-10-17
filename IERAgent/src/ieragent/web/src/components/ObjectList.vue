<script setup lang="ts">
import { computed, ref } from 'vue'
import type { SceneObject, Frame } from '../types/scene'

const props = defineProps<{
  objects: SceneObject[]
  frames: Frame[]
  selectedId: string | null
}>()
const emit = defineEmits<{ (e: 'select', id: string): void; (e: 'close'): void }>()
const search = ref('')
const showFrames = ref(false)
const filteredObjects = computed(() => {
  const query = search.value.trim().toLocaleLowerCase()
  return props.objects.filter(object => !query || [object.name, object.id, object.properties?.cad_product_name].some(value => String(value ?? '').toLocaleLowerCase().includes(query)))
})
const typeLabel: Record<string, string> = {
  warehouse: '厂房', robot: '机器人', conveyor: '输送线', pallet: '托盘', product: '工件',
  gripper: '夹具', safety_zone: '区域', obstacle: '装配部件', reference_frame: '坐标系',
  equipment: '设备', assembly: '装配', cad_assembly: 'CAD 装配',
}
</script>

<template>
  <aside class="panel">
    <div class="panel-heading">
      <h2>设备与装配 <span class="count">{{ objects.length }}</span></h2>
      <button class="icon-button" aria-label="收起设备列表" @click="emit('close')">×</button>
    </div>
    <label class="search-field">
      <span class="sr-only">搜索名称或 CAD 产品</span>
      <input v-model="search" type="search" placeholder="搜索设备或 CAD 产品…" />
    </label>
    <p class="panel-hint">点击对象定位资料，拖动画面查看装配。</p>
    <div class="object-items" role="list" aria-label="场景对象">
      <button
        v-for="object in filteredObjects"
        :key="object.id"
        class="obj-item"
        :class="{ selected: object.id === selectedId }"
        :aria-pressed="object.id === selectedId"
        @click="emit('select', object.id)"
      >
        <span class="row">
          <span class="name">{{ object.name ?? object.id }}</span>
          <span class="tag">{{ typeLabel[object.type] ?? object.type }}</span>
        </span>
        <span class="meta">{{ object.source === 'cad' ? 'CAD 资料' : object.source }} · {{ object.id }}</span>
        <span class="row object-tags">
          <span v-if="object.trusted" class="tag trusted">资料可追溯</span>
          <span v-else class="tag">资料待核对</span>
          <span class="tag" :class="object.resolve_status === 'resolved' ? '' : 'untrusted'">{{ object.resolve_status === 'resolved' ? '已解析' : '位姿待解析' }}</span>
        </span>
      </button>
      <p v-if="!filteredObjects.length" class="muted small">{{ objects.length ? '没有匹配的设备。' : '正在等待场景资料。' }}</p>
    </div>
    <button v-if="frames.length" class="frame-toggle" :aria-expanded="showFrames" @click="showFrames = !showFrames">
      <span>{{ showFrames ? '▾' : '▸' }} 坐标系</span><span class="count">{{ frames.length }}</span>
    </button>
    <div v-if="showFrames" class="object-items">
      <button
        v-for="frame in frames"
        :key="frame.id"
        class="obj-item"
        :class="{ selected: frame.id === selectedId }"
        :aria-pressed="frame.id === selectedId"
        @click="emit('select', frame.id)"
      >
        <span class="row"><span class="name">{{ frame.id }}</span><span class="tag">坐标系</span></span>
        <span class="meta">父坐标系 {{ frame.parent }} · {{ frame.resolve_status === 'resolved' ? '已解析' : '待解析' }}</span>
      </button>
    </div>
  </aside>
</template>
