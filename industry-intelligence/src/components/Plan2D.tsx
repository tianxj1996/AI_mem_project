import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import { Button, Tooltip } from 'antd'
import { CompressOutlined, MinusOutlined, PlusOutlined } from '@ant-design/icons'
import type { OipPart } from '../oip/oipBridge'
import { KEY_DEVICES } from '../data/devices'
import { COLORS } from '../theme'

export interface Rect { cx: number; cz: number; w: number; d: number; deg: number }
export interface Bounds { minX: number; minZ: number; maxX: number; maxZ: number }
/** 平面图上的物流箭头（世界 X、Z，单位 m） */
export interface FlowArrow { from: [number, number]; to: [number, number]; text: string }

/** 没有 length/width 参数的设备按型号给近似占地（m），仅用于 2D 示意 */
const DEFAULT_SIZE: Record<string, [number, number]> = {
  'oip.six-axis-robot': [1.5, 1.5],
  'oip.pallet-dispenser': [1.6, 1.4],
  'oip.stretch-wrapper': [2.4, 2.4],
  'oip.turntable-conveyor': [1.6, 1.6],
  'oip.chain-transfer': [1.2, 1.5],
  'oip.agv': [1.8, 0.9],
  'oip.rack': [8.4, 1.1],
  'oip.diverter': [0.6, 0.3],
  'oip.safety-gate': [1.1, 0.06],
  'oip.fence': [1, 0.05],
  'oip.guard-rail': [1, 0.08],
}
/** 90° 弯道输送机：position 为圆心，局部坐标下从 −Z 方向扫到 +X 方向 */
const CURVED = new Set(['oip.curved-conveyor', 'oip.curved-roller-conveyor'])
/** 原点在尾端（沿本地 +X 延伸）的输送机 */
const TAIL_ORIGIN = new Set(['oip.flex-conveyor', 'oip.belt-conveyor'])
const CARGO = new Set(['oip.box', 'oip.pallet', 'oip.unit-load'])
const SKIP_TYPES = new Set(['group', 'building', 'annotation'])
/** 2D 中不画的小件（传感器、按钮等）与仿真辅助件（发箱、移除）；关键设备不受此限 */
const HIDDEN = new Set([
  'oip.diffuse-sensor', 'oip.push-button', 'oip.light-curtain', 'oip.barcode-scanner', 'oip.stack-light',
  'oip.bollards', 'oip.color-sensor', 'oip.laser-sensor', 'oip.blade-stop', 'oip.box-spawner', 'oip.despawner',
])
/** 形状件（基础、工位、柜体等）占地达到该值（m²）才画 */
const SHAPE_MIN_AREA = 0.2

const round = (v: number) => Math.round(v * 1000) / 1000 + 0

const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : undefined)

/**
 * 俯视矩形：SVG x = 世界 X，SVG y = 世界 Z。OIP 中 rotationY 为正表示俯视逆时针，
 * SVG 中角度为正表示顺时针，所以 deg = -rotationY。
 */
export function partRect(p: OipPart): Rect {
  const deg = round((-p.rotationY * 180) / Math.PI)
  if (CURVED.has(p.packageId ?? '')) {
    const ro = (num(p.params.innerRadius) ?? 1) + (num(p.params.width) ?? 1)
    const a = (deg * Math.PI) / 180
    const [ox, oz] = [ro / 2, -ro / 2]
    return {
      cx: round(p.position[0] + ox * Math.cos(a) - oz * Math.sin(a)),
      cz: round(p.position[2] + ox * Math.sin(a) + oz * Math.cos(a)),
      w: round(ro),
      d: round(ro),
      deg,
    }
  }
  const def = DEFAULT_SIZE[p.packageId ?? '']
  const w = num(p.params.length) ?? def?.[0] ?? 0.4
  const d = num(p.params.width) ?? def?.[1] ?? 0.4
  let cx = p.position[0]
  let cz = p.position[2]
  if (TAIL_ORIGIN.has(p.packageId ?? '')) {
    cx += (Math.cos(p.rotationY) * w) / 2
    cz -= (Math.sin(p.rotationY) * w) / 2
  }
  return { cx: round(cx), cz: round(cz), w: round(w), d: round(d), deg }
}

const drawable = (p: OipPart) => !SKIP_TYPES.has(p.type) && !CARGO.has(p.packageId ?? '')

/** 平面图中是否画出：关键设备总是画；其他件排除小件、辅助件与占地过小的形状 */
function visible(p: OipPart, key: boolean): boolean {
  if (!drawable(p)) return false
  if (key) return true
  const k = p.packageId ?? ''
  if (HIDDEN.has(k)) return false
  if (k === 'oip.shape') return (num(p.params.length) ?? 0) * (num(p.params.width) ?? 0) >= SHAPE_MIN_AREA
  return true
}

/** 所有可绘制零件的包围盒外扩 margin（默认 1 m），作为厂房边界 */
export function sceneBounds(parts: OipPart[], margin = 1): Bounds {
  const b = { minX: Infinity, minZ: Infinity, maxX: -Infinity, maxZ: -Infinity }
  for (const p of parts) {
    if (!drawable(p)) continue
    const r = partRect(p)
    const a = (r.deg * Math.PI) / 180
    const hx = Math.abs((r.w / 2) * Math.cos(a)) + Math.abs((r.d / 2) * Math.sin(a))
    const hz = Math.abs((r.w / 2) * Math.sin(a)) + Math.abs((r.d / 2) * Math.cos(a))
    b.minX = Math.min(b.minX, r.cx - hx)
    b.maxX = Math.max(b.maxX, r.cx + hx)
    b.minZ = Math.min(b.minZ, r.cz - hz)
    b.maxZ = Math.max(b.maxZ, r.cz + hz)
  }
  return { minX: round(b.minX - margin), minZ: round(b.minZ - margin), maxX: round(b.maxX + margin), maxZ: round(b.maxZ + margin) }
}

export interface LabelBox { id: string; x: number; y: number; w: number; h: number }

/** 标签避让：按 y 从上到下放置，与已放置的标签重叠时逐步上移（中心坐标，世界单位） */
export function placeLabels(labels: LabelBox[]): (LabelBox & { shifted: boolean })[] {
  const placed: (LabelBox & { shifted: boolean })[] = []
  const hit = (a: LabelBox, b: LabelBox) => Math.abs(a.x - b.x) < (a.w + b.w) / 2 && Math.abs(a.y - b.y) < (a.h + b.h) / 2
  for (const l of [...labels].sort((a, b) => b.y - a.y)) {
    const cur = { ...l, shifted: false }
    for (let i = 0; i < 12 && placed.some((p) => hit(cur, p)); i++) {
      cur.y -= cur.h + 0.08
      cur.shifted = true
    }
    placed.push(cur)
  }
  return placed
}

type Kind = 'zone' | 'walk' | 'conveyor' | 'machine' | 'structure' | 'line'
function kindOf(p: OipPart): Kind {
  const k = p.packageId ?? ''
  if (k === 'oip.floor-marking') return /walk|exit|stop bar/i.test(p.name) ? 'walk' : 'zone'
  if (/conveyor|chain-transfer|roller/.test(k)) return 'conveyor'
  if (k === 'oip.fence' || k === 'oip.guard-rail' || k === 'oip.safety-gate') return 'line'
  if (k === 'oip.rack' || k === 'oip.platform' || k === 'oip.stairs') return 'structure'
  return 'machine'
}

const KEY_IDS = new Set(KEY_DEVICES.map((d) => d.id))

export function Plan2D(props: {
  parts: OipPart[]
  keyDeviceIds?: string[]
  /** 物流箭头；不传时画 Demo 场景的「来料」「入库」 */
  flows?: FlowArrow[]
  selectedId: string | null
  onSelect(id: string): void
  height?: number | string
}) {
  const { parts, selectedId, onSelect } = props
  const keyIds = useMemo(() => new Set(props.keyDeviceIds ?? KEY_IDS), [props.keyDeviceIds])
  const bounds = useMemo(() => sceneBounds(parts), [parts])
  const full = { x: bounds.minX, y: bounds.minZ, w: bounds.maxX - bounds.minX, h: bounds.maxZ - bounds.minZ }
  // 初始视野聚焦关键设备区域，「复位」回到这里；缩小可看到整个厂房
  const home = useMemo(() => {
    const k = sceneBounds(parts.filter((p) => keyIds.has(p.id)), 3)
    return { x: k.minX, y: k.minZ, w: k.maxX - k.minX, h: k.maxZ - k.minZ }
  }, [parts, keyIds])
  const [vb, setVb] = useState(home)
  const svgRef = useRef<SVGSVGElement>(null)
  const drag = useRef<{ x: number; y: number; vb: typeof vb; moved: boolean } | null>(null)

  const items = useMemo(
    () =>
      parts
        .filter((p) => visible(p, keyIds.has(p.id)))
        .map((p) => ({ p, r: partRect(p), kind: kindOf(p), key: keyIds.has(p.id) }))
        .sort((a, b) => order(a.kind) - order(b.kind) || Number(a.key) - Number(b.key)),
    [parts, keyIds],
  )

  const zoom = (factor: number, at?: { x: number; y: number }) => {
    setVb((v) => {
      const cx = at?.x ?? v.x + v.w / 2
      const cy = at?.y ?? v.y + v.h / 2
      const w = Math.min(Math.max(v.w * factor, 4), full.w * 1.5)
      const h = (w / v.w) * v.h
      return { x: cx - ((cx - v.x) * w) / v.w, y: cy - ((cy - v.y) * h) / v.h, w, h }
    })
  }
  const zoomRef = useRef(zoom)
  zoomRef.current = zoom
  // 原生非被动 wheel 监听：React 的 onWheel 是被动的，无法阻止页面跟着滚动
  useEffect(() => {
    const svg = svgRef.current
    if (!svg) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const m = svg.getScreenCTM?.()
      let at: { x: number; y: number } | undefined
      if (m && svg.createSVGPoint) {
        const pt = svg.createSVGPoint()
        pt.x = e.clientX
        pt.y = e.clientY
        const w = pt.matrixTransform(m.inverse())
        at = { x: w.x, y: w.y }
      }
      zoomRef.current(e.deltaY > 0 ? 1.15 : 1 / 1.15, at)
    }
    svg.addEventListener('wheel', onWheel, { passive: false })
    return () => svg.removeEventListener('wheel', onWheel)
  }, [])
  const onDown = (e: PointerEvent) => {
    drag.current = { x: e.clientX, y: e.clientY, vb, moved: false }
  }
  const onMove = (e: PointerEvent) => {
    const d = drag.current
    if (!d || !svgRef.current) return
    const rect = svgRef.current.getBoundingClientRect()
    const scale = Math.max(d.vb.w / rect.width, d.vb.h / rect.height)
    const dx = (e.clientX - d.x) * scale
    const dy = (e.clientY - d.y) * scale
    if (Math.abs(e.clientX - d.x) + Math.abs(e.clientY - d.y) > 3) d.moved = true
    setVb({ ...d.vb, x: d.vb.x - dx, y: d.vb.y - dy })
  }
  const onUp = () => {
    setTimeout(() => (drag.current = null), 0)
  }
  const click = (id: string) => {
    if (drag.current?.moved) return
    onSelect(id)
  }

  const label = (id: string) => KEY_DEVICES.find((d) => d.id === id)?.name ?? parts.find((p) => p.id === id)?.name ?? ''
  const fs = 0.42
  const labels = useMemo(() => {
    const boxes = items
      .filter((i) => i.key)
      .map(({ p, r }) => {
        const a = (r.deg * Math.PI) / 180
        const hz = Math.abs((r.w / 2) * Math.sin(a)) + Math.abs((r.d / 2) * Math.cos(a))
        const text = label(p.id)
        return { id: p.id, text, ax: r.cx, ay: r.cz - hz, x: r.cx, y: r.cz - hz - 0.5, w: text.length * fs * 1.02 + 0.5, h: fs * 1.35 }
      })
    const placed = placeLabels(boxes)
    return boxes.map((b) => ({ ...b, ...placed.find((p) => p.id === b.id)! }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items])

  return (
    <div style={{ position: 'relative', height: props.height ?? '100%', background: '#fbfcfe' }}>
      <svg
        ref={svgRef}
        viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`}
        width="100%"
        height="100%"
        style={{ display: 'block', cursor: drag.current ? 'grabbing' : 'grab', userSelect: 'none' }}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerLeave={onUp}
      >
        <defs>
          <pattern id="grid" width="1" height="1" patternUnits="userSpaceOnUse">
            <path d="M 1 0 L 0 0 0 1" fill="none" stroke="#e8edf5" strokeWidth="0.02" />
          </pattern>
          <pattern id="grid5" width="5" height="5" patternUnits="userSpaceOnUse">
            <rect width="5" height="5" fill="url(#grid)" />
            <path d="M 5 0 L 0 0 0 5" fill="none" stroke="#d5deeb" strokeWidth="0.04" />
          </pattern>
          <marker id="arrow" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="3" markerHeight="3" orient="auto-start-reverse">
            <path d="M 0 0 L 10 5 L 0 10 z" fill={COLORS.primary} />
          </marker>
          <marker id="arrowBig" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="4" markerHeight="4" orient="auto-start-reverse">
            <path d="M 0 0 L 10 5 L 0 10 z" fill={COLORS.accent} />
          </marker>
        </defs>

        {/* 厂房地面 */}
        <rect x={bounds.minX} y={bounds.minZ} width={full.w} height={full.h} fill="url(#grid5)" stroke="#8a97b3" strokeWidth={0.12} />

        {items.map(({ p, r, kind, key }) => {
          const on = p.id === selectedId
          const common = { transform: `translate(${r.cx} ${r.cz}) rotate(${r.deg})` }
          const rect = (style: React.SVGProps<SVGRectElement>) => <rect x={-r.w / 2} y={-r.d / 2} width={r.w} height={r.d} {...style} />
          let body: React.ReactNode
          switch (kind) {
            case 'zone':
              body = rect({ fill: 'rgba(242,182,29,.06)', stroke: '#e5b21a', strokeWidth: 0.08, strokeDasharray: '0.4 0.25' })
              break
            case 'walk':
              body = rect({ fill: 'rgba(22,163,74,.08)', stroke: 'rgba(22,163,74,.35)', strokeWidth: 0.04 })
              break
            case 'line':
              body = rect({ fill: '#7d8aa3' })
              break
            case 'structure':
              body = rect({ fill: '#e4e9f1', stroke: '#aab6ca', strokeWidth: 0.05 })
              break
            case 'conveyor':
              body = CURVED.has(p.packageId ?? '') ? (
                <CurveBody r={r} inner={num(p.params.innerRadius) ?? 1} keyed={key} />
              ) : (
                <>
                  {rect({ fill: key ? '#dce7ff' : '#e9eef6', stroke: key ? COLORS.primary : '#9fb0c9', strokeWidth: key ? 0.07 : 0.04 })}
                  <line x1={-r.w / 2 + 0.3} y1={0} x2={r.w / 2 - 0.3} y2={0} stroke={COLORS.primary} strokeWidth={0.05} strokeDasharray="0.25 0.2" markerEnd="url(#arrow)" opacity={0.8} />
                </>
              )
              break
            default:
              body = rect({ fill: key ? '#2a63ff' : '#c3cede', stroke: key ? '#173fb8' : '#98a6bd', strokeWidth: 0.05, rx: 0.12 })
          }
          return (
            <g
              key={p.id}
              {...common}
              onClick={key ? () => click(p.id) : undefined}
              style={{ cursor: key ? 'pointer' : undefined }}
              opacity={selectedId && key && !on ? 0.85 : 1}
            >
              <title>{key ? `${label(p.id)}（${p.id}）` : p.name}</title>
              {body}
              {on && <rect x={-r.w / 2 - 0.25} y={-r.d / 2 - 0.25} width={r.w + 0.5} height={r.d + 0.5} fill="none" stroke={COLORS.accent} strokeWidth={0.12} rx={0.15} />}
            </g>
          )
        })}

        {/* 关键设备标签（不随设备旋转，互相避让；被挪开的标签画引线） */}
        {labels.map((l) => {
          const on = l.id === selectedId
          return (
            <g key={`lbl-${l.id}`} style={{ cursor: 'pointer' }} onClick={() => click(l.id)}>
              {l.shifted && <line x1={l.ax} y1={l.ay} x2={l.x} y2={l.y + l.h / 2} stroke="rgba(11,26,51,.45)" strokeWidth={0.04} />}
              <rect x={l.x - l.w / 2} y={l.y - l.h / 2} width={l.w} height={l.h} rx={0.12} fill={on ? COLORS.accent : 'rgba(11,26,51,.82)'} />
              <text x={l.x} y={l.y + 0.02} fontSize={fs} fill="#fff" textAnchor="middle" dominantBaseline="middle" style={{ fontWeight: 500 }}>
                {l.text}
              </text>
            </g>
          )
        })}

        {/* 比例尺 5 m */}
        <g transform={`translate(${bounds.maxX - 6.5} ${bounds.maxZ - 0.9})`}>
          <path d="M 0 -0.25 L 0 0 L 5 0 L 5 -0.25" fill="none" stroke="#5b6b82" strokeWidth={0.07} />
          <text x={2.5} y={-0.35} fontSize={0.5} fill="#5b6b82" textAnchor="middle">5 m</text>
        </g>

        {/* 主物流方向 */}
        {props.flows ? (
          props.flows.map((f) => <FlowArrowMark key={f.text} f={f} />)
        ) : (
          <>
            <FlowMark x={bounds.minX + 0.6} z={0.04} text="来料" toX={bounds.minX + 3.2} />
            <FlowMark x={12} z={-11.6} text="入库" toX={14.2} />
          </>
        )}
      </svg>

      {/* 工具与图例 */}
      <div style={{ position: 'absolute', right: 16, top: 16, display: 'flex', flexDirection: 'column', gap: 6 }}>
        <Tooltip title="放大" placement="left"><Button icon={<PlusOutlined />} onClick={() => zoom(1 / 1.3)} /></Tooltip>
        <Tooltip title="缩小" placement="left"><Button icon={<MinusOutlined />} onClick={() => zoom(1.3)} /></Tooltip>
        <Tooltip title="复位" placement="left"><Button icon={<CompressOutlined />} onClick={() => setVb(home)} /></Tooltip>
      </div>
      <div className="plan2d-legend m-wrap" style={{ position: 'absolute', left: 16, bottom: 16, background: 'rgba(255,255,255,.94)', border: `1px solid ${COLORS.border}`, borderRadius: 8, padding: '8px 12px', fontSize: 12, color: COLORS.sub, display: 'flex', gap: 14, alignItems: 'center' }}>
        <Legend color="#2a63ff" text="关键设备" />
        <Legend color="#dce7ff" border={COLORS.primary} text="输送（箭头为流向）" />
        <Legend color="rgba(242,182,29,.15)" border="#e5b21a" text="作业区" />
        <Legend color="#7d8aa3" text="围栏" />
      </div>
    </div>
  )
}

function order(k: Kind) {
  return { zone: 0, walk: 1, structure: 2, line: 3, conveyor: 4, machine: 5 }[k]
}

function Legend({ color, border, text }: { color: string; border?: string; text: string }) {
  return (
    <span style={{ display: 'flex', alignItems: 'center', gap: 6, whiteSpace: 'nowrap' }}>
      <span style={{ width: 14, height: 10, background: color, border: border ? `1px solid ${border}` : undefined, borderRadius: 2 }} />
      {text}
    </span>
  )
}

function FlowMark({ x, z, toX, text }: { x: number; z: number; toX: number; text: string }) {
  return (
    <g>
      <line x1={x} y1={z - 1.6} x2={toX} y2={z - 1.6} stroke={COLORS.accent} strokeWidth={0.14} markerEnd="url(#arrowBig)" />
      <text x={(x + toX) / 2} y={z - 2.1} fontSize={0.55} fill={COLORS.accent} textAnchor="middle" style={{ fontWeight: 600 }}>
        {text}
      </text>
    </g>
  )
}

/** 90° 弯道：圆心在方形中心的局部 (−ro/2, +ro/2)，扇区从 −Z 扫到 +X */
function CurveBody({ r, inner, keyed }: { r: Rect; inner: number; keyed: boolean }) {
  const ro = r.w
  const ri = Math.min(inner, ro)
  const d = `M 0 ${-ro} A ${ro} ${ro} 0 0 1 ${ro} 0 L ${ri} 0 A ${ri} ${ri} 0 0 0 0 ${-ri} Z`
  return (
    <path
      data-curve=""
      d={d}
      transform={`translate(${-ro / 2} ${ro / 2})`}
      fill={keyed ? '#dce7ff' : '#e9eef6'}
      stroke={keyed ? COLORS.primary : '#9fb0c9'}
      strokeWidth={keyed ? 0.07 : 0.04}
    />
  )
}

function FlowArrowMark({ f }: { f: FlowArrow }) {
  const [x1, z1] = f.from
  const [x2, z2] = f.to
  // 横向箭头文字在上方；竖向箭头文字在左侧，避免压在线上
  const vertical = Math.abs(z2 - z1) > Math.abs(x2 - x1)
  return (
    <g>
      <line x1={x1} y1={z1} x2={x2} y2={z2} stroke={COLORS.accent} strokeWidth={0.14} markerEnd="url(#arrowBig)" />
      <text
        x={vertical ? x1 - 0.35 : (x1 + x2) / 2}
        y={vertical ? (z1 + z2) / 2 : (z1 + z2) / 2 - 0.5}
        fontSize={0.55}
        fill={COLORS.accent}
        textAnchor={vertical ? 'end' : 'middle'}
        dominantBaseline={vertical ? 'middle' : undefined}
        style={{ fontWeight: 600 }}
      >
        {f.text}
      </text>
    </g>
  )
}
