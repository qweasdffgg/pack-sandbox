# 智途 · 3D 智能装箱沙盘（pack-sandbox）

> **在线演示（Cloudflare Pages）**：[https://pack-sandbox.pages.dev](https://pack-sandbox.pages.dev)  
> **兄弟项目（车辆路径规划）**：[智途 VRP · 物流配送路径优化沙盘（vrp-sandbox.pages.dev）](https://vrp-sandbox.pages.dev)  
> 100% 纯前端、零后端依赖的工业级 3D 集装箱与厢式货车智能装箱优化沙盘，与 `vrp-sandbox` 共同构成 **「智途物流优化双件套」**——形成「怎么装（3D Bin Packing）+ 怎么送（VRP）」的完整物流算法作品集闭环。

---

## 核心特性

### 1. 纯前端三梯队装箱算法（Web Worker 异步求解，主线程 60fps 零卡顿）
- **层砌基线（`layer-baseline`）**：按长度/体积降序，沿货厢 X 轴推进经典 Shelf / Guillotine 垂直切片，作为工程对照组。
- **极点法（`extreme-point`）**：Crainic 6 点正交投影极点 + 整数残余空间（Residual Space）剪枝 + 综合打分（靠里装车可达性、低重心、墙/箱紧致贴合度、全局重心平衡），内置 3 种确定性排序并行择优，毫秒级响应日常参数微调。
- **极点模拟退火寻优（`ep-annealing`）**：以极点法最优解热启动，在 Web Worker 内按 Mulberry32 确定性种子运行模拟退火 + 邻域搜索（未装件提权、跨 SKU 交换、2-opt 段翻转、局部姿态偏好扰动），默认 `1500ms` 预算，实时流式推送进度并支持随时中止，**严格保证装车件数与空间利用率均不劣于极点法**。

### 2. 毫米整数（mm）物理引擎与 6 项硬不变量
- **零浮点误差坐标系**：与 Three.js 右手 Y-Up 坐标系 1:1 对齐（原点位于「车头里端 - 左壁 - 底板」，`X` 长、`Y` 高、`Z` 宽），全链路使用整数毫米（`mm`）与 `0.1kg` 整数精度。
- **6 项实时可调物理约束**：整数越界、精确 AABB 零碰撞、二维 X-Z 投影精确底面支撑比（`0.50 ~ 1.00`）、易碎防压（强制顶面承压 `= 0`）、按接触面积占比分摊的直接上压耐压校验、三维重心（CoG）X/Z 安全区与 Mulberry32 确定性复现。

### 3. 工业级 Three.js 3D 渲染与 ECharts 工程诊断
- **高质感工业渲染**：`1000mm = 1.0` 比例，`MeshStandardMaterial(roughness: 0.62, metalness: 0.12)` + 暗色 `EdgesGeometry` 描边 + 向内收缩 `2mm` 消除 Z-fighting；底板 `1m / 0.2m` 米制刻度网格 + 顶部发光角件 + `X = L` 车门端「装车入口」警示门框。
- **丝滑交互与动效**：`easeOutCubic` 车门沿 X 轴滑入逐件装车回放（`1x / 2x / 4x`）、4 快捷工程视角（等轴测 / 俯视 / 侧视 / 车门正视）、一键 **X-Ray 半透明透视**、动态平滑插值三维重心球与安全区矩形（合规 `#10B981` / 偏载 `#EF4444`）、Raycaster 悬停 HUD 及按需高清 PNG 快照导出（`pack-sandbox-snapshot.png`，零 `preserveDrawingBuffer` 帧率损耗）。
- **分析与诊断闭环**：ECharts 2/3 算法动态对比柱状图（带覆盖率差异警示条）、货厢顶视重心靶图、装车序列与 3D 视口**双向联动**、5 类未装件根因诊断（支持「定位同 SKU」3D 批量高亮与直达 SKU 编辑弹窗）、UTF-8 BOM Excel CSV 装箱单导出及 `zhitu-pack-v1` JSON 方案导入导出。

---

## 三套内置预设实测对照表（层砌基线 vs 极点法 vs 退火寻优）

以下数据为当前引擎在默认物理约束（`minSupportRatio = 0.75`、`cogSafeX = ±15%`、`cogSafeZ = ±10%`）下三套内置预设的真实运行实测结果：

| 预置场景（内廓 / 限重 / 件数） | 算法 | 装车率（已装/总数） | 空间利用率 | 重心状态（ΔX / ΔZ） | 实测耗时 |
| --- | --- | :---: | :---: | :---: | :---: |
| **1. 20GP 标准海运集装箱**<br>`5898×2352×2393mm` · `28000kg` · `38件` | 层砌基线 (`layer-baseline`) | 47.4% (`18/38`) | 48.2% | 偏载 (`0.3% / 21.9%`) | `14.8 ms` |
| | 极点法 (`extreme-point`) | 89.5% (`34/38`) | 68.3% | 偏载 (`17.2% / 7.5%`) | `25.6 ms` |
| | **退火寻优 (`ep-annealing`)** | **100.0% (`38/38`)** | **71.6%** | **合规 (`10.0% / 0.4%`)** | `366.0 ms` (280 轮) |
| **2. 4.2 米城配厢式货车**<br>`4200×2100×2100mm` · `4500kg` · `28件` | 层砌基线 (`layer-baseline`) | 92.9% (`26/28`) | 54.6% | 偏载 (`2.1% / 22.9%`) | `1.3 ms` |
| | 极点法 (`extreme-point`) | 100.0% (`28/28`) | 56.5% | 合规 (`11.4% / 7.4%`) | `1.9 ms` |
| | **退火寻优 (`ep-annealing`)** | **100.0% (`28/28`)** | **56.5%** | **极致居中 (`0.6% / 1.0%`)** | `110.0 ms` (220 轮) |
| **3. 电商高频多 SKU 压测**<br>`4200×2100×2100mm` · `4500kg` · `68件` | 层砌基线 (`layer-baseline`) | 45.6% (`31/68`) | 48.6% | 偏载 (`10.6% / 17.2%`) | `11.7 ms` |
| | 极点法 (`extreme-point`) | 92.7% (`63/68`) | 71.4% | 合规 (`11.6% / 2.4%`) | `11.2 ms` |
| | **退火寻优 (`ep-annealing`)** | **95.6% (`65/68`)** | **73.6%** | **精准居中 (`4.7% / 0.2%`)** | `1060.0 ms` (280 轮) |

---

## 技术栈与架构分层

- **前端框架**：Vue 3 (`<script setup>`) + TypeScript + Pinia + Tailwind CSS v4 + Vite 6
- **3D 与可视化**：Three.js（纯 TS 模块化封装于 `src/three/`，与 Vue 响应式完全隔离）+ ECharts 5（按需 Tree-Shaking 引入）
- **计算与构建优化**：ES Module Web Worker（`src/engine/packing.worker.ts`）+ Vite `manualChunks` 将 `vendor-three`、`vendor-echarts`、`vendor-vue` 独立拆包，适配 Cloudflare Pages 边缘缓存。

```text
src/
├── types/packing.ts                # 整数毫米容器、SKU、物理约束与三算法数据契约
├── presets/scenarios.ts            # 3 套工业预设与 Mulberry32 确定性随机货单生成
├── engine/
│   ├── geometry.ts                 # 6向/2向旋转、AABB、精确底面支撑、荷载、CoG 与诊断
│   ├── layerBaseline.ts            # 层砌基线算法
│   ├── extremePoint.ts             # Crainic 6点投影极点法与 3 序确定性择优
│   ├── metaHeuristic.ts            # 极点模拟退火元启发式（带流式进度与中止）
│   ├── solver.ts                   # 三算法统一调度入口
│   ├── packing.worker.ts           # Vite Web Worker 封装
│   └── __tests__/invariants.test.ts# 3预设×3算法 6项硬物理不变量与可复现测试
├── stores/packingStore.ts          # Pinia 状态管理、Worker 乱序防护与截图桥接
├── three/                          # 纯 TS Three.js 渲染套件（SceneManager / ContainerMesh / CargoRenderer / CogIndicator / CameraPresets）
├── components/                     # 暗色三栏桌面工作台、ECharts 仪表盘、SKU/算法弹窗
└── utils/                          # bomIO（UTF-8 BOM CSV / zhitu-pack-v1 JSON）与按需 ECharts
```

---

## 本地开发与验收命令

```bash
# 安装依赖
npm install

# 启动本地开发服务（默认 http://localhost:5173）
npm run dev

# 运行全量单元测试（物理 6 大硬不变量 + 三算法可复现性 + BOM 导入导出校验）
npx vitest run

# Vue + TypeScript 严格类型检查
npx vue-tsc --noEmit

# 生产构建（输出至 dist/，可直接部署至 Cloudflare Pages）
npm run build

# 一键构建并发布至 Cloudflare Pages 生产环境
npm run deploy
```

## 智途物流优化双件套

- **怎么装（3D 装箱优化）**：[智途 · 3D 智能装箱沙盘（pack-sandbox.pages.dev）](https://pack-sandbox.pages.dev)
- **怎么送（车辆路径规划）**：[智途 VRP 路径规划沙盘（vrp-sandbox.pages.dev）](https://vrp-sandbox.pages.dev)
