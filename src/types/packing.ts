export type CargoCategory =
  | 'heavy'
  | 'pallet'
  | 'standard'
  | 'fragile'
  | 'long'

export interface ContainerSpec {
  id: string
  name: string
  lengthMm: number
  widthMm: number
  heightMm: number
  maxWeightKg: number
  description: string
}

export interface CargoSku {
  skuId: string
  name: string
  category: CargoCategory
  lengthMm: number
  widthMm: number
  heightMm: number
  weightKg: number
  quantity: number
  /** true: only allows 2 horizontal yaw rotations around Y axis; false: allows all 6 orientations */
  keepUp: boolean
  /** true: prohibits any item from resting directly on its top face */
  fragile: boolean
  /** Maximum direct top load (kg) allowed on top face; forced to 0 when fragile is true */
  maxTopLoadKg: number
  /** High-contrast industrial dark-theme palette hex color */
  color: string
}

export interface PackingConstraints {
  /** Minimum bottom-face area ratio supported by items directly below when y > 0 (default 0.75) */
  minSupportRatio: number
  enforceKeepUp: boolean
  enforceFragility: boolean
  enforceLoadBearing: boolean
  enforceWeightLimit: boolean
  /** Allowed longitudinal CoG deviation ratio relative to L/2 (default 0.15) */
  cogSafeXRatio: number
  /** Allowed lateral CoG deviation ratio relative to W/2 (default 0.10) */
  cogSafeZRatio: number
}

export type OrientationCode = 0 | 1 | 2 | 3 | 4 | 5

export interface Placement {
  itemId: string
  skuId: string
  name: string
  category: CargoSku['category']
  color: string
  /** Integer mm coordinates (0,0,0 = front-bulkhead, floor, left-wall inner corner) */
  x: number
  y: number
  z: number
  /** Placed integer mm extents along X (length), Y (height), Z (width) */
  dx: number
  dy: number
  dz: number
  weightKg: number
  orientation: OrientationCode
  /** 1-based loading order */
  stepOrder: number
  supportRatio: number
  fragile: boolean
  keepUp: boolean
}

export type UnplacedReason =
  | 'OVER_DIMENSION'
  | 'OVER_WEIGHT'
  | 'NO_SUPPORT'
  | 'FRAGILITY_OR_LOAD'
  | 'NO_SPACE'

export interface UnplacedItem {
  itemId: string
  skuId: string
  name: string
  lengthMm: number
  widthMm: number
  heightMm: number
  weightKg: number
  reason: UnplacedReason
  detail: string
}

export interface CoGReport {
  x: number
  y: number
  z: number
  offsetXRatio: number
  offsetZRatio: number
  isBalanced: boolean
}

export interface PackingMetrics {
  totalItems: number
  loadedItems: number
  /** 0..1 */
  loadRate: number
  /** 0..1 */
  volumeUtilization: number
  totalWeightKg: number
  /** 0..1 */
  weightUtilization: number
  cog: CoGReport
  computeTimeMs: number
}

export type AlgorithmType =
  | 'layer-baseline'
  | 'extreme-point'
  | 'ep-annealing'

export interface SearchMeta {
  iterations: number
  improvedCount: number
  seed: number
  budgetMs: number
}

export interface AnnealingProgress {
  requestId: number
  iterations: number
  elapsedMs: number
  budgetMs: number
  bestLoadedItems: number
  totalItems: number
  bestLoadRate: number
  bestVolumeUtilization: number
  improvedCount: number
}

export interface PackingResult {
  algorithm: AlgorithmType
  container: ContainerSpec
  placements: Placement[]
  unplaced: UnplacedItem[]
  metrics: PackingMetrics
  searchMeta?: SearchMeta
}

export type ViewMode = 'xray' | 'solid' | 'wireframe'
export type CameraPreset = 'iso' | 'top' | 'side' | 'door'
export type AlgorithmMode = 'extreme-point' | 'layer-baseline' | 'compare'

export interface PresetScenario {
  id: string
  name: string
  shortLabel: string
  badge: string
  description: string
  seed: number
  container: ContainerSpec
  skus: CargoSku[]
  constraints?: Partial<PackingConstraints>
}

export interface ExpandedCargoItem {
  itemId: string
  skuId: string
  name: string
  category: CargoCategory
  lengthMm: number
  widthMm: number
  heightMm: number
  weightKg: number
  /** Integer 0.1kg unit for exact zero-drift weight arithmetic */
  weightDeciKg: number
  keepUp: boolean
  fragile: boolean
  maxTopLoadKg: number
  maxTopLoadDeciKg: number
  color: string
}
