<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import {
  AlertCircle,
  CheckCircle2,
  Info,
  Monitor,
  X,
} from 'lucide-vue-next'
import { usePackingStore } from './stores/packingStore'
import TopBar from './components/TopBar.vue'
import LeftControlPanel from './components/LeftControlPanel.vue'
import Viewport3D from './components/Viewport3D.vue'
import RightAnalysisPanel from './components/RightAnalysisPanel.vue'
import SkuEditorModal from './components/SkuEditorModal.vue'
import AlgorithmModal from './components/AlgorithmModal.vue'

const store = usePackingStore()

const windowWidth = ref<number>(
  typeof window !== 'undefined' ? window.innerWidth : 1440
)
const dismissNarrowBanner = ref<boolean>(false)

function handleResize() {
  windowWidth.value = window.innerWidth
}

function handleKeyDown(e: KeyboardEvent) {
  if (e.code === 'Escape') {
    store.clearSelectionsOrModal()
    return
  }

  const tag = (e.target as HTMLElement | null)?.tagName
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
  if (store.isSkuModalOpen || store.isAlgoModalOpen) return

  if (e.code === 'Space') {
    e.preventDefault()
    store.togglePlay()
  } else if (e.code === 'ArrowRight') {
    store.stepForward()
  } else if (e.code === 'ArrowLeft') {
    store.stepBackward()
  } else if (!e.ctrlKey && !e.metaKey && !e.altKey) {
    const key = e.key.toLowerCase()
    if (key === '1' || key === 'r') {
      store.triggerCameraPreset('iso')
    } else if (key === '2') {
      store.triggerCameraPreset('top')
    } else if (key === '3') {
      store.triggerCameraPreset('side')
    } else if (key === '4') {
      store.triggerCameraPreset('door')
    } else if (key === 'x') {
      store.xrayMode = !store.xrayMode
    } else if (key === 'c') {
      store.showCog = !store.showCog
    }
  }
}

onMounted(() => {
  window.addEventListener('resize', handleResize)
  window.addEventListener('keydown', handleKeyDown)
  store.solveBothInWorker()
})

onBeforeUnmount(() => {
  window.removeEventListener('resize', handleResize)
  window.removeEventListener('keydown', handleKeyDown)
  store.dispose()
})
</script>

<template>
  <div class="h-screen w-screen flex flex-col bg-[#0B0F17] text-slate-100 overflow-hidden relative">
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

    <!-- Global Non-Blocking Dark Toast Banner (docked cleanly above bottom playback console, zero overlap with top-left inspector chip) -->
    <div
      v-if="store.toast"
      role="status"
      :class="[
        'fixed bottom-[92px] left-1/2 -translate-x-1/2 z-50 max-w-[90vw] px-3.5 py-2 rounded-lg border shadow-2xl backdrop-blur-xl flex items-center gap-2 text-xs',
        store.toast.type === 'error'
          ? 'bg-rose-950/95 border-rose-500/60 text-rose-100'
          : store.toast.type === 'success'
            ? 'bg-emerald-950/95 border-emerald-500/55 text-emerald-100'
            : 'bg-slate-900/95 border-cyan-500/50 text-cyan-100',
      ]"
    >
      <AlertCircle
        v-if="store.toast.type === 'error'"
        class="w-4 h-4 text-rose-400 shrink-0"
      />
      <CheckCircle2
        v-else-if="store.toast.type === 'success'"
        class="w-4 h-4 text-emerald-400 shrink-0"
      />
      <Info v-else class="w-4 h-4 text-cyan-400 shrink-0" />
      <span>{{ store.toast.text }}</span>
      <button
        type="button"
        @click="store.clearToast()"
        class="p-0.5 rounded hover:bg-white/10 text-slate-300 cursor-pointer ml-1"
      >
        <X class="w-3.5 h-3.5" />
      </button>
    </div>

    <!-- Main 3-Pane Desktop Engineering Workbench -->
    <div class="flex-1 flex min-h-0 overflow-hidden">
      <LeftControlPanel v-show="!store.leftCollapsed" />
      <Viewport3D />
      <RightAnalysisPanel v-show="!store.rightCollapsed" />
    </div>

    <!-- Modals -->
    <SkuEditorModal />
    <AlgorithmModal />
  </div>
</template>
