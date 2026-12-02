# 智途 3D 智能装箱沙盘（pack-sandbox）开发规格说明书

## 1. 产品定位与设计红线
- **定位**：桌面端优先的工业级 3D 集装箱/货车智能装箱优化沙盘，与 `vrp-sandbox.pages.dev` 共同构成“智途”物流优化双件套（顶栏提供直链互跳）。
- **视口优先**：面向 1280px 及以上宽屏优化（小于 1024px 显示简洁宽屏建议提示）。三栏布局支持一键折叠左右面板，确保中央 3D 视口在 1280px 下占比大于 55%。**首屏直接渲染默认预置方案的求解结果，禁止任何遮挡画布的新手引导蒙层。**
- **整数毫米坐标系**：算法层全部尺寸与坐标使用**毫米整数（mm）**，重量使用整数克或 0.1kg 精度，彻底消除浮点误差。
- **坐标轴约定（与 Three.js 右手 Y-Up 坐标系 1:1 对齐）**：
  - 原点 `(0, 0, 0)` 为货厢内部“车头侧（里端）- 左壁 - 底板”内角。
  - `X` 轴：货厢长度 `[0, L]`，`0` 为最里端（车头壁），`L` 为车门端（装车入口）。
  - `Y` 轴：货厢高度 `[0, H]`，`0` 为底板，`H` 为顶板。
  - `Z` 轴：货厢宽度 `[0, W]`，`0` 为左侧壁，`W` 为右侧壁。
- **确定性复现**：所有随机订单生成必须基于可传入的 `seed`（Mulberry32 伪随机数），保证同参数同种子结果 100% 一致。

## 2. 核心 TypeScript 数据契约（`src/types/packing.ts`）

### 2.1 容器与货物输入
- `ContainerSpec`: `{ id: string; name: string; lengthMm: number; widthMm: number; heightMm: number; maxWeightKg: number; description: string }`
- `CargoSku`:
  - `skuId: string`
  - `name: string`
  - `category: 'heavy' | 'pallet' | 'standard' | 'fragile' | 'long'`
  - `lengthMm: number; widthMm: number; heightMm: number`
  - `weightKg: number`
  - `quantity: number`
  - `keepUp: boolean`（true 仅允许绕 Y 轴水平 2 向旋转；false 允许 6 向旋转）
  - `fragile: boolean`（true 禁止任何货物直接压在其顶面）
  - `maxTopLoadKg: number`（该件顶面允许承受的最大直接上压重量；`fragile: true` 时强制为 0）
  - `color: string`（高辨识度工业暗色系色板）

### 2.2 求解约束配置
- `PackingConstraints`:
  - `minSupportRatio: number`（默认 `0.75`，当 `y > 0` 时底面被正下方货物顶面支撑的面积占比下限）
  - `enforceKeepUp: boolean`（默认 `true`）
  - `enforceFragility: boolean`（默认 `true`）
  - `enforceLoadBearing: boolean`（默认 `true`，校验正上方直接接触荷载不超 `maxTopLoadKg`）
  - `enforceWeightLimit: boolean`（默认 `true`）
  - `cogSafeXRatio: number`（默认 `0.15`，重心 X 偏移相对 `L/2` 的允许比例）
  - `cogSafeZRatio: number`（默认 `0.10`，重心 Z 偏移相对 `W/2` 的允许比例）

### 2.3 求解输出与诊断
- `Placement`: `{ itemId: string; skuId: string; name: string; category: CargoSku['category']; color: string; x: number; y: number; z: number; dx: number; dy: number; dz: number; weightKg: number; orientation: 0|1|2|3|4|5; stepOrder: number; supportRatio: number; fragile: boolean; keepUp: boolean }`
- `UnplacedReason`: `'OVER_DIMENSION' | 'OVER_WEIGHT' | 'NO_SUPPORT' | 'FRAGILITY_OR_LOAD' | 'NO_SPACE'`
- `UnplacedItem`: `{ itemId: string; skuId: string; name: string; lengthMm: number; widthMm: number; heightMm: number; weightKg: number; reason: UnplacedReason; detail: string }`
- `PackingMetrics`:
  - `totalItems: number; loadedItems: number; loadRate: number`（覆盖率）
  - `volumeUtilization: number`（0~1）
  - `totalWeightKg: number; weightUtilization: number`
  - `cog: { x: number; y: number; z: number; offsetXRatio: number; offsetZRatio: number; isBalanced: boolean }`
  - `computeTimeMs: number`
- `PackingResult`: `{ algorithm: 'layer-baseline' | 'extreme-point' | 'ortools-remote'; container: ContainerSpec; placements: Placement[]; unplaced: UnplacedItem[]; metrics: PackingMetrics }`

## 3. 物理校验与双算法规格（`src/engine/`）

### 3.1 精确几何与物理规则
1. **越界检查**：`x >= 0 && y >= 0 && z >= 0 && x + dx <= L && y + dy <= H && z + dz <= W`。
2. **AABB 碰撞检查**：两箱体无重叠当且仅当在 X、Y 或 Z 至少一轴满足 `a.pos + a.dim <= b.pos` 或 `b.pos + b.dim <= a.pos`。
3. **精确底面支撑面积**：`y === 0` 时 `supportRatio = 1.0`。`y > 0` 时遍历所有满足 `p.y + p.dy === y` 的已装货物，因已装货物两两不重叠，直接累加二维 X-Z 投影交集面积，除以 `dx * dz` 即为精确支撑比，必须大于等于 `minSupportRatio`。
4. **耐压与防碎**：若支撑箱 `fragile === true`，禁止落位；若开启 `enforceLoadBearing`，落位货物按接触面积占比分摊至各支撑箱的重量，加上该支撑箱已有直接上压重量，不得超过其 `maxTopLoadKg`。
5. **三维重心**：按各已装货物几何中心 `(x + dx/2, y + dy/2, z + dz/2)` 以 `weightKg` 加权平均。

### 3.2 双算法实现（均运行于 Web Worker）
- **基线算法（`layer-baseline`）**：按货箱长度/体积降序，采用经典层砌（Shelf / Guillotine 沿 X 轴推进切片）策略，用于作为工程对照组。
- **主力算法（`extreme-point`）**：
  - 维护三维极点集合 `ExtremePoint[]`（初始为 `[(0, 0, 0)]`），每次落位后按 Crainic 规则生成 6 个投影新极点并去重、剪枝。
  - **综合打分函数（越小越优）**：综合考量 `x` 优先靠里装车（保证真实装车可达性）、`y` 优先低重心落地、与周围箱体/壁面的贴合接触面积（紧致度）以及落位后对全局重心的平衡贡献。
  - **确定性多序择优**：在 Worker 内并行/顺序尝试 3 种确定性排序策略（体积降序、底面积降序、重量优先降序），严格按“覆盖件数优先 -> 空间利用率优先 -> 重心偏移更小”选出最优解。

## 4. 三套内置高辨识度预设（`src/presets/`）
1. **20GP 标准海运集装箱**（`5898 × 2352 × 2393 mm`，限重 `28000 kg`）：多品类工业箱与托盘混装（约 38 件），主打空间与均衡配载。
2. **4.2 米城配厢式货车**（`4200 × 2100 × 2100 mm`，限重 `4500 kg`）：含重型机电底座、普通纸箱与易碎轻货（约 28 件），专测耐压、禁倒置与重心安全区。
3. **电商高频多 SKU 压测**（`4200 × 2100 × 2100 mm`，限重 `4500 kg`）：65 件以上多规格碎单，专门拉开极点法与层砌基线的空间利用率差距。

## 5. 工业级 3D 渲染规范（`src/three/`）
- 渲染比例：`1000 mm = 1.0 Three.js 单位`，货厢整体居中于世界坐标原点以便 `OrbitControls` 顺滑围绕旋转。
- **杜绝“彩色积木感”**：
  - 货箱采用 `MeshStandardMaterial`（`roughness: 0.65, metalness: 0.1`）配三点光 + 环境半球光。
  - 每件货箱强制叠加 `EdgesGeometry` 暗色描边线，并在渲染层向内收缩 `2 mm`（`0.002` 单位），彻底杜绝 Z-fighting 与视觉粘连。
  - 货厢以半透明暗色工业金属框架 + 底板米制刻度网格渲染，在 `X = L` 处绘制明显的“车门装车口”导向标识。
- **交互与动效**：
  - 支持 4 个快捷工程视角（等轴测、俯视、侧视、车门正视）。
  - 逐件装车回放：按 `stepOrder` 依次从车门方向沿 X 轴滑入落位，支持播放/暂停、倍速与滑块单步定位。
  - 三维重心指示器：发光重心球 + 垂直落地虚线 + 底面重心安全区矩形（合规呈青绿色 `#10B981`，超限呈警示红 `#EF4444`）。
  - Raycaster 悬停高亮与精简 HUD 浮层（显示 SKU、尺寸、重量、坐标、支撑比）。

## 6. 暗色桌面端三栏工作台布局（`src/components/`）
- **顶栏（48px）**：左侧「智途 · 3D 智能装箱沙盘」标识 + 导航切换胶囊（当前模块 / 跳转「智途 VRP 路径规划」）；右侧预设切换、算法切换（极点法 / 层砌法 / 同屏对比）、重置与导出 BOM（CSV / JSON）。
- **左侧控制栏（300px，可折叠）**：货厢规格与约束实时开关（支持对比开关约束前后变化）、SKU 清单编辑与种子随机生成。
- **中央 3D 视口（Flex 自适应）**：顶部悬浮紧凑对比指标条（装车率、空间利用率、载重比、重心状态，对比模式自动提示覆盖率差异）；底部悬浮逐件装车回放控制台与视角切换器。
- **右侧分析与诊断栏（340px，可折叠）**：ECharts 空间/载重/双算法对比图表、三维重心 X/Z 偏载仪表盘，以及**未装件诊断列表**（按拒装原因分类高亮）。

## 7. 自动化测试与验收标准
- 使用 **Vitest** 在 `src/engine/__tests__/invariants.test.ts` 对 3 套预设 × 2 种算法执行 6 项硬不变量断言：
  1. 零越界；2. 零 AABB 重叠；3. 总重不超限；4. 所有 `y > 0` 货物支撑比 `>= minSupportRatio`；5. 零易碎品被压与超载承压违规；6. 同种子运行两次结果 JSON 完全一致。
- 每次里程碑交付必须同时通过：`npx vitest run`、`npx vue-tsc --noEmit`、`npm run build`。
