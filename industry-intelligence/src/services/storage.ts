/** 极简 KV 存储：浏览器用 localStorage，测试用内存实现 */
export interface KV {
  get(k: string): string | null
  set(k: string, v: string): void
  remove(k: string): void
}

export const browserKV: KV = {
  get: (k) => localStorage.getItem(k),
  set: (k, v) => localStorage.setItem(k, v),
  remove: (k) => localStorage.removeItem(k),
}

export function memoryKV(): KV {
  const m = new Map<string, string>()
  return { get: (k) => m.get(k) ?? null, set: (k, v) => void m.set(k, v), remove: (k) => void m.delete(k) }
}
