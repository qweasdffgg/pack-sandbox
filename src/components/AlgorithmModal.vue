<script setup lang="ts">
import {
  BookOpen,
  Cpu,
  Keyboard,
  ShieldCheck,
  X,
} from 'lucide-vue-next'
import { usePackingStore } from '../stores/packingStore'

const store = usePackingStore()

const ALGO_TIERS = [
  {
    name: '层砌基线 (layer-baseline)',
    badge: '对照组 · 毫秒级',
    badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/35',
    strategy: '按货箱长度/体积降序，沿货厢 X 轴推进经典 Shelf / Guillotine 垂直切片，切片内逐行逐层码放。',
    speed: '1 ~ 15 ms',
    pros: '码垛截面规整，适合作为工程基线直观衡量高级算法的容积提升幅度。',
  },
  {
    name: '极点法 (extreme-point)',
    badge: '主力求解 · 毫秒级',
    badgeClass: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/35',
    strategy: '基于 Crainic 6 点正交投影极点集合 + 整数残余空间剪枝，综合打分（靠里优先、低重心、墙/箱紧致贴合、左右对称重心平衡），并行尝试 3 种确定性排序择优。',
    speed: '2 ~ 30 ms',
    pros: '日常交互与约束实时调整的黄金主力，毫秒响应且利用率大幅领先层砌基线。',
  },
  {
    name: '极点模拟退火 (ep-annealing)',
    badge: '元启发式 · 1.5s 预算',
    badgeClass: 'bg-violet-500/15 text-violet-300 border-violet-500/40',
    strategy: '以极点法最优解为热启动，在 Web Worker 内以 Mulberry32 确定性种子运行模拟退火 + 邻域搜索（未装件提权、跨 SKU 交换、2-opt 段翻转、局部姿态偏好扰动）。',
    speed: '100 ~ 1500 ms',
    pros: '严格保证装车件数与空间利用率均不劣于极点法，显著压缩重心偏载并攻克满载瓶颈。',
  },
]

const PHYSICS_RULES = [
  {
    title: '1. 整数毫米越界校验',
    desc: '全链路坐标与外形尺寸采用毫米整数 (mm)，零浮点误差，严格满足 0 ≤ pos 且 pos + dim ≤ 货厢内廓。',
  },
  {
    title: '2. 精确 AABB 零碰撞',
    desc: '任意两件已装货箱在 X、Y、Z 至少一轴严格分离，绝无穿模重叠；3D 渲染层每件向内收缩 2mm 防视觉粘连。',
  },
  {
    title: '3. X-Z 投影精确支撑比',
    desc: 'y = 0 落底支撑比为 100%；y > 0 时精确累加正下方顶面 X-Z 交集面积占比，必须 ≥ minSupportRatio（默认 75%）。',
  },
  {
    title: '4. 易碎保护与直接荷载分摊',
    desc: '易碎件顶面强制禁止直接上压；耐压件按接触面积占比分摊正上方货物重量，累计直接顶压严禁超过 maxTopLoadKg。',
  },
  {
    title: '5. 三维重心安全区 (CoG)',
    desc: '按每件几何中心以重量加权计算三维重心 (X, Y, Z)，校验 X/Z 偏离比落入安全区（默认 ±15% / ±10%）。',
  },
  {
    title: '6. Mulberry32 确定性复现',
    desc: '随机货单生成与模拟退火邻域采样均由可传入 Seed 驱动，同参数同种子求解结果 JSON 100% 比特级一致。',
  },
]

const SHORTCUTS = [
  { keys: ['Space'], desc: '播放 / 暂停逐件装车动画回放' },
  { keys: ['←', '→'], desc: '逐件回退 1 步 / 前进 1 步' },
  { keys: ['1', '2', '3', '4'], desc: '切换等轴测 / 俯视 / 侧视 / 车门视角' },
  { keys: ['R'], desc: '一键复位至默认等轴测全景视角' },
  { keys: ['X', 'C'], desc: '切换 X-Ray 透视 / 三维重心球显示' },
  { keys: ['Esc'], desc: '关闭弹窗或取消 3D 选中 / SKU 高亮' },
]
</script>

<template>
  <Teleport to="body">
    <div
      v-if="store.isAlgoModalOpen"
      @click.self="store.isAlgoModalOpen = false"
      class="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
    >
      <div
        class="w-full max-w-3xl max-h-[86vh] flex flex-col bg-[#0c1322]/96 backdrop-blur-xl border border-slate-700/90 rounded-xl shadow-2xl overflow-hidden text-xs"
      >
        <!-- Header -->
        <div
          class="flex items-center justify-between px-4 py-3 bg-[#080d18] border-b border-slate-800 shrink-0"
        >
          <div class="flex items-center gap-2">
            <BookOpen class="w-4 h-4 text-cyan-400" />
            <h3 class="text-sm font-semibold text-slate-100">
              智途 3D 智能装箱沙盘 · 算法原理与工程约束说明
            </h3>
          </div>
          <button
            type="button"
            @click="store.isAlgoModalOpen = false"
            class="p-1 rounded text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <X class="w-4 h-4" />
          </button>
        </div>

        <!-- Scrollable 3 Sections -->
        <div class="flex-1 overflow-y-auto p-3.5 space-y-3">
          <!-- Section 1: 3-Tier Algorithm Comparison Table -->
          <section class="space-y-2">
            <h4 class="flex items-center gap-1.5 text-xs font-semibold text-cyan-300">
              <Cpu class="w-3.5 h-3.5" />
              <span>一、三梯队纯前端装箱算法原理对照</span>
            </h4>
            <div class="border border-slate-800 rounded-lg overflow-hidden">
              <div
                class="grid grid-cols-12 bg-[#080d17] px-3 py-2 text-[10px] font-semibold text-slate-400 border-b border-slate-800"
              >
                <span class="col-span-3">算法梯队</span>
                <span class="col-span-5">核心求解策略</span>
                <span class="col-span-2 text-center">典型耗时</span>
                <span class="col-span-2">工程定位</span>
              </div>
              <div class="divide-y divide-slate-800/80">
                  <div
                    v-for="row in ALGO_TIERS"
                    :key="row.name"
                    class="grid grid-cols-12 gap-2 px-3 py-2 bg-[#101829]/80 items-start"
                  >
                  <div class="col-span-3 space-y-1">
                    <div class="font-semibold text-slate-100">{{ row.name }}</div>
                    <span
                      :class="[
                        'inline-block text-[9px] px-1.5 py-0.5 rounded border',
                        row.badgeClass,
                      ]"
                    >
                      {{ row.badge }}
                    </span>
                  </div>
                  <p class="col-span-5 text-[11px] text-slate-300 leading-relaxed">
                    {{ row.strategy }}
                  </p>
                  <div class="col-span-2 text-center font-mono text-[11px] text-cyan-300">
                    {{ row.speed }}
                  </div>
                  <p class="col-span-2 text-[10px] text-slate-400 leading-relaxed">
                    {{ row.pros }}
                  </p>
                </div>
              </div>
            </div>
          </section>

          <!-- Section 2: 6 Integer-mm Physical Constraints -->
          <section class="space-y-2">
            <h4 class="flex items-center gap-1.5 text-xs font-semibold text-emerald-300">
              <ShieldCheck class="w-3.5 h-3.5" />
              <span>二、6 项毫米整数物理约束原理（零浮点误差）</span>
            </h4>
            <div class="grid grid-cols-1 md:grid-cols-2 gap-2">
              <div
                v-for="rule in PHYSICS_RULES"
                :key="rule.title"
                class="bg-[#101829] border border-slate-800 rounded-lg p-2.5 space-y-1"
              >
                <div class="font-semibold text-slate-100 text-[11px]">
                  {{ rule.title }}
                </div>
                <p class="text-[11px] text-slate-400 leading-relaxed">
                  {{ rule.desc }}
                </p>
              </div>
            </div>
          </section>

          <!-- Section 3: Global Keyboard Shortcuts Cheat Sheet -->
          <section class="space-y-2">
            <h4 class="flex items-center gap-1.5 text-xs font-semibold text-amber-300">
              <Keyboard class="w-3.5 h-3.5" />
              <span>三、全局工程快捷键速查（表单输入时自动避让）</span>
            </h4>
            <div class="grid grid-cols-1 md:grid-cols-3 gap-2">
              <div
                v-for="sc in SHORTCUTS"
                :key="sc.desc"
                class="bg-[#101829] border border-slate-800 rounded-lg px-3 py-2 flex flex-col gap-1.5"
              >
                <div class="flex items-center gap-1">
                  <kbd
                    v-for="k in sc.keys"
                    :key="k"
                    class="px-2 py-0.5 rounded bg-slate-800 border border-slate-600 font-mono text-[11px] font-semibold text-cyan-200 shadow-inner"
                  >
                    {{ k }}
                  </kbd>
                </div>
                <span class="text-[11px] text-slate-300">{{ sc.desc }}</span>
              </div>
            </div>
          </section>
        </div>

        <!-- Footer -->
        <div
          class="px-4 py-2.5 bg-[#080d18] border-t border-slate-800 flex items-center justify-between text-[11px] text-slate-400 shrink-0"
        >
          <span>100% 纯前端 Web Worker 本地求解 · 零后端依赖 · 按 Esc 快速关闭</span>
          <button
            type="button"
            @click="store.isAlgoModalOpen = false"
            class="px-3.5 py-1 rounded-md bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold cursor-pointer"
          >
            我知道了
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>
