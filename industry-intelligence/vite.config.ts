import { configDefaults, defineConfig } from 'vitest/config'
import type { Plugin } from 'vite'
import react from '@vitejs/plugin-react'

/** 门户与 OIP 同源，且都跨源隔离（OIP 的多线程物理需要 SharedArrayBuffer） */
const COI = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
  'Cross-Origin-Resource-Policy': 'same-origin',
}

const OIP_ORIGIN = process.env.OIP_ORIGIN ?? 'http://localhost:5173'

/** 根路径跳到门户；其余非 /portal 路径交给代理转发给 OIP */
const rootRedirect = (): Plugin => ({
  name: 'portal-root-redirect',
  configureServer(server) {
    server.middlewares.use((req, res, next) => {
      if (req.url === '/' || req.url === '/index.html') {
        res.statusCode = 302
        res.setHeader('Location', '/portal/')
        res.end()
        return
      }
      next()
    })
  },
})

export default defineConfig({
  base: '/portal/',
  plugins: [react(), rootRedirect()],
  server: {
    port: 5180,
    strictPort: true,
    headers: COI,
    proxy: {
      '^/(?!portal(/|$)).*': { target: OIP_ORIGIN, ws: true },
    },
  },
  preview: { port: 5180, headers: COI },
  // .superpowers 下是本地备份与工作区（git 忽略），不参与测试
  test: { environment: 'jsdom', globals: true, setupFiles: ['src/test/setup.ts'], exclude: [...configDefaults.exclude, '.superpowers/**'] },
})
