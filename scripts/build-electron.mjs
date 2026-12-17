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
