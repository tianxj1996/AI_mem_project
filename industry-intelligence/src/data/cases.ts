import { ROUTE_CASES } from './routeCases'

export interface DemoCase {
  id: string
  title: string
  warehouse: string
  areaM2: number
  process: string
  cover: string
  hasOip: boolean
  tags: string[]
  capacity: string
  /** 同一车间的方案互为「同车间其他路线方案」 */
  group?: string
}

/** 「食品包装车间 · 箱装成品自动码垛单元」路线方案（OIP 项目文件导入，见 src/data/routeCases.ts） */
function foodCell(id: string, route: string, warehouse: string, process: string): DemoCase {
  const r = ROUTE_CASES[id]!
  return {
    id,
    title: `箱装成品码垛单元 · 路线 ${route}`,
    warehouse,
    areaM2: r.areaM2,
    process,
    cover: `/portal/cases/${id}.png`,
    hasOip: true,
    tags: ['2D 布局', '3D 运行', '仿真实测产出'],
    capacity: r.measured ? `仿真实测 ${r.measured.casesPerHour} 箱/h` : '仿真实测',
    group: 'food-cell',
  }
}

/** 公开演示案例（Mock 数据，页面统一标注「演示案例」） */
export const CASES: DemoCase[] = [
  {
    id: 'layer-palletizing',
    title: '整层抓取码垛 + 缠膜出站',
    warehouse: '电商区域配送中心 · 卸车至入库',
    areaM2: 1200,
    process: '卸车柔性输送 → 排箱成层 → 六轴机器人整层抓取（3 层 × 5 箱）→ 空托盘自动供给 → 缠膜 → AGV 入库',
    cover: '/portal/cases/oip-demo.png',
    hasOip: true,
    tags: ['2D 布局', '3D 运行', '产出测算'],
    capacity: '理论 600 箱/h',
  },
  foodCell(
    'food-cell-a',
    'A',
    '食品包装车间 · 南入西进，东出转南',
    '纸箱自南侧来料，经皮带线转弯至取料位 → 视觉定位取料 → 四轴机器人单箱码垛（每托 2 层 × 8 箱）→ 空托盘自西侧进线 → 转盘缠膜 → 满垛向东出线，转南至叉车取货区',
  ),
  foodCell(
    'food-cell-b',
    'B',
    '食品包装车间 · 直进直出，出口转北',
    '纸箱直线来料至取料位 → 视觉定位取料 → 四轴机器人单箱码垛（每托 2 层 × 8 箱）→ 空托盘直线进线 → 转盘缠膜 → 满垛直线出线后转北至叉车取货区',
  ),
  foodCell(
    'food-cell-c',
    'C',
    '食品包装车间 · S 弯来料，南进托盘，三弯出口',
    '纸箱经 S 形弯道来料至取料位 → 视觉定位取料 → 四轴机器人单箱码垛（每托 2 层 × 8 箱）→ 空托盘自南侧进线 → 转盘缠膜 → 满垛经三处弯道出线至叉车取货区',
  ),
  {
    id: 'single-case-palletizing',
    title: '单箱抓取双工位码垛',
    warehouse: '食品饮料成品库 · 产线末端',
    areaM2: 420,
    process: '来料输送 → 到位检测 → 四轴机器人单箱抓取 → 左右双托盘工位交替码垛 → 叉车出站',
    cover: '/portal/cases/single-case-palletizing.svg',
    hasOip: false,
    tags: ['2D 布局', '产出测算'],
    capacity: '理论 480 箱/h',
  },
  {
    id: 'mixed-sku-palletizing',
    title: '多品规混码工作站',
    warehouse: '医药流通仓 · 拆零出库',
    areaM2: 650,
    process: '多线来料合流 → 视觉识别 → 机器人按订单混码 → 缠膜贴标 → 输送出站',
    cover: '/portal/cases/mixed-sku-palletizing.svg',
    hasOip: false,
    tags: ['2D 布局'],
    capacity: '理论 360 箱/h',
  },
]
