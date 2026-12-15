import scene from './oip-demo-scene.json'
import type { OipPart } from '../oip/oipBridge'

export type DeviceCategory = '来料输送' | '排箱移载' | '码垛机器人' | '托盘供给' | '缠膜' | '出站物流'

export interface KeyDevice {
  id: string
  oipName: string
  name: string
  category: DeviceCategory
  process: string
  model: string
}

/** OIP Demo 场景快照（scripts/export-oip-scene.mjs 生成），2D、设备清单与 3D 共用同一批设备 ID */
export const SCENE = scene as { exportedAt: string; parts: OipPart[] }

/** 参与工艺的关键设备（ID 来自快照，OIP 每次生成 Demo 时相同） */
export const KEY_DEVICES: KeyDevice[] = [
  { id: 'pt_2', oipName: 'Trailer flex', name: '卸车柔性输送机', category: '来料输送', process: '来料', model: 'oip.flex-conveyor' },
  { id: 'pt_3', oipName: 'Case source', name: '来料供箱（30 箱/min）', category: '来料输送', process: '来料', model: 'oip.box-spawner' },
  { id: 'pt_1', oipName: 'Infeed', name: '来料辊道输送线', category: '来料输送', process: '来料与到位检测', model: 'oip.roller-conveyor' },
  { id: 'pt_145', oipName: 'Turning plow', name: '转向挡板', category: '排箱移载', process: '排箱', model: 'oip.diverter' },
  { id: 'pt_149', oipName: 'Row former', name: '排箱辊道', category: '排箱移载', process: '排箱', model: 'oip.roller-conveyor' },
  { id: 'pt_151', oipName: 'Layer former', name: '成层链式移载机', category: '排箱移载', process: '成层', model: 'oip.chain-transfer' },
  { id: 'pt_160', oipName: 'Palletizer', name: '六轴码垛机器人', category: '码垛机器人', process: '抓取与码垛', model: 'oip.six-axis-robot' },
  { id: 'pt_162', oipName: 'Build deck', name: '码垛工位', category: '码垛机器人', process: '抓取与码垛', model: 'oip.roller-conveyor' },
  { id: 'pt_206', oipName: 'Pallet dispenser', name: '空托盘供给机', category: '托盘供给', process: '空托盘供给', model: 'oip.pallet-dispenser' },
  { id: 'pt_205', oipName: 'Pallet infeed', name: '托盘输送线', category: '托盘供给', process: '空托盘供给', model: 'oip.roller-conveyor' },
  { id: 'pt_217', oipName: 'Supply truck', name: '托盘补给 AGV', category: '托盘供给', process: '空托盘供给', model: 'oip.agv' },
  { id: 'pt_208', oipName: 'Stretch wrapper', name: '缠膜机', category: '缠膜', process: '缠膜', model: 'oip.stretch-wrapper' },
  { id: 'pt_207', oipName: 'Outfeed conveyor', name: '满垛出站输送', category: '出站物流', process: '满垛出站', model: 'oip.roller-conveyor' },
  { id: 'pt_209', oipName: 'Outfeed turntable', name: '出站转台', category: '出站物流', process: '满垛出站', model: 'oip.turntable-conveyor' },
  { id: 'pt_216', oipName: 'Rack truck', name: '入库 AGV', category: '出站物流', process: '满垛出站', model: 'oip.agv' },
]

export const partById = (id: string): OipPart | undefined => SCENE.parts.find((p) => p.id === id)
export const keyDeviceById = (id: string): KeyDevice | undefined => KEY_DEVICES.find((d) => d.id === id)
