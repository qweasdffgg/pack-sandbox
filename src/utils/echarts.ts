import * as echarts from 'echarts/core'
import { BarChart, ScatterChart } from 'echarts/charts'
import type { BarSeriesOption, ScatterSeriesOption } from 'echarts/charts'
import {
  GraphicComponent,
  GridComponent,
  LegendComponent,
  MarkAreaComponent,
  MarkLineComponent,
  TooltipComponent,
} from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'

echarts.use([
  BarChart,
  ScatterChart,
  GridComponent,
  TooltipComponent,
  LegendComponent,
  MarkAreaComponent,
  MarkLineComponent,
  GraphicComponent,
  CanvasRenderer,
])

export { echarts }
export type SeriesOption = BarSeriesOption | ScatterSeriesOption
