import { execFileSync } from 'node:child_process'
import { mkdirSync, rmSync } from 'node:fs'
import path from 'node:path'
import sharp from 'sharp'

const root = process.cwd()
const svgPath = path.join(root, 'public', 'logo.svg')
const publicPng = path.join(root, 'public', 'logo.png')
const buildDir = path.join(root, 'build')
const masterPng = path.join(buildDir, 'icon.png')
const iconsetDir = path.join(buildDir, 'icon.iconset')
const icnsPath = path.join(buildDir, 'icon.icns')

const iconsetSizes = [
  ['icon_16x16.png', 16],
  ['icon_16x16@2x.png', 32],
  ['icon_32x32.png', 32],
  ['icon_32x32@2x.png', 64],
  ['icon_128x128.png', 128],
  ['icon_128x128@2x.png', 256],
  ['icon_256x256.png', 256],
  ['icon_256x256@2x.png', 512],
  ['icon_512x512.png', 512],
  ['icon_512x512@2x.png', 1024],
]

async function render(size, outputPath) {
  await sharp(svgPath, { density: 144 }).resize(size, size).png().toFile(outputPath)
}

mkdirSync(buildDir, { recursive: true })
rmSync(iconsetDir, { recursive: true, force: true })
mkdirSync(iconsetDir, { recursive: true })

await render(1024, masterPng)
await render(1024, publicPng)
for (const [name, size] of iconsetSizes) {
  await render(size, path.join(iconsetDir, name))
}

execFileSync('iconutil', ['-c', 'icns', iconsetDir, '-o', icnsPath], { stdio: 'inherit' })
rmSync(iconsetDir, { recursive: true, force: true })

console.log(
  `已生成：\n  ${path.relative(root, icnsPath)}\n  ${path.relative(root, masterPng)}\n  ${path.relative(root, publicPng)}`,
)
