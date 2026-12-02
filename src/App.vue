<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { Monitor } from 'lucide-vue-next'
import { usePackingStore } from './stores/packingStore'
import TopBar from './components/TopBar.vue'
import LeftControlPanel from './components/LeftControlPanel.vue'
import Viewport3D from './components/Viewport3D.vue'
import RightPanelShell from './components/RightPanelShell.vue'

const store = usePackingStore()

const windowWidth = ref<number>(
  typeof window !== 'undefined' ? window.innerWidth : 1440
)
const dismissNarrowBanner = ref<boolean>(false)

function handleResize() {
  windowWidth.value = window.innerWidth
}

function handleKeyDown(e: KeyboardEvent) {
  const tag = (e.target as HTMLElement | null)?.tagName
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
  if (e.code === 'Space') {
    e.preventDefault()
    store.togglePlay()
  } else if (e.code === 'ArrowRight') {
    store.stepForward()
  } else if (e.code === 'ArrowLeft') {
    store.stepBackward()
  } else if (e.code === 'Escape') {
    store.selectedItemId = null
  }
}

onMounted(() => {
  window.addEventListener('resize', handleResize)
  window.addEventListener('keydown', handleKeyDown)
  // Trigger initial Web Worker verification solve for default 20GP preset
  store.solveBothInWorker()
})

onBeforeUnmount(() => {
  window.removeEventListener('resize', handleResize)
  window.removeEventListener('keydown', handleKeyDown)
  store.dispose()
})
</script>

<template>
  <div class="h-screen w-screen flex flex-col bg-[#0B0F17] text-slate-100 overflow-hidden">
    <!-- Narrow Viewport (<1024px) Non-Blocking Widescreen Advisory Bar -->
    <div
      v-if="windowWidth < 1024 && !dismissNarrowBanner"
      class="bg-slate-900/95 border-b border-amber-500/40 px-4 py-2 flex items-center justify-between gap-3 text-xs text-amber-200 z-50 shrink-0"
    >
      <div class="flex items-center gap-2">
        <Monitor class="w-4 h-4 text-amber-400 shrink-0" />
        <span>
          当前视口宽度 ({{ windowWidth }}px) 低于 1024px，建议使用 1280px+ 桌面宽屏获得最佳 3D 装箱工程交互体验。
        </span>
      </div>
      <button
        type="button"
        @click="dismissNarrowBanner = true"
        class="px-2.5 py-0.5 rounded bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-amber-100 shrink-0 cursor-pointer"
      >
        仍要继续查看
      </button>
    </div>

    <!-- Top Command Bar (48px) -->
    <TopBar />

    <!-- Main 3-Pane Desktop Engineering Workbench -->
    <div class="flex-1 flex min-h-0 overflow-hidden">
      <LeftControlPanel v-show="!store.leftCollapsed" />
      <Viewport3D />
      <RightPanelShell v-show="!store.rightCollapsed" />
    </div>
  </div>
</template>
