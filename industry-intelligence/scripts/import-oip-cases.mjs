// 从 docs/ 下的 OIP 项目文件（.oip，zip）提取场景与 PLC 程序，生成演示案例数据 src/data/cases/<id>.json
// 用法：node scripts/import-oip-cases.mjs（需要系统 unzip）。源文件更新后重跑即可。
import { execFileSync } from 'node:child_process'
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const docs = resolve(root, 'docs')
const outDir = resolve(root, 'src/data/cases')
mkdirSync(outDir, { recursive: true })

/** 文件名前缀 → 案例 id */
const CASES = { A: 'food-cell-a', B: 'food-cell-b', C: 'food-cell-c' }

const entry = (file, name) => execFileSync('unzip', ['-p', file, name], { maxBuffer: 64 * 1024 * 1024 }).toString('utf8')

for (const [prefix, id] of Object.entries(CASES)) {
  const name = readdirSync(docs).find((f) => f.startsWith(`${prefix}_`) && f.endsWith('.oip'))
  if (!name) throw new Error(`docs/ 下找不到 ${prefix}_*.oip`)
  const file = resolve(docs, name)
  const project = JSON.parse(entry(file, 'project.json'))
  if (!project.scene || !project.program?.[0]) throw new Error(`${name}：project.json 缺少 scene 或 program`)
  const scene = JSON.parse(entry(file, project.scene))
  const program = entry(file, project.program[0])
  const out = resolve(outDir, `${id}.json`)
  writeFileSync(out, JSON.stringify({ source: name, name: project.name, scene, program }, null, 1) + '\n')
  console.log(`✓ ${id} ← ${name}（${scene.parts.length} 个零件）`)
}
