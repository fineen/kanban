import { spawn } from 'node:child_process'
import esbuild from 'esbuild'

const shared = {
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node20',
  logLevel: 'info',
  external: ['electron'],
}

await esbuild.build({ ...shared, entryPoints: ['electron/main.ts'], outfile: 'dist-electron/main.js' })
await esbuild.build({ ...shared, entryPoints: ['electron/preload.ts'], outfile: 'dist-electron/preload.js' })

const url = 'http://localhost:3000'

async function waitForServer() {
  const deadline = Date.now() + 60_000
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url)
      if (res.ok) return true
    } catch {
      // 服务器尚未就绪，继续重试
    }
    await new Promise((resolve) => setTimeout(resolve, 500))
  }
  return false
}

if (!(await waitForServer())) {
  console.error('Next.js 开发服务器未在 60 秒内就绪')
  process.exit(1)
}

const electronPath = (await import('electron')).default
const child = spawn(electronPath, ['.'], {
  stdio: 'inherit',
  env: { ...process.env, ELECTRON_RENDERER_URL: url, ELECTRON_DISABLE_SECURITY_WARNINGS: 'true' },
})
child.on('exit', (code) => process.exit(code ?? 0))
