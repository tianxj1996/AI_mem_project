/**
 * 模拟接口：原型阶段的「业务后端」。页面只通过这里读写数据，真实阶段替换实现即可。
 * 数据保存在 localStorage（键 ii.session、ii.projects）。
 */
import { computeThroughput, OIP_DEMO_TAKT, type TaktInput, type ThroughputResult } from '../domain/throughput'
import type { QuoteParams } from '../domain/quote'
import { DEFAULT_QUOTE_PARAMS, evaluateDemoQuote } from '../data/demoQuote'
import {
  SWAP_CODE, describeSwap, equipmentIds, modelCycleS, optionOf, payloadCheck, resolveEquipment, type EquipmentIds, type SwapKind,
} from '../data/equipmentOptions'
import { browserKV, type KV } from './storage'
import { seedProjects } from '../data/seed'

export interface Session { username: string; displayName: string }

export interface ProjectInput {
  name: string
  drawingFile?: { name: string; size: number }
  area: number
  scale?: string
  obstacles?: string
  infeedLocation: string
  outfeedLocation: string
  conveyorWidthMm?: number
  dockHeightMm?: number
  caseSize: string
  caseWeightKg?: number
  palletSize: string
  pattern: string
  gripper: string
  targetPerHour?: number
}

export interface DesignVersion { version: number; createdAt: string; input: ProjectInput; note: string }
export interface CalcRecord { id: string; at: string; designVersion: number; input: TaktInput; result: ThroughputResult; /** 说明（如更换型号后自动重算） */ note?: string }
export interface QuoteRecord {
  id: string
  at: string
  designVersion: number
  /** 使用自动替代人数时引用的产出测算记录 */
  calcId?: string
  /** 说明（如更换型号） */
  note?: string
  params: QuoteParams
  replaced: number | null
  summary: { totalInvestment: number | null; netBenefit: number | null; staticPayback: number | null; dynamicPayback: number | null; npv: number | null; irr: number | null }
}
export interface Project {
  id: string
  name: string
  status: 'done'
  createdAt: string
  updatedAt: string
  versions: DesignVersion[]
  takt: TaktInput
  calcs: CalcRecord[]
  quoteParams: QuoteParams
  quotes: QuoteRecord[]
}

export interface Api {
  login(username: string, password: string): Promise<Session>
  logout(): Promise<void>
  session(): Session | null
  listProjects(): Promise<Project[]>
  getProject(id: string): Promise<Project | null>
  createProject(input: ProjectInput): Promise<Project>
  regenerate(id: string, input: ProjectInput): Promise<Project>
  saveTakt(id: string, takt: TaktInput): Promise<Project>
  saveQuote(id: string, params: QuoteParams): Promise<Project>
  /** 更换型号：一次写入选型、清掉变化项调价、按规则更新节拍与测算记录，并追加报价测算记录 */
  saveEquipment(id: string, next: EquipmentIds): Promise<Project>
  resetDemoData(): void
}

/** 「填入示例资料」：数值与 OIP Demo 场景一致 */
export const SAMPLE_INPUT: ProjectInput = {
  name: '华东物流中心 · 末端码垛线',
  drawingFile: { name: '华东物流中心-一层平面图.pdf', size: 2_486_112 },
  area: 1200,
  scale: '1:100（图纸标注）',
  obstacles: '柱网 8 m × 8 m；东侧为货架存储区，南侧为参观平台与人行通道',
  infeedLocation: '西侧卸货月台，拖车柔性输送机接入，来料方向自西向东',
  outfeedLocation: '东侧货架存储区，满垛经缠膜后由 AGV 入库',
  conveyorWidthMm: 1600,
  dockHeightMm: 1000,
  caseSize: '600 × 400 × 400 mm',
  caseWeightKg: 10,
  palletSize: '1219 × 1016 mm（48″ × 40″）',
  pattern: '每层 5 箱（2 + 3 交错），3 层，每托 15 箱',
  gripper: '整层真空吸盘，一次抓取一层 5 箱',
  targetPerHour: 550,
}

const SESSION_KEY = 'ii.session'
const PROJECTS_KEY = 'ii.projects'
const ADMIN = { username: 'admin', password: 'admin123', displayName: '平台管理员' }

/** 按当前报价参数与最后一条产出测算生成一条报价测算记录 */
export function makeQuoteRecord(p: Pick<Project, 'versions' | 'calcs'>, params: QuoteParams, id: string, at: string, note?: string): QuoteRecord {
  const { staffing, result: r, calcId } = evaluateDemoQuote(params, p.calcs[p.calcs.length - 1])
  return {
    id, at, designVersion: p.versions[p.versions.length - 1]!.version, calcId, params: structuredClone(params), replaced: staffing.replaced,
    summary: { totalInvestment: r.totalInvestment, netBenefit: r.netBenefit, staticPayback: r.staticPayback, dynamicPayback: r.dynamicPayback, npv: r.npv, irr: r.irr },
    ...(note ? { note } : {}),
  }
}

/** 可用的产出测算：最新一条属于当前方案版本且结果完整 */
export function usableCalc(p: Pick<Project, 'versions' | 'calcs'>): CalcRecord | undefined {
  const last = p.calcs[p.calcs.length - 1]
  const current = p.versions[p.versions.length - 1]?.version
  return last && last.designVersion === current && last.result.complete ? last : undefined
}

/** 旧版数据（无报价字段）读出时补默认值 */
const normalize = (p: Project): Project => ({ ...p, quoteParams: p.quoteParams ?? { ...DEFAULT_QUOTE_PARAMS }, quotes: p.quotes ?? [] })

const newId = (prefix: string) => `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`

export function createApi(kv: KV, delayMs = 300): Api {
  const wait = () => new Promise<void>((r) => setTimeout(r, delayMs))
  const load = (): Project[] => {
    const raw = kv.get(PROJECTS_KEY)
    if (raw) return (JSON.parse(raw) as Project[]).map(normalize)
    const seeded = seedProjects()
    kv.set(PROJECTS_KEY, JSON.stringify(seeded))
    return seeded
  }
  const save = (list: Project[]) => kv.set(PROJECTS_KEY, JSON.stringify(list))
  const update = (id: string, fn: (p: Project) => void): Project => {
    const list = load()
    const p = list.find((x) => x.id === id)
    if (!p) throw new Error('方案不存在')
    fn(p)
    p.updatedAt = new Date().toISOString()
    save(list)
    return structuredClone(p)
  }

  return {
    async login(username, password) {
      await wait()
      if (username !== ADMIN.username || password !== ADMIN.password) throw new Error('账号或密码错误')
      const s: Session = { username: ADMIN.username, displayName: ADMIN.displayName }
      kv.set(SESSION_KEY, JSON.stringify(s))
      return s
    },
    async logout() {
      kv.remove(SESSION_KEY)
    },
    session() {
      const raw = kv.get(SESSION_KEY)
      return raw ? (JSON.parse(raw) as Session) : null
    },
    async listProjects() {
      await wait()
      return load().sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    },
    async getProject(id) {
      await wait()
      return load().find((p) => p.id === id) ?? null
    },
    async createProject(input) {
      await wait()
      const now = new Date().toISOString()
      const p: Project = {
        id: newId('prj'),
        name: input.name,
        status: 'done',
        createdAt: now,
        updatedAt: now,
        versions: [{ version: 1, createdAt: now, input: structuredClone(input), note: '首次生成' }],
        takt: { ...OIP_DEMO_TAKT },
        calcs: [],
        quoteParams: { ...DEFAULT_QUOTE_PARAMS },
        quotes: [],
      }
      save([p, ...load()])
      return p
    },
    async regenerate(id, input) {
      await wait()
      return update(id, (p) => {
        p.name = input.name
        p.versions.push({ version: p.versions.length + 1, createdAt: new Date().toISOString(), input: structuredClone(input), note: '修改资料后重新生成' })
      })
    },
    async saveTakt(id, takt) {
      await wait()
      return update(id, (p) => {
        p.takt = { ...takt }
        p.calcs.push({
          id: newId('calc'),
          at: new Date().toISOString(),
          designVersion: p.versions[p.versions.length - 1]!.version,
          input: { ...takt },
          result: computeThroughput(takt),
        })
      })
    },
    async saveQuote(id, params) {
      await wait()
      return update(id, (p) => {
        p.quoteParams = structuredClone(params)
        p.quotes.push(makeQuoteRecord(p, params, newId('quote'), new Date().toISOString()))
      })
    },
    async saveEquipment(id, next) {
      await wait()
      const current = load().find((x) => x.id === id)
      if (!current) throw new Error('方案不存在')
      const prev = resolveEquipment(current.quoteParams.equipment)
      const target = resolveEquipment(next)
      const changed = (Object.keys(SWAP_CODE) as SwapKind[]).filter((k) => optionOf(prev, k).id !== optionOf(target, k).id)
      if (!changed.length) return structuredClone(current)
      return update(id, (p) => {
        const input = p.versions[p.versions.length - 1]!.input
        const check = payloadCheck(target, p.takt.casesPerCycle, input.caseWeightKg)
        // 原配永远可选（保证随时能恢复）；只拦截换成非原配且超负载的组合
        if (!check.ok && changed.some((k) => !optionOf(target, k).original)) throw new Error(`负载不足：需 ${check.neededKg} kg，额定 ${check.ratedKg} kg`)
        const note = describeSwap(prev, target)
        const unitPrices = { ...p.quoteParams.unitPrices }
        for (const k of changed) delete unitPrices[SWAP_CODE[k]]
        p.quoteParams = { ...p.quoteParams, equipment: equipmentIds(target), unitPrices }
        // 抓放周期没手动改过（等于旧组合的型号值）才随型号更新；有可用测算时再追加一条测算记录
        if (p.takt.robotCycleS === modelCycleS(prev)) {
          p.takt = { ...p.takt, robotCycleS: modelCycleS(target) }
          if (usableCalc(p)) {
            p.calcs.push({
              id: newId('calc'),
              at: new Date().toISOString(),
              designVersion: p.versions[p.versions.length - 1]!.version,
              input: { ...p.takt },
              result: computeThroughput(p.takt),
              note,
            })
          }
        }
        p.quotes.push(makeQuoteRecord(p, p.quoteParams, newId('quote'), new Date().toISOString(), note))
      })
    },
    resetDemoData() {
      kv.set(PROJECTS_KEY, JSON.stringify(seedProjects()))
    },
  }
}

export const api: Api = createApi(browserKV)
