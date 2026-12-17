# 任务看板桌面应用 Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** 构建一个个人使用的 macOS 任务看板桌面应用「任务看板」，支持项目、阶段、任务的完整管理、拖拽排序与流转，数据保存在本地 SQLite，并产出 arm64 / x64 双架构 dmg/zip 安装包。

**Architecture:** Electron 主进程通过 Node.js 内置 `node:sqlite`（`DatabaseSync`）持有 SQLite 数据库，经 `ipcMain.handle` 与 preload 的 `contextBridge` 暴露给渲染进程；渲染进程是 Next.js 16 静态导出（`output: 'export'`）的单页客户端应用，用 `@dnd-kit` 实现阶段横向排序与任务跨列拖拽，Tailwind CSS 4 实现浅色简洁界面。

**Tech Stack:** Electron 45、Next.js 16（App Router，静态导出）、React 19、TypeScript 5.9、Tailwind CSS 4、@dnd-kit/core + sortable + utilities、node:sqlite、esbuild、vitest、electron-builder、sharp（仅生成图标）。

**设计文档：** `docs/plans/2026-12-17-task-kanban-design.md`。实现相对设计文档有两处细化：数据库驱动由 `better-sqlite3` 改为 Node/Electron 内置的 `node:sqlite`（免原生模块重编译，系统 Node 22 可直接跑测试，arm64 主机交叉打 x64 包更稳）；`removeProject` 在事务中先删任务再删项目，避免 `RESTRICT` 阻止外键级联。设计文档已同步更新。

**前置环境：** macOS（本机 macOS 15.6.1 arm64）、Node 22.22.0、npm 10.9.4、系统自带 `sips` / `iconutil`。所有依赖版本已在 npm 镜像上确认存在，按文中的版本范围安装即可。

**通用约定：**
- 每个任务完成后单独 `git commit`，提交信息使用文中的写法。
- TypeScript 严格模式；渲染进程组件文件顶部写 `'use client'`。
- 所有代码路径相对仓库根目录 `/Users/yinghekeji/workspace/kanban`。

---

### Task 1: 工程脚手架与构建管道

**Files:**
- Create: `.gitignore`
- Create: `.npmrc`
- Create: `package.json`
- Create: `tsconfig.json`
- Create: `next.config.ts`
- Create: `postcss.config.mjs`
- Create: `vitest.config.ts`
- Create: `electron-builder.yml`
- Create: `scripts/build-electron.mjs`
- Create: `scripts/dev-electron.mjs`
- Create: `electron/main.ts`（临时占位，Task 4 替换）
- Create: `electron/preload.ts`（临时占位，Task 4 替换）
- Create: `app/globals.css`
- Create: `app/layout.tsx`
- Create: `app/page.tsx`（临时占位，Task 9 替换）

**Step 1: 创建配置文件与最小骨架**

`.gitignore`：

```gitignore
node_modules/
.next/
out/
dist-electron/
release/
build/icon.iconset/
*.tsbuildinfo
.DS_Store
*.db
*.db-wal
*.db-shm
```

`.npmrc`（中国镜像）：

```ini
registry=https://registry.npmmirror.com
electron_mirror=https://npmmirror.com/mirrors/electron/
electron_builder_binaries_mirror=https://npmmirror.com/mirrors/electron-builder-binaries/
```

`package.json`（全部依赖放在 `devDependencies`：Next 产物是静态文件，主进程由 esbuild 打包成自包含 CJS，运行时不需要 `node_modules`）：

```json
{
  "name": "task-kanban",
  "version": "1.0.0",
  "private": true,
  "description": "任务看板 - 个人任务看板桌面应用",
  "main": "dist-electron/main.js",
  "scripts": {
    "dev": "concurrently -k -n next,electron -c blue,green \"next dev -p 3000\" \"node scripts/dev-electron.mjs\"",
    "build:next": "next build",
    "build:electron": "node scripts/build-electron.mjs",
    "build": "npm run build:next && npm run build:electron",
    "start": "electron .",
    "test": "vitest run",
    "icons": "node scripts/generate-icons.mjs",
    "dist:mac": "npm run build && CSC_IDENTITY_AUTO_DISCOVERY=false ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/ ELECTRON_BUILDER_BINARIES_MIRROR=https://npmmirror.com/mirrors/electron-builder-binaries/ electron-builder --mac --arm64 --x64"
  },
  "devDependencies": {
    "@dnd-kit/core": "^6.3.1",
    "@dnd-kit/sortable": "^10.0.0",
    "@dnd-kit/utilities": "^3.2.2",
    "@tailwindcss/postcss": "^4.3.5",
    "@types/node": "^22.20.8",
    "@types/react": "^19.3.4",
    "@types/react-dom": "^19.3.0",
    "concurrently": "^10.1.0",
    "electron": "^45.8.1",
    "electron-builder": "^26.18.0",
    "esbuild": "^0.28.2",
    "next": "^16.5.3",
    "postcss": "^8.5.35",
    "react": "^19.3.1",
    "react-dom": "^19.3.1",
    "sharp": "^0.35.6",
    "tailwindcss": "^4.3.5",
    "typescript": "^5.9.3",
    "vitest": "^5.1.2"
  }
}
```

`tsconfig.json`：

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "lib": ["dom", "dom.iterable", "esnext"],
    "allowJs": false,
    "skipLibCheck": true,
    "strict": true,
    "noEmit": true,
    "esModuleInterop": true,
    "module": "esnext",
    "moduleResolution": "bundler",
    "resolveJsonModule": true,
    "isolatedModules": true,
    "jsx": "preserve",
    "incremental": true,
    "plugins": [{ "name": "next" }],
    "paths": { "@/*": ["./*"] }
  },
  "include": ["next-env.d.ts", "**/*.ts", "**/*.tsx", ".next/types/**/*.ts"],
  "exclude": ["node_modules", "out", "dist-electron", "release"]
}
```

`next.config.ts`（生产构建把资源路径改成相对路径，保证 `file://` 加载可用；开发模式不加前缀以免 HMR 失效）：

```ts
import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  output: 'export',
  images: { unoptimized: true },
  assetPrefix: process.env.NODE_ENV === 'production' ? './' : undefined,
  devIndicators: false,
}

export default nextConfig
```

`postcss.config.mjs`：

```js
export default {
  plugins: {
    '@tailwindcss/postcss': {},
  },
}
```

`vitest.config.ts`：

```ts
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
})
```

`electron-builder.yml`：

```yaml
appId: com.kanban.tasks
productName: 任务看板
copyright: Copyright © 2026
artifactName: "TaskKanban-${version}-${arch}.${ext}"
directories:
  output: release
  buildResources: build
files:
  - out/**
  - dist-electron/**
  - package.json
asar: true
npmRebuild: false
electronDownload:
  mirror: https://npmmirror.com/mirrors/electron/
mac:
  target:
    - dmg
    - zip
  icon: build/icon.icns
  category: public.app-category.productivity
  hardenedRuntime: false
  gatekeeperAssess: false
```

`scripts/build-electron.mjs`：

```js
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
```

`scripts/dev-electron.mjs`：

```js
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
```

`electron/main.ts`（占位，验证管道用）：

```ts
import { app, BrowserWindow } from 'electron'
import path from 'node:path'

app.whenReady().then(() => {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      sandbox: false,
    },
  })
  const devUrl = process.env.ELECTRON_RENDERER_URL
  if (devUrl) {
    win.loadURL(devUrl)
  } else {
    win.loadFile(path.join(__dirname, '..', 'out', 'index.html'))
  }
})
```

`electron/preload.ts`（占位）：

```ts
import { contextBridge } from 'electron'

contextBridge.exposeInMainWorld('kanban', {})
```

`app/globals.css`：

```css
@import "tailwindcss";

html,
body {
  height: 100%;
}

body {
  margin: 0;
  background-color: #f8fafc;
  color: #1e293b;
  font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Helvetica Neue", "Microsoft YaHei", sans-serif;
  -webkit-font-smoothing: antialiased;
}

.drag-region {
  -webkit-app-region: drag;
}

.no-drag {
  -webkit-app-region: no-drag;
}

button {
  cursor: pointer;
}
```

`app/layout.tsx`（使用系统字体，不引用 `next/font/google`，避免国内网络不可用）：

```tsx
import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import './globals.css'

export const metadata: Metadata = {
  title: '任务看板',
  description: '个人任务看板桌面应用',
}

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  )
}
```

`app/page.tsx`（占位）：

```tsx
export default function Home() {
  return (
    <main className="flex h-screen items-center justify-center text-lg font-medium text-slate-800">
      任务看板
    </main>
  )
}
```

**Step 2: 安装依赖（走中国镜像）**

Run: `npm install`
Expected: 安装成功，生成 `node_modules/` 与 `package-lock.json`；electron 二进制从 npmmirror 下载；无编译原生模块。

**Step 3: 验证 Next.js 静态导出**

Run: `npm run build:next`
Expected: 构建成功，出现 `out/index.html` 与 `out/_next/`；`grep -o '\./_next[^"]*' out/index.html | head -3` 能匹配到相对路径资源。
说明：Next 首次构建会自动生成 `next-env.d.ts`，并可能微调 `tsconfig.json` 的 `include`（如加入 `.next/dev/types/**/*.ts`），属正常现象，一并提交。

**Step 4: 验证 Electron 主进程打包**

Run: `npm run build:electron`
Expected: 生成 `dist-electron/main.js` 与 `dist-electron/preload.js`。

**Step 5: 类型检查**

Run: `npx tsc --noEmit`
Expected: 无输出，退出码 0。

**Step 6: 提交**

```bash
git add -A
git commit -m "chore: 搭建 Electron + Next.js 工程脚手架与构建管道"
```

---

### Task 2: 共享类型 `shared/types.ts`

**Files:**
- Create: `shared/types.ts`

**Step 1: 写入共享类型、IPC 通道常量与 `KanbanApi` 接口**

```ts
export interface Project {
  id: number
  name: string
  position: number
  createdAt: string
}

export interface Stage {
  id: number
  projectId: number
  name: string
  position: number
}

export interface Task {
  id: number
  stageId: number
  title: string
  content: string
  startDate: string | null
  dueDate: string | null
  position: number
  createdAt: string
  updatedAt: string
}

export interface TaskInput {
  stageId: number
  title: string
  content?: string
  startDate?: string | null
  dueDate?: string | null
}

export type ApiResult<T> = { ok: true; data: T } | { ok: false; error: string }

export interface KanbanApi {
  projects: {
    list(): Promise<ApiResult<Project[]>>
    create(name: string): Promise<ApiResult<Project>>
    rename(id: number, name: string): Promise<ApiResult<Project>>
    remove(id: number): Promise<ApiResult<void>>
  }
  stages: {
    list(projectId: number): Promise<ApiResult<Stage[]>>
    create(projectId: number, name: string): Promise<ApiResult<Stage>>
    rename(id: number, name: string): Promise<ApiResult<Stage>>
    reorder(projectId: number, orderedIds: number[]): Promise<ApiResult<Stage[]>>
    remove(id: number): Promise<ApiResult<void>>
  }
  tasks: {
    list(projectId: number): Promise<ApiResult<Task[]>>
    create(input: TaskInput): Promise<ApiResult<Task>>
    update(id: number, input: TaskInput): Promise<ApiResult<Task>>
    move(id: number, toStageId: number, toIndex: number): Promise<ApiResult<Task>>
    remove(id: number): Promise<ApiResult<void>>
  }
}

export const IPC = {
  projectsList: 'projects:list',
  projectsCreate: 'projects:create',
  projectsRename: 'projects:rename',
  projectsRemove: 'projects:remove',
  stagesList: 'stages:list',
  stagesCreate: 'stages:create',
  stagesRename: 'stages:rename',
  stagesReorder: 'stages:reorder',
  stagesRemove: 'stages:remove',
  tasksList: 'tasks:list',
  tasksCreate: 'tasks:create',
  tasksUpdate: 'tasks:update',
  tasksMove: 'tasks:move',
  tasksRemove: 'tasks:remove',
} as const
```

**Step 2: 类型检查并提交**

Run: `npx tsc --noEmit`
Expected: 无输出，退出码 0。

```bash
git add shared/types.ts
git commit -m "feat: 添加跨进程共享类型与 IPC 通道定义"
```

---

### Task 3: 数据库层（TDD）

**Files:**
- Create: `tests/db.test.ts`
- Create: `electron/db.ts`

**Step 1: 写失败的测试 `tests/db.test.ts`**

```ts
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DbError, openDatabase, type KanbanDb } from '../electron/db'

let db: KanbanDb

beforeEach(() => {
  db = openDatabase(':memory:')
})

afterEach(() => {
  db.close()
})

describe('项目', () => {
  it('创建、列出并重命名项目', () => {
    const a = db.createProject('  项目 A  ')
    const b = db.createProject('项目 B')
    expect(a).toMatchObject({ name: '项目 A', position: 0 })
    expect(b.position).toBe(1)
    db.renameProject(a.id, '项目 A2')
    expect(db.listProjects().map((p) => p.name)).toEqual(['项目 A2', '项目 B'])
  })

  it('拒绝空项目名', () => {
    expect(() => db.createProject('   ')).toThrowError(DbError)
    expect(() => db.createProject('   ')).toThrowError('项目名称不能为空')
  })

  it('删除项目时一并删除阶段与任务', () => {
    const project = db.createProject('项目')
    const stage = db.createStage(project.id, '规划中')
    db.createTask({ stageId: stage.id, title: '任务 1' })
    db.removeProject(project.id)
    expect(db.listProjects()).toEqual([])
    expect(db.listStages(project.id)).toEqual([])
    expect(db.listTasks(project.id)).toEqual([])
  })
})

describe('阶段', () => {
  it('按顺序创建、重命名与重排阶段', () => {
    const project = db.createProject('项目')
    const s1 = db.createStage(project.id, '规划中')
    const s2 = db.createStage(project.id, '执行中')
    const s3 = db.createStage(project.id, '审查中')
    expect([s1.position, s2.position, s3.position]).toEqual([0, 1, 2])
    db.renameStage(s2.id, '开发中')
    const reordered = db.reorderStages(project.id, [s3.id, s1.id, s2.id])
    expect(reordered.map((s) => s.name)).toEqual(['审查中', '规划中', '开发中'])
    expect(reordered.map((s) => s.position)).toEqual([0, 1, 2])
  })

  it('拒绝无效的阶段顺序', () => {
    const project = db.createProject('项目')
    const other = db.createProject('其它')
    const s1 = db.createStage(project.id, 'A')
    const s2 = db.createStage(project.id, 'B')
    const foreign = db.createStage(other.id, 'X')
    expect(() => db.reorderStages(project.id, [s1.id, foreign.id])).toThrowError('阶段顺序无效')
    expect(() => db.reorderStages(project.id, [s1.id])).toThrowError('阶段顺序无效')
    expect(() => db.reorderStages(project.id, [s1.id, s1.id])).toThrowError('阶段顺序无效')
    expect(db.listStages(project.id).map((s) => s.id)).toEqual([s1.id, s2.id])
  })

  it('有任务的阶段不能删除，空阶段删除后重排', () => {
    const project = db.createProject('项目')
    const s1 = db.createStage(project.id, 'A')
    const s2 = db.createStage(project.id, 'B')
    const s3 = db.createStage(project.id, 'C')
    const task = db.createTask({ stageId: s2.id, title: '任务' })
    expect(() => db.removeStage(s2.id)).toThrowError('该阶段下还有 1 个任务，无法删除')
    expect(db.listStages(project.id)).toHaveLength(3)
    db.removeTask(task.id)
    db.removeStage(s2.id)
    expect(db.listStages(project.id).map((s) => s.name)).toEqual(['A', 'C'])
    expect(db.listStages(project.id).map((s) => s.position)).toEqual([0, 1])
  })
})

describe('任务', () => {
  it('创建任务时归入指定阶段并追加到末尾', () => {
    const project = db.createProject('项目')
    const stage = db.createStage(project.id, '规划中')
    const t1 = db.createTask({
      stageId: stage.id,
      title: ' 任务一 ',
      content: '内容',
      startDate: '2026-12-01',
      dueDate: '2026-12-10',
    })
    const t2 = db.createTask({ stageId: stage.id, title: '任务二' })
    expect(t1).toMatchObject({
      stageId: stage.id,
      title: '任务一',
      content: '内容',
      startDate: '2026-12-01',
      dueDate: '2026-12-10',
      position: 0,
    })
    expect(t2).toMatchObject({ content: '', startDate: null, dueDate: null, position: 1 })
  })

  it('校验必填字段与日期格式', () => {
    const project = db.createProject('项目')
    const stage = db.createStage(project.id, '阶段')
    expect(() => db.createTask({ stageId: stage.id, title: '   ' })).toThrowError('任务标题不能为空')
    expect(() => db.createTask({ stageId: 9999, title: '任务' })).toThrowError('阶段不存在')
    expect(() => db.createTask({ stageId: stage.id, title: '任务', startDate: '2026-13-01' })).toThrowError(
      '开始时间格式不正确',
    )
    expect(() => db.createTask({ stageId: stage.id, title: '任务', dueDate: '2026/12/01' })).toThrowError(
      '截止时间格式不正确',
    )
  })

  it('编辑任务可修改全部字段与阶段，跨阶段后追加到末尾', () => {
    const project = db.createProject('项目')
    const s1 = db.createStage(project.id, 'A')
    const s2 = db.createStage(project.id, 'B')
    const a = db.createTask({ stageId: s1.id, title: 'A 任务' })
    const b = db.createTask({ stageId: s1.id, title: 'B 任务' })
    const c = db.createTask({ stageId: s2.id, title: 'C 任务' })
    const updated = db.updateTask(b.id, {
      stageId: s2.id,
      title: 'B2',
      content: '说明',
      startDate: null,
      dueDate: '2026-12-31',
    })
    expect(updated).toMatchObject({ stageId: s2.id, title: 'B2', content: '说明', dueDate: '2026-12-31', position: 1 })
    expect(db.listTasks(project.id).filter((t) => t.stageId === s1.id)).toEqual([a])
    expect(db.listTasks(project.id).filter((t) => t.stageId === s2.id).map((t) => t.id)).toEqual([c.id, b.id])
  })

  it('拖拽移动任务：同列重排与跨列移动后位置连续', () => {
    const project = db.createProject('项目')
    const s1 = db.createStage(project.id, 'A')
    const s2 = db.createStage(project.id, 'B')
    const t1 = db.createTask({ stageId: s1.id, title: '1' })
    const t3 = db.createTask({ stageId: s1.id, title: '3' })
    db.createTask({ stageId: s1.id, title: '2' })
    // 同列：把 1 移到末尾（索引 2）
    db.moveTask(t1.id, s1.id, 2)
    expect(
      db
        .listTasks(project.id)
        .filter((t) => t.stageId === s1.id)
        .map((t) => [t.title, t.position]),
    ).toEqual([
      ['2', 0],
      ['3', 1],
      ['1', 2],
    ])
    // 跨列：把 3 移到 B 列索引 0
    db.moveTask(t3.id, s2.id, 0)
    expect(
      db
        .listTasks(project.id)
        .filter((t) => t.stageId === s1.id)
        .map((t) => [t.title, t.position]),
    ).toEqual([
      ['2', 0],
      ['1', 1],
    ])
    expect(
      db
        .listTasks(project.id)
        .filter((t) => t.stageId === s2.id)
        .map((t) => [t.title, t.position]),
    ).toEqual([['3', 0]])
    // 越界索引会被收敛到末尾
    const t4 = db.createTask({ stageId: s2.id, title: '4' })
    const moved = db.moveTask(t4.id, s2.id, 99)
    expect(moved.position).toBe(1)
  })

  it('删除任务后同阶段位置重新连续', () => {
    const project = db.createProject('项目')
    const stage = db.createStage(project.id, 'A')
    const t1 = db.createTask({ stageId: stage.id, title: '1' })
    const t2 = db.createTask({ stageId: stage.id, title: '2' })
    const t3 = db.createTask({ stageId: stage.id, title: '3' })
    db.removeTask(t1.id)
    expect(db.listTasks(project.id).map((t) => [t.id, t.position])).toEqual([
      [t2.id, 0],
      [t3.id, 1],
    ])
  })
})

describe('持久化', () => {
  it('重新打开数据库文件后数据仍在', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'kanban-test-'))
    const file = path.join(dir, 'test.db')
    const first = openDatabase(file)
    const project = first.createProject('持久化项目')
    first.createStage(project.id, '阶段')
    first.close()
    const second = openDatabase(file)
    expect(second.listProjects().map((p) => p.name)).toEqual(['持久化项目'])
    expect(second.listStages(project.id).map((s) => s.name)).toEqual(['阶段'])
    second.close()
    rmSync(dir, { recursive: true, force: true })
  })
})
```

**Step 2: 运行测试确认失败**

Run: `npm test`
Expected: FAIL，提示找不到模块 `../electron/db`。

**Step 3: 实现 `electron/db.ts`**

```ts
import { DatabaseSync } from 'node:sqlite'
import type { Project, Stage, Task, TaskInput } from '../shared/types'

export class DbError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'DbError'
  }
}

interface ProjectRow {
  id: number
  name: string
  position: number
  created_at: string
}

interface StageRow {
  id: number
  project_id: number
  name: string
  position: number
}

interface TaskRow {
  id: number
  stage_id: number
  title: string
  content: string
  start_date: string | null
  due_date: string | null
  position: number
  created_at: string
  updated_at: string
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS projects (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  position INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS stages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  position INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS tasks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  stage_id INTEGER NOT NULL REFERENCES stages(id) ON DELETE RESTRICT,
  title TEXT NOT NULL,
  content TEXT NOT NULL DEFAULT '',
  start_date TEXT,
  due_date TEXT,
  position INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_stages_project ON stages(project_id, position);
CREATE INDEX IF NOT EXISTS idx_tasks_stage ON tasks(stage_id, position);
`

export interface KanbanDb {
  close(): void
  listProjects(): Project[]
  createProject(name: string): Project
  renameProject(id: number, name: string): Project
  removeProject(id: number): void
  listStages(projectId: number): Stage[]
  createStage(projectId: number, name: string): Stage
  renameStage(id: number, name: string): Stage
  reorderStages(projectId: number, orderedIds: number[]): Stage[]
  removeStage(id: number): void
  listTasks(projectId: number): Task[]
  createTask(input: TaskInput): Task
  updateTask(id: number, input: TaskInput): Task
  moveTask(id: number, toStageId: number, toIndex: number): Task
  removeTask(id: number): void
}

function toProject(row: ProjectRow): Project {
  return { id: row.id, name: row.name, position: row.position, createdAt: row.created_at }
}

function toStage(row: StageRow): Stage {
  return { id: row.id, projectId: row.project_id, name: row.name, position: row.position }
}

function toTask(row: TaskRow): Task {
  return {
    id: row.id,
    stageId: row.stage_id,
    title: row.title,
    content: row.content,
    startDate: row.start_date,
    dueDate: row.due_date,
    position: row.position,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

function cleanName(value: unknown, label: string): string {
  const name = typeof value === 'string' ? value.trim() : ''
  if (!name) throw new DbError(`${label}不能为空`)
  return name
}

function cleanTitle(value: unknown): string {
  const title = typeof value === 'string' ? value.trim() : ''
  if (!title) throw new DbError('任务标题不能为空')
  return title
}

function cleanContent(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function cleanDate(value: unknown, label: string): string | null {
  if (value == null || value === '') return null
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new DbError(`${label}格式不正确`)
  }
  const [year, month, day] = value.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    throw new DbError(`${label}格式不正确`)
  }
  return value
}

function cleanId(value: unknown): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value <= 0) {
    throw new DbError('参数无效')
  }
  return value
}

export function openDatabase(filename: string): KanbanDb {
  const db = new DatabaseSync(filename)
  db.exec('PRAGMA foreign_keys = ON;')
  db.exec('PRAGMA journal_mode = WAL;')
  db.exec(SCHEMA)

  const tx = <T>(fn: () => T): T => {
    db.exec('BEGIN')
    try {
      const result = fn()
      db.exec('COMMIT')
      return result
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  }

  const getProjectRow = (id: number): ProjectRow => {
    const row = db.prepare('SELECT * FROM projects WHERE id = ?').get(id) as unknown as ProjectRow | undefined
    if (!row) throw new DbError('项目不存在')
    return row
  }

  const getStageRow = (id: number): StageRow => {
    const row = db.prepare('SELECT * FROM stages WHERE id = ?').get(id) as unknown as StageRow | undefined
    if (!row) throw new DbError('阶段不存在')
    return row
  }

  const getTaskRow = (id: number): TaskRow => {
    const row = db.prepare('SELECT * FROM tasks WHERE id = ?').get(id) as unknown as TaskRow | undefined
    if (!row) throw new DbError('任务不存在')
    return row
  }

  const renumberStages = (projectId: number): void => {
    const rows = db
      .prepare('SELECT id FROM stages WHERE project_id = ? ORDER BY position ASC, id ASC')
      .all(projectId) as unknown as { id: number }[]
    const update = db.prepare('UPDATE stages SET position = ? WHERE id = ?')
    rows.forEach((row, index) => update.run(index, row.id))
  }

  const renumberTasks = (stageId: number): void => {
    const rows = db
      .prepare('SELECT id FROM tasks WHERE stage_id = ? ORDER BY position ASC, id ASC')
      .all(stageId) as unknown as { id: number }[]
    const update = db.prepare('UPDATE tasks SET position = ? WHERE id = ?')
    rows.forEach((row, index) => update.run(index, row.id))
  }

  const listStages = (rawProjectId: number): Stage[] => {
    const projectId = cleanId(rawProjectId)
    const rows = db
      .prepare('SELECT * FROM stages WHERE project_id = ? ORDER BY position ASC, id ASC')
      .all(projectId) as unknown as StageRow[]
    return rows.map(toStage)
  }

  return {
    close() {
      db.close()
    },

    listProjects() {
      const rows = db
        .prepare('SELECT * FROM projects ORDER BY position ASC, id ASC')
        .all() as unknown as ProjectRow[]
      return rows.map(toProject)
    },

    createProject(rawName) {
      const name = cleanName(rawName, '项目名称')
      return tx(() => {
        const next = db
          .prepare('SELECT COALESCE(MAX(position), -1) + 1 AS next FROM projects')
          .get() as unknown as { next: number }
        const info = db.prepare('INSERT INTO projects (name, position) VALUES (?, ?)').run(name, next.next)
        return toProject(getProjectRow(Number(info.lastInsertRowid)))
      })
    },

    renameProject(rawId, rawName) {
      const id = cleanId(rawId)
      const name = cleanName(rawName, '项目名称')
      getProjectRow(id)
      db.prepare('UPDATE projects SET name = ? WHERE id = ?').run(name, id)
      return toProject(getProjectRow(id))
    },

    removeProject(rawId) {
      const id = cleanId(rawId)
      getProjectRow(id)
      tx(() => {
        db.prepare('DELETE FROM tasks WHERE stage_id IN (SELECT id FROM stages WHERE project_id = ?)').run(id)
        db.prepare('DELETE FROM projects WHERE id = ?').run(id)
      })
    },

    listStages,

    createStage(rawProjectId, rawName) {
      const projectId = cleanId(rawProjectId)
      const name = cleanName(rawName, '阶段名称')
      getProjectRow(projectId)
      return tx(() => {
        const next = db
          .prepare('SELECT COALESCE(MAX(position), -1) + 1 AS next FROM stages WHERE project_id = ?')
          .get(projectId) as unknown as { next: number }
        const info = db
          .prepare('INSERT INTO stages (project_id, name, position) VALUES (?, ?, ?)')
          .run(projectId, name, next.next)
        return toStage(getStageRow(Number(info.lastInsertRowid)))
      })
    },

    renameStage(rawId, rawName) {
      const id = cleanId(rawId)
      const name = cleanName(rawName, '阶段名称')
      getStageRow(id)
      db.prepare('UPDATE stages SET name = ? WHERE id = ?').run(name, id)
      return toStage(getStageRow(id))
    },

    reorderStages(rawProjectId, orderedIds) {
      const projectId = cleanId(rawProjectId)
      getProjectRow(projectId)
      if (!Array.isArray(orderedIds)) throw new DbError('阶段顺序无效')
      const ids = orderedIds.map(cleanId)
      tx(() => {
        const existing = db
          .prepare('SELECT id FROM stages WHERE project_id = ?')
          .all(projectId) as unknown as { id: number }[]
        const existingIds = new Set(existing.map((row) => row.id))
        const uniqueIds = new Set(ids)
        if (
          ids.length !== existing.length ||
          uniqueIds.size !== ids.length ||
          ids.some((id) => !existingIds.has(id))
        ) {
          throw new DbError('阶段顺序无效')
        }
        const update = db.prepare('UPDATE stages SET position = ? WHERE id = ?')
        ids.forEach((id, index) => update.run(index, id))
      })
      return listStages(projectId)
    },

    removeStage(rawId) {
      const id = cleanId(rawId)
      const stage = getStageRow(id)
      tx(() => {
        const count = db.prepare('SELECT COUNT(*) AS count FROM tasks WHERE stage_id = ?').get(id) as unknown as {
          count: number
        }
        if (count.count > 0) throw new DbError(`该阶段下还有 ${count.count} 个任务，无法删除`)
        db.prepare('DELETE FROM stages WHERE id = ?').run(id)
        renumberStages(stage.project_id)
      })
    },

    listTasks(rawProjectId) {
      const projectId = cleanId(rawProjectId)
      const rows = db
        .prepare(
          `SELECT t.* FROM tasks t
           JOIN stages s ON s.id = t.stage_id
           WHERE s.project_id = ?
           ORDER BY s.position ASC, t.position ASC, t.id ASC`,
        )
        .all(projectId) as unknown as TaskRow[]
      return rows.map(toTask)
    },

    createTask(rawInput) {
      if (!rawInput || typeof rawInput !== 'object') throw new DbError('参数无效')
      const stageId = cleanId(rawInput.stageId)
      const title = cleanTitle(rawInput.title)
      const content = cleanContent(rawInput.content)
      const startDate = cleanDate(rawInput.startDate, '开始时间')
      const dueDate = cleanDate(rawInput.dueDate, '截止时间')
      getStageRow(stageId)
      return tx(() => {
        const next = db
          .prepare('SELECT COALESCE(MAX(position), -1) + 1 AS next FROM tasks WHERE stage_id = ?')
          .get(stageId) as unknown as { next: number }
        const info = db
          .prepare(
            `INSERT INTO tasks (stage_id, title, content, start_date, due_date, position)
             VALUES (?, ?, ?, ?, ?, ?)`,
          )
          .run(stageId, title, content, startDate, dueDate, next.next)
        return toTask(getTaskRow(Number(info.lastInsertRowid)))
      })
    },

    updateTask(rawId, rawInput) {
      const id = cleanId(rawId)
      if (!rawInput || typeof rawInput !== 'object') throw new DbError('参数无效')
      const stageId = cleanId(rawInput.stageId)
      const title = cleanTitle(rawInput.title)
      const content = cleanContent(rawInput.content)
      const startDate = cleanDate(rawInput.startDate, '开始时间')
      const dueDate = cleanDate(rawInput.dueDate, '截止时间')
      return tx(() => {
        const existing = getTaskRow(id)
        getStageRow(stageId)
        db.prepare(
          `UPDATE tasks
           SET stage_id = ?, title = ?, content = ?, start_date = ?, due_date = ?, updated_at = datetime('now')
           WHERE id = ?`,
        ).run(stageId, title, content, startDate, dueDate, id)
        if (existing.stage_id !== stageId) {
          const next = db
            .prepare('SELECT COALESCE(MAX(position), -1) + 1 AS next FROM tasks WHERE stage_id = ?')
            .get(stageId) as unknown as { next: number }
          db.prepare('UPDATE tasks SET position = ? WHERE id = ?').run(next.next, id)
          renumberTasks(existing.stage_id)
          renumberTasks(stageId)
        }
        return toTask(getTaskRow(id))
      })
    },

    moveTask(rawId, rawToStageId, rawToIndex) {
      const id = cleanId(rawId)
      const toStageId = cleanId(rawToStageId)
      if (typeof rawToIndex !== 'number' || !Number.isInteger(rawToIndex)) throw new DbError('参数无效')
      return tx(() => {
        const existing = getTaskRow(id)
        getStageRow(toStageId)
        const siblings = db
          .prepare('SELECT id FROM tasks WHERE stage_id = ? AND id != ? ORDER BY position ASC, id ASC')
          .all(toStageId, id) as unknown as { id: number }[]
        const index = Math.max(0, Math.min(rawToIndex, siblings.length))
        const orderedIds = siblings.map((row) => row.id)
        orderedIds.splice(index, 0, id)
        const update = db.prepare(
          `UPDATE tasks SET stage_id = ?, position = ?, updated_at = datetime('now') WHERE id = ?`,
        )
        orderedIds.forEach((taskId, position) => update.run(toStageId, position, taskId))
        if (existing.stage_id !== toStageId) renumberTasks(existing.stage_id)
        return toTask(getTaskRow(id))
      })
    },

    removeTask(rawId) {
      const id = cleanId(rawId)
      const task = getTaskRow(id)
      tx(() => {
        db.prepare('DELETE FROM tasks WHERE id = ?').run(id)
        renumberTasks(task.stage_id)
      })
    },
  }
}
```

说明：`node:sqlite` 需要 `@types/node` 22.5+（已安装 22.20）；运行测试时 Node 22 可能打印一条 `ExperimentalWarning: SQLite is an experimental feature` 到 stderr，可忽略。

**Step 4: 运行测试确认通过**

Run: `npm test`
Expected: PASS，`Test Files 1 passed`、`Tests 12 passed`。

**Step 5: 类型检查并提交**

Run: `npx tsc --noEmit`
Expected: 无输出，退出码 0。

```bash
git add tests/db.test.ts electron/db.ts
git commit -m "feat: 实现 SQLite 数据层并添加单元测试"
```

---

### Task 4: IPC、Preload 与主进程

**Files:**
- Create: `electron/ipc.ts`
- Modify: `electron/preload.ts`
- Modify: `electron/main.ts`

**Step 1: 创建 `electron/ipc.ts`**

```ts
import { ipcMain } from 'electron'
import { IPC, type ApiResult, type TaskInput } from '../shared/types'
import { DbError, type KanbanDb } from './db'

function handle<T>(channel: string, fn: (...args: any[]) => T): void {
  ipcMain.handle(channel, async (_event, ...args: unknown[]): Promise<ApiResult<T>> => {
    try {
      return { ok: true, data: fn(...args) }
    } catch (error) {
      if (error instanceof DbError) return { ok: false, error: error.message }
      console.error(`[ipc] ${channel} 处理失败:`, error)
      return { ok: false, error: '操作失败，请重试' }
    }
  })
}

export function registerIpc(db: KanbanDb): void {
  handle(IPC.projectsList, () => db.listProjects())
  handle(IPC.projectsCreate, (name: string) => db.createProject(name))
  handle(IPC.projectsRename, (id: number, name: string) => db.renameProject(id, name))
  handle(IPC.projectsRemove, (id: number) => {
    db.removeProject(id)
  })
  handle(IPC.stagesList, (projectId: number) => db.listStages(projectId))
  handle(IPC.stagesCreate, (projectId: number, name: string) => db.createStage(projectId, name))
  handle(IPC.stagesRename, (id: number, name: string) => db.renameStage(id, name))
  handle(IPC.stagesReorder, (projectId: number, orderedIds: number[]) => db.reorderStages(projectId, orderedIds))
  handle(IPC.stagesRemove, (id: number) => {
    db.removeStage(id)
  })
  handle(IPC.tasksList, (projectId: number) => db.listTasks(projectId))
  handle(IPC.tasksCreate, (input: TaskInput) => db.createTask(input))
  handle(IPC.tasksUpdate, (id: number, input: TaskInput) => db.updateTask(id, input))
  handle(IPC.tasksMove, (id: number, toStageId: number, toIndex: number) => db.moveTask(id, toStageId, toIndex))
  handle(IPC.tasksRemove, (id: number) => {
    db.removeTask(id)
  })
}
```

**Step 2: 替换 `electron/preload.ts`**

```ts
import { contextBridge, ipcRenderer } from 'electron'
import { IPC, type ApiResult, type KanbanApi, type TaskInput } from '../shared/types'

function invoke<T>(channel: string, ...args: unknown[]): Promise<ApiResult<T>> {
  return ipcRenderer.invoke(channel, ...args)
}

const api: KanbanApi = {
  projects: {
    list: () => invoke(IPC.projectsList),
    create: (name: string) => invoke(IPC.projectsCreate, name),
    rename: (id: number, name: string) => invoke(IPC.projectsRename, id, name),
    remove: (id: number) => invoke(IPC.projectsRemove, id),
  },
  stages: {
    list: (projectId: number) => invoke(IPC.stagesList, projectId),
    create: (projectId: number, name: string) => invoke(IPC.stagesCreate, projectId, name),
    rename: (id: number, name: string) => invoke(IPC.stagesRename, id, name),
    reorder: (projectId: number, orderedIds: number[]) => invoke(IPC.stagesReorder, projectId, orderedIds),
    remove: (id: number) => invoke(IPC.stagesRemove, id),
  },
  tasks: {
    list: (projectId: number) => invoke(IPC.tasksList, projectId),
    create: (input: TaskInput) => invoke(IPC.tasksCreate, input),
    update: (id: number, input: TaskInput) => invoke(IPC.tasksUpdate, id, input),
    move: (id: number, toStageId: number, toIndex: number) => invoke(IPC.tasksMove, id, toStageId, toIndex),
    remove: (id: number) => invoke(IPC.tasksRemove, id),
  },
}

contextBridge.exposeInMainWorld('kanban', api)
```

**Step 3: 替换 `electron/main.ts`**

```ts
import { app, BrowserWindow, shell } from 'electron'
import path from 'node:path'
import { openDatabase, type KanbanDb } from './db'
import { registerIpc } from './ipc'

let db: KanbanDb | null = null
let mainWindow: BrowserWindow | null = null

const gotSingleInstanceLock = app.requestSingleInstanceLock()

if (!gotSingleInstanceLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore()
      mainWindow.focus()
    }
  })

  app.whenReady().then(() => {
    db = openDatabase(path.join(app.getPath('userData'), 'kanban.db'))
    registerIpc(db)
    createWindow()
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow()
    })
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })

  app.on('before-quit', () => {
    db?.close()
    db = null
  })
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 1024,
    minHeight: 680,
    title: '任务看板',
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    backgroundColor: '#f8fafc',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  })

  mainWindow.once('ready-to-show', () => mainWindow?.show())
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url)
    return { action: 'deny' }
  })

  const devUrl = process.env.ELECTRON_RENDERER_URL
  if (devUrl) {
    void mainWindow.loadURL(devUrl)
  } else {
    void mainWindow.loadFile(path.join(__dirname, '..', 'out', 'index.html'))
  }

  mainWindow.on('closed', () => {
    mainWindow = null
  })
}
```

**Step 4: 类型检查、构建并提交**

Run: `npx tsc --noEmit && npm run build`
Expected: 类型检查无输出；`next build` 与 esbuild 均成功，更新 `dist-electron/main.js` 与 `dist-electron/preload.js`。

```bash
git add electron/ipc.ts electron/preload.ts electron/main.ts
git commit -m "feat: 注册 IPC 接口并完善 Electron 主进程与 preload"
```

---

### Task 5: 渲染进程基础工具与通用组件

**Files:**
- Create: `tests/date.test.ts`
- Create: `lib/date.ts`
- Create: `lib/api.ts`
- Create: `components/Toast.tsx`
- Create: `components/icons.tsx`
- Create: `components/ConfirmDialog.tsx`
- Create: `components/TextPromptDialog.tsx`

**Step 1: 写失败的日期工具测试 `tests/date.test.ts`**

```ts
import { describe, expect, it } from 'vitest'
import { formatDate, isOverdue, todayString } from '../lib/date'

describe('日期工具', () => {
  it('todayString 返回本地日期 yyyy-MM-dd', () => {
    expect(todayString(new Date(2026, 11, 17))).toBe('2026-12-17')
  })

  it('isOverdue 仅当截止日期早于今天', () => {
    expect(isOverdue('2026-12-16', '2026-12-17')).toBe(true)
    expect(isOverdue('2026-12-17', '2026-12-17')).toBe(false)
    expect(isOverdue('2026-12-18', '2026-12-17')).toBe(false)
    expect(isOverdue(null, '2026-12-17')).toBe(false)
  })

  it('formatDate 当年省略年份', () => {
    const today = todayString()
    const year = today.slice(0, 4)
    expect(formatDate(`${year}-03-05`, today)).toBe('3月5日')
    expect(formatDate('2020-03-05', today)).toBe('2020年3月5日')
  })
})
```

**Step 2: 运行测试确认失败**

Run: `npx vitest run tests/date.test.ts`
Expected: FAIL，提示找不到模块 `../lib/date`。

**Step 3: 创建 `lib/date.ts` 与 `lib/api.ts`**

`lib/date.ts`：

```ts
export function todayString(now: Date = new Date()): string {
  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function isOverdue(dueDate: string | null, today: string = todayString()): boolean {
  return dueDate !== null && dueDate !== '' && dueDate < today
}

export function formatDate(date: string, today: string = todayString()): string {
  const [year, month, day] = date.split('-')
  if (!year || !month || !day) return date
  const label = `${Number(month)}月${Number(day)}日`
  return year === today.slice(0, 4) ? label : `${year}年${label}`
}
```

`lib/api.ts`：

```ts
import type { ApiResult, KanbanApi } from '../shared/types'

declare global {
  interface Window {
    kanban: KanbanApi
  }
}

export function api(): KanbanApi {
  return window.kanban
}

export async function call<T>(promise: Promise<ApiResult<T>>): Promise<T> {
  const res = await promise
  if (!res.ok) throw new Error(res.error)
  return res.data
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : '操作失败，请重试'
}
```

**Step 4: 创建通用组件**

`components/Toast.tsx`：

```tsx
'use client'

import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react'

type ToastKind = 'success' | 'error'

interface ToastItem {
  id: number
  kind: ToastKind
  message: string
}

interface ToastApi {
  success(message: string): void
  error(message: string): void
}

const ToastContext = createContext<ToastApi | null>(null)

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([])
  const nextId = useRef(1)

  const push = useCallback((kind: ToastKind, message: string) => {
    const id = nextId.current++
    setItems((prev) => [...prev, { id, kind, message }])
    setTimeout(() => setItems((prev) => prev.filter((item) => item.id !== id)), kind === 'error' ? 3500 : 2200)
  }, [])

  const value = useMemo<ToastApi>(
    () => ({
      success: (message) => push('success', message),
      error: (message) => push('error', message),
    }),
    [push],
  )

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed bottom-6 left-1/2 z-[100] flex -translate-x-1/2 flex-col items-center gap-2">
        {items.map((item) => (
          <div
            key={item.id}
            role="status"
            className={`rounded-lg px-4 py-2 text-sm text-white shadow-lg ${
              item.kind === 'error' ? 'bg-rose-600' : 'bg-slate-800'
            }`}
          >
            {item.message}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext)
  if (!ctx) throw new Error('useToast 必须在 ToastProvider 内使用')
  return ctx
}
```

`components/icons.tsx`：

```tsx
import type { SVGProps } from 'react'

type IconProps = SVGProps<SVGSVGElement>

const strokeProps = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  viewBox: '0 0 24 24',
}

export function PlusIcon(props: IconProps) {
  return (
    <svg {...strokeProps} {...props}>
      <path d="M12 5v14M5 12h14" />
    </svg>
  )
}

export function PencilIcon(props: IconProps) {
  return (
    <svg {...strokeProps} {...props}>
      <path d="M4 20h4l10-10-4-4L4 16v4zM13.5 6.5l4 4" />
    </svg>
  )
}

export function TrashIcon(props: IconProps) {
  return (
    <svg {...strokeProps} {...props}>
      <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6" />
    </svg>
  )
}

export function GripIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" {...props}>
      <circle cx="9" cy="6" r="1.5" />
      <circle cx="15" cy="6" r="1.5" />
      <circle cx="9" cy="12" r="1.5" />
      <circle cx="15" cy="12" r="1.5" />
      <circle cx="9" cy="18" r="1.5" />
      <circle cx="15" cy="18" r="1.5" />
    </svg>
  )
}

export function CloseIcon(props: IconProps) {
  return (
    <svg {...strokeProps} {...props}>
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  )
}

export function CalendarIcon(props: IconProps) {
  return (
    <svg {...strokeProps} {...props}>
      <rect x="4" y="5" width="16" height="15" rx="2" />
      <path d="M8 3v4M16 3v4M4 10h16" />
    </svg>
  )
}
```

`components/ConfirmDialog.tsx`：

```tsx
'use client'

import { useEffect } from 'react'

interface ConfirmDialogProps {
  open: boolean
  title: string
  message: string
  confirmLabel?: string
  onConfirm(): void
  onCancel(): void
}

export default function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = '删除',
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCancel()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onCancel])

  if (!open) return null

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onCancel()
      }}
    >
      <div className="w-full max-w-sm rounded-xl bg-white p-5 shadow-xl">
        <h2 className="text-base font-semibold text-slate-900">{title}</h2>
        <p className="mt-2 whitespace-pre-line text-sm text-slate-600">{message}</p>
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-100"
          >
            取消
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="rounded-lg bg-rose-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-rose-500"
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  )
}
```

`components/TextPromptDialog.tsx`（注意：重置输入值的 effect 不能依赖 `onCancel`，否则父组件每次渲染传入新函数会把输入框重置；Esc 监听单独一个 effect）：

```tsx
'use client'

import { useEffect, useRef, useState, type FormEvent } from 'react'

interface TextPromptDialogProps {
  open: boolean
  title: string
  label: string
  initialValue?: string
  placeholder?: string
  confirmLabel?: string
  onConfirm(value: string): void
  onCancel(): void
}

export default function TextPromptDialog({
  open,
  title,
  label,
  initialValue = '',
  placeholder,
  confirmLabel = '保存',
  onConfirm,
  onCancel,
}: TextPromptDialogProps) {
  const [value, setValue] = useState(initialValue)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!open) return
    setValue(initialValue)
    const timer = setTimeout(() => {
      inputRef.current?.focus()
      inputRef.current?.select()
    }, 0)
    return () => clearTimeout(timer)
  }, [open, initialValue])

  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCancel()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onCancel])

  if (!open) return null

  const trimmed = value.trim()

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (trimmed) onConfirm(trimmed)
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onCancel()
      }}
    >
      <form onSubmit={submit} className="w-full max-w-sm rounded-xl bg-white p-5 shadow-xl">
        <h2 className="text-base font-semibold text-slate-900">{title}</h2>
        <label className="mt-3 block text-sm text-slate-600">
          {label}
          <input
            ref={inputRef}
            value={value}
            onChange={(event) => setValue(event.target.value)}
            placeholder={placeholder}
            className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
          />
        </label>
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-100"
          >
            取消
          </button>
          <button
            type="submit"
            disabled={!trimmed}
            className="rounded-lg bg-indigo-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {confirmLabel}
          </button>
        </div>
      </form>
    </div>
  )
}
```

**Step 5: 运行测试与类型检查**

Run: `npx vitest run tests/date.test.ts && npx tsc --noEmit`
Expected: 日期测试 `Tests 3 passed`；类型检查无输出。

**Step 6: 提交**

```bash
git add tests/date.test.ts lib/date.ts lib/api.ts components/
git commit -m "feat: 添加日期工具、IPC 客户端封装与通用弹窗/Toast 组件"
```

---

### Task 6: Sidebar 组件

**Files:**
- Create: `components/Sidebar.tsx`

**Step 1: 创建 `components/Sidebar.tsx`**

纯展示组件：项目列表、选中态、悬停显示重命名/删除按钮，底部「新建项目」。弹窗由页面统一管理，通过回调请求打开。顶部留出 macOS 红绿灯位置（`pt-10`）并设置拖拽区域（`drag-region`）。

```tsx
'use client'

import type { Project } from '../shared/types'
import { PencilIcon, PlusIcon, TrashIcon } from './icons'

interface SidebarProps {
  projects: Project[]
  currentProjectId: number | null
  onSelect(projectId: number): void
  onCreateRequest(): void
  onRenameRequest(project: Project): void
  onDeleteRequest(project: Project): void
}

export default function Sidebar({
  projects,
  currentProjectId,
  onSelect,
  onCreateRequest,
  onRenameRequest,
  onDeleteRequest,
}: SidebarProps) {
  return (
    <aside className="flex h-full w-60 shrink-0 flex-col border-r border-slate-200 bg-white">
      <div className="drag-region flex items-center gap-2.5 px-4 pb-4 pt-10">
        <img src="./logo.png" alt="任务看板" className="h-8 w-8 rounded-lg" draggable={false} />
        <span className="text-base font-semibold text-slate-900">任务看板</span>
      </div>

      <div className="flex-1 overflow-y-auto px-2 pb-2">
        <p className="px-2 pb-1.5 pt-2 text-xs font-medium tracking-wide text-slate-400">项目</p>
        {projects.length === 0 ? (
          <p className="px-2 py-3 text-sm text-slate-400">还没有项目</p>
        ) : (
          <ul className="space-y-0.5">
            {projects.map((project) => {
              const active = project.id === currentProjectId
              return (
                <li key={project.id}>
                  <div
                    className={`group flex items-center gap-0.5 rounded-lg py-1.5 pl-2.5 pr-1 text-sm ${
                      active ? 'bg-indigo-50 font-medium text-indigo-700' : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onSelect(project.id)}
                      className="min-w-0 flex-1 truncate py-0.5 text-left"
                      title={project.name}
                    >
                      {project.name}
                    </button>
                    <button
                      type="button"
                      onClick={() => onRenameRequest(project)}
                      aria-label="重命名项目"
                      title="重命名项目"
                      className="rounded p-1 text-slate-400 opacity-0 transition-opacity hover:bg-slate-200 hover:text-slate-700 group-hover:opacity-100"
                    >
                      <PencilIcon className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteRequest(project)}
                      aria-label="删除项目"
                      title="删除项目"
                      className="rounded p-1 text-slate-400 opacity-0 transition-opacity hover:bg-rose-100 hover:text-rose-600 group-hover:opacity-100"
                    >
                      <TrashIcon className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </div>

      <div className="border-t border-slate-100 p-3">
        <button
          type="button"
          onClick={onCreateRequest}
          className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-slate-300 px-3 py-2 text-sm text-slate-600 transition-colors hover:border-indigo-400 hover:bg-indigo-50 hover:text-indigo-700"
        >
          <PlusIcon className="h-4 w-4" />
          新建项目
        </button>
      </div>
    </aside>
  )
}
```

说明：`./logo.png` 指向 `public/logo.png`，Task 10 生成；开发模式下资源根路径为 `/`，`./` 与 `/logo.png` 等价，生产模式配合 `assetPrefix: './'` 解析到 `out/logo.png`。

**Step 2: 类型检查并提交**

Run: `npx tsc --noEmit`
Expected: 无输出，退出码 0。

```bash
git add components/Sidebar.tsx
git commit -m "feat: 添加项目侧栏组件"
```

---

### Task 7: TaskDialog 组件

**Files:**
- Create: `components/TaskDialog.tsx`

**Step 1: 创建 `components/TaskDialog.tsx`**

新建/编辑复用同一弹窗：标题（必填）、阶段下拉（必填，默认当前列）、开始/截止时间（原生日期输入，可清空）、内容；编辑模式左下角提供「删除任务」并弹出二次确认。保存失败返回 `false` 时保留弹窗并显示错误。

```tsx
'use client'

import { useEffect, useState, type FormEvent } from 'react'
import type { Stage, Task, TaskInput } from '../shared/types'
import ConfirmDialog from './ConfirmDialog'
import { CloseIcon } from './icons'

interface TaskDialogProps {
  open: boolean
  task: Task | null
  defaultStageId: number | null
  stages: Stage[]
  onSave(input: TaskInput): Promise<boolean>
  onDelete(task: Task): void
  onClose(): void
}

const inputClass =
  'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100'

export default function TaskDialog({
  open,
  task,
  defaultStageId,
  stages,
  onSave,
  onDelete,
  onClose,
}: TaskDialogProps) {
  const [title, setTitle] = useState('')
  const [stageId, setStageId] = useState(0)
  const [startDate, setStartDate] = useState('')
  const [dueDate, setDueDate] = useState('')
  const [content, setContent] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)

  useEffect(() => {
    if (!open) return
    setTitle(task?.title ?? '')
    setStageId(task?.stageId ?? defaultStageId ?? stages[0]?.id ?? 0)
    setStartDate(task?.startDate ?? '')
    setDueDate(task?.dueDate ?? '')
    setContent(task?.content ?? '')
    setError(null)
    setSaving(false)
    setConfirmDelete(false)
    // 仅在打开或切换目标任务时重置表单，stages 变化不重置用户输入
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, task, defaultStageId])

  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !confirmDelete) onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, confirmDelete, onClose])

  if (!open) return null

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    const trimmed = title.trim()
    if (!trimmed) {
      setError('请填写任务标题')
      return
    }
    if (!stages.some((stage) => stage.id === stageId)) {
      setError('请选择任务阶段')
      return
    }
    setSaving(true)
    setError(null)
    const ok = await onSave({
      stageId,
      title: trimmed,
      content,
      startDate: startDate || null,
      dueDate: dueDate || null,
    })
    setSaving(false)
    if (!ok) setError('保存失败，请重试')
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !saving) onClose()
      }}
    >
      <form onSubmit={submit} className="w-full max-w-lg rounded-xl bg-white p-5 shadow-xl">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-slate-900">{task ? '编辑任务' : '新建任务'}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭"
            className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <CloseIcon className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 space-y-4">
          <label className="block">
            <span className="mb-1.5 block text-sm font-medium text-slate-600">
              标题 <span className="text-rose-500">*</span>
            </span>
            <input
              autoFocus
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="输入任务标题"
              className={inputClass}
            />
          </label>

          <label className="block">
            <span className="mb-1.5 block text-sm font-medium text-slate-600">
              阶段 <span className="text-rose-500">*</span>
            </span>
            <select
              value={stageId}
              onChange={(event) => setStageId(Number(event.target.value))}
              className={inputClass}
            >
              {stages.map((stage) => (
                <option key={stage.id} value={stage.id}>
                  {stage.name}
                </option>
              ))}
            </select>
          </label>

          <div className="grid grid-cols-2 gap-4">
            <label className="block">
              <span className="mb-1.5 block text-sm font-medium text-slate-600">开始时间</span>
              <input
                type="date"
                value={startDate}
                onChange={(event) => setStartDate(event.target.value)}
                className={inputClass}
              />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-sm font-medium text-slate-600">截止时间</span>
              <input
                type="date"
                value={dueDate}
                onChange={(event) => setDueDate(event.target.value)}
                className={inputClass}
              />
            </label>
          </div>

          <label className="block">
            <span className="mb-1.5 block text-sm font-medium text-slate-600">内容</span>
            <textarea
              rows={5}
              value={content}
              onChange={(event) => setContent(event.target.value)}
              placeholder="补充任务描述或备注（选填）"
              className={`${inputClass} resize-none`}
            />
          </label>
        </div>

        {error && <p className="mt-3 text-sm text-rose-600">{error}</p>}

        <div className="mt-5 flex items-center justify-between">
          <div>
            {task && (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="rounded-lg px-3 py-1.5 text-sm text-rose-600 hover:bg-rose-50"
              >
                删除任务
              </button>
            )}
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="rounded-lg px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-100"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-indigo-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
            >
              {saving ? '保存中…' : '保存'}
            </button>
          </div>
        </div>
      </form>

      <ConfirmDialog
        open={confirmDelete && task !== null}
        title="删除任务"
        message={task ? `确定删除任务「${task.title}」吗？` : ''}
        onConfirm={() => {
          if (task) onDelete(task)
          setConfirmDelete(false)
        }}
        onCancel={() => setConfirmDelete(false)}
      />
    </div>
  )
}
```

**Step 2: 类型检查并提交**

Run: `npx tsc --noEmit`
Expected: 无输出，退出码 0。

```bash
git add components/TaskDialog.tsx
git commit -m "feat: 添加任务新建/编辑弹窗组件"
```

---

### Task 8: 看板拖拽核心（乐观重排工具 + Board / StageColumn / TaskCard）

**Files:**
- Create: `tests/board.test.ts`
- Create: `lib/board.ts`
- Create: `components/Board.tsx`
- Create: `components/StageColumn.tsx`
- Create: `components/TaskCard.tsx`

**Step 1: 写失败的乐观移动工具测试 `tests/board.test.ts`**

```ts
import { describe, expect, it } from 'vitest'
import { optimisticMove } from '../lib/board'
import type { Task } from '../shared/types'

function task(id: number, stageId: number, position: number): Task {
  return {
    id,
    stageId,
    title: `任务${id}`,
    content: '',
    startDate: null,
    dueDate: null,
    position,
    createdAt: '',
    updatedAt: '',
  }
}

const byStage = (tasks: Task[], stageId: number) =>
  tasks
    .filter((t) => t.stageId === stageId)
    .sort((a, b) => a.position - b.position)
    .map((t) => [t.id, t.position])

describe('optimisticMove', () => {
  it('同列内向后移动', () => {
    const result = optimisticMove([task(1, 10, 0), task(2, 10, 1), task(3, 10, 2)], 1, 10, 2)
    expect(byStage(result, 10)).toEqual([
      [2, 0],
      [3, 1],
      [1, 2],
    ])
  })

  it('跨列移动并重排两列位置', () => {
    const result = optimisticMove([task(1, 10, 0), task(2, 10, 1), task(3, 20, 0)], 2, 20, 0)
    expect(byStage(result, 10)).toEqual([[1, 0]])
    expect(byStage(result, 20)).toEqual([
      [2, 0],
      [3, 1],
    ])
  })

  it('移动到空列时收敛越界索引', () => {
    const result = optimisticMove([task(1, 10, 0)], 1, 30, 5)
    expect(byStage(result, 30)).toEqual([[1, 0]])
  })
})
```

**Step 2: 运行测试确认失败**

Run: `npx vitest run tests/board.test.ts`
Expected: FAIL，提示找不到模块 `../lib/board`。

**Step 3: 实现 `lib/board.ts`**

`toIndex` 的语义与数据库 `moveTask` 一致：目标阶段移除被移动任务后的列表插入位置（越界自动收敛）。

```ts
import type { Task } from '../shared/types'

export function optimisticMove(tasks: Task[], taskId: number, toStageId: number, toIndex: number): Task[] {
  const moving = tasks.find((t) => t.id === taskId)
  if (!moving) return tasks

  const byStage = new Map<number, Task[]>()
  for (const task of tasks) {
    if (task.id === taskId) continue
    const list = byStage.get(task.stageId) ?? []
    list.push(task)
    byStage.set(task.stageId, list)
  }
  for (const list of byStage.values()) list.sort((a, b) => a.position - b.position)

  const target = byStage.get(toStageId) ?? []
  const index = Math.max(0, Math.min(toIndex, target.length))
  target.splice(index, 0, { ...moving, stageId: toStageId })
  byStage.set(toStageId, target)

  const result: Task[] = []
  for (const [stageId, list] of byStage) {
    list.forEach((task, position) => {
      result.push({ ...task, stageId, position })
    })
  }
  return result
}
```

**Step 4: 运行测试确认通过**

Run: `npx vitest run tests/board.test.ts`
Expected: PASS，`Tests 3 passed`。

**Step 5: 创建 `components/TaskCard.tsx`**

整张卡片既是拖拽手柄也是点击目标：`PointerSensor` 的 `distance: 6` 激活约束区分点击与拖拽；拖拽结束后 dnd-kit 会自动吞掉随后的 click 事件。

```tsx
'use client'

import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import type { Task } from '../shared/types'
import { formatDate, isOverdue, todayString } from '../lib/date'
import { CalendarIcon } from './icons'

interface TaskCardProps {
  task: Task
  onClick(): void
}

export default function TaskCard({ task, onClick }: TaskCardProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: `task-${task.id}`,
    data: { type: 'task', taskId: task.id, stageId: task.stageId },
  })

  const overdue = isOverdue(task.dueDate)
  const dueToday = task.dueDate === todayString()

  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      {...attributes}
      {...listeners}
      onClick={onClick}
      className={`cursor-pointer rounded-lg border border-slate-200 bg-white p-3 shadow-sm transition-shadow hover:shadow-md ${
        isDragging ? 'opacity-40' : ''
      }`}
    >
      <p className="break-words text-sm font-medium text-slate-800">{task.title}</p>
      {task.content && <p className="mt-1 line-clamp-2 text-xs text-slate-500">{task.content}</p>}
      {(task.startDate || task.dueDate) && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
          {task.startDate && <span className="text-slate-400">开始 {formatDate(task.startDate)}</span>}
          {task.dueDate && (
            <span
              className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 ${
                overdue
                  ? 'bg-rose-100 text-rose-700'
                  : dueToday
                    ? 'bg-amber-100 text-amber-700'
                    : 'bg-slate-100 text-slate-600'
              }`}
            >
              <CalendarIcon className="h-3 w-3" />
              {overdue ? '已逾期 · ' : ''}
              {formatDate(task.dueDate)}
            </span>
          )}
        </div>
      )}
    </div>
  )
}
```

**Step 6: 创建 `components/StageColumn.tsx`**

列头部提供拖拽手柄（只有手柄绑定阶段排序监听，避免与卡片拖拽冲突）、双击/铅笔图标原地改名（Enter 或失焦提交，Esc 取消，空值恢复原值）、任务数徽章、删除按钮（有任务时禁用并由外层 span 提供 tooltip）。列内任务用 `SortableContext` 垂直排序。

```tsx
'use client'

import { useEffect, useRef, useState } from 'react'
import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import type { Stage, Task } from '../shared/types'
import TaskCard from './TaskCard'
import { GripIcon, PencilIcon, PlusIcon, TrashIcon } from './icons'

interface StageColumnProps {
  stage: Stage
  tasks: Task[]
  onRename(id: number, name: string): void
  onDeleteRequest(stage: Stage): void
  onAddTask(stageId: number): void
  onEditTask(task: Task): void
}

export default function StageColumn({
  stage,
  tasks,
  onRename,
  onDeleteRequest,
  onAddTask,
  onEditTask,
}: StageColumnProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: `stage-${stage.id}`,
    data: { type: 'stage', stageId: stage.id },
  })

  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(stage.name)
  const inputRef = useRef<HTMLInputElement>(null)
  const skipBlurRef = useRef(false)

  useEffect(() => {
    if (!editing) return
    setDraft(stage.name)
    const timer = setTimeout(() => {
      inputRef.current?.focus()
      inputRef.current?.select()
    }, 0)
    return () => clearTimeout(timer)
  }, [editing, stage.name])

  const commit = () => {
    if (skipBlurRef.current) {
      skipBlurRef.current = false
      return
    }
    const name = draft.trim()
    setEditing(false)
    if (!name || name === stage.name) {
      setDraft(stage.name)
      return
    }
    onRename(stage.id, name)
  }

  const cancel = () => {
    skipBlurRef.current = true
    setDraft(stage.name)
    setEditing(false)
  }

  return (
    <section
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`flex h-full w-72 shrink-0 flex-col rounded-xl bg-slate-100 ${isDragging ? 'opacity-40' : ''}`}
    >
      <div className="flex items-center gap-1 px-2.5 pb-2 pt-2.5">
        <button
          type="button"
          {...attributes}
          {...listeners}
          aria-label="拖动调整阶段顺序"
          title="拖动调整阶段顺序"
          className="cursor-grab touch-none rounded p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-600 active:cursor-grabbing"
        >
          <GripIcon className="h-4 w-4" />
        </button>

        {editing ? (
          <input
            ref={inputRef}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onBlur={commit}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                event.currentTarget.blur()
              }
              if (event.key === 'Escape') {
                event.preventDefault()
                cancel()
              }
            }}
            className="min-w-0 flex-1 rounded-md border border-indigo-300 bg-white px-2 py-1 text-sm font-semibold text-slate-800 outline-none ring-2 ring-indigo-100"
          />
        ) : (
          <h2
            onDoubleClick={() => setEditing(true)}
            title="双击重命名"
            className="min-w-0 flex-1 cursor-text truncate text-sm font-semibold text-slate-700"
          >
            {stage.name}
          </h2>
        )}

        <span className="rounded-full bg-slate-200 px-1.5 py-0.5 text-[11px] font-medium text-slate-600">
          {tasks.length}
        </span>

        {!editing && (
          <button
            type="button"
            onClick={() => setEditing(true)}
            aria-label="重命名阶段"
            title="重命名阶段"
            className="rounded p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-600"
          >
            <PencilIcon className="h-3.5 w-3.5" />
          </button>
        )}

        <span title={tasks.length > 0 ? `该阶段下还有 ${tasks.length} 个任务，无法删除` : '删除阶段'}>
          <button
            type="button"
            disabled={tasks.length > 0}
            onClick={() => onDeleteRequest(stage)}
            aria-label="删除阶段"
            className="rounded p-1 text-slate-400 hover:bg-rose-100 hover:text-rose-600 disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-slate-400"
          >
            <TrashIcon className="h-3.5 w-3.5" />
          </button>
        </span>
      </div>

      <SortableContext items={tasks.map((task) => `task-${task.id}`)} strategy={verticalListSortingStrategy}>
        <div className="flex-1 space-y-2 overflow-y-auto px-2.5 pb-2">
          {tasks.map((task) => (
            <TaskCard key={task.id} task={task} onClick={() => onEditTask(task)} />
          ))}
          {tasks.length === 0 && (
            <p className="rounded-lg border border-dashed border-slate-300 px-3 py-5 text-center text-xs leading-5 text-slate-400">
              暂无任务
              <br />
              拖拽任务到这里，或点击下方添加
            </p>
          )}
        </div>
      </SortableContext>

      <button
        type="button"
        onClick={() => onAddTask(stage.id)}
        className="mx-2.5 mb-2.5 flex items-center justify-center gap-1 rounded-lg px-2 py-2 text-sm text-slate-500 hover:bg-white hover:text-indigo-600"
      >
        <PlusIcon className="h-4 w-4" />
        添加任务
      </button>
    </section>
  )
}
```

**Step 7: 创建 `components/Board.tsx`**

核心逻辑：
- 自定义碰撞检测：拖阶段时只认 `stage-*`；拖任务时优先认 `task-*`，指针落在列空白区域时回退到列（`stage-*`），实现「拖到空列也能放下」。
- 拖拽结束计算 `toIndex`（目标列移除自身后的插入下标）：拖到卡片 `Y` 上时取 `Y` 在目标列排序后的下标（同列即与 `arrayMove` 语义一致）；拖到列空白处追加到末尾。
- 面板内持有阶段提示框、阶段删除确认、任务弹窗的状态；`key={project.id}` 由页面传入以在切换项目时重置本地状态。

```tsx
'use client'

import { useState } from 'react'
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  pointerWithin,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core'
import { SortableContext, horizontalListSortingStrategy } from '@dnd-kit/sortable'
import type { Project, Stage, Task, TaskInput } from '../shared/types'
import ConfirmDialog from './ConfirmDialog'
import StageColumn from './StageColumn'
import TaskDialog from './TaskDialog'
import TextPromptDialog from './TextPromptDialog'
import { PlusIcon } from './icons'

interface BoardProps {
  project: Project
  stages: Stage[]
  tasks: Task[]
  onCreateStage(name: string): void
  onRenameStage(id: number, name: string): void
  onDeleteStage(id: number): void
  onReorderStages(orderedIds: number[]): void
  onSaveTask(input: TaskInput, taskId: number | null): Promise<boolean>
  onDeleteTask(task: Task): void
  onMoveTask(taskId: number, toStageId: number, toIndex: number): void
}

type StagePrompt = { mode: 'create' } | { mode: 'rename'; stage: Stage }
type TaskDialogState = { mode: 'create'; stageId: number } | { mode: 'edit'; task: Task }
type DragData =
  | { type: 'stage'; stageId: number }
  | { type: 'task'; taskId: number; stageId: number }
type ActiveDrag = { type: 'stage'; stageId: number } | { type: 'task'; taskId: number }

const sortByPosition = (a: Task, b: Task) => a.position - b.position

export default function Board({
  project,
  stages,
  tasks,
  onCreateStage,
  onRenameStage,
  onDeleteStage,
  onReorderStages,
  onSaveTask,
  onDeleteTask,
  onMoveTask,
}: BoardProps) {
  const [stagePrompt, setStagePrompt] = useState<StagePrompt | null>(null)
  const [stageToDelete, setStageToDelete] = useState<Stage | null>(null)
  const [taskDialog, setTaskDialog] = useState<TaskDialogState | null>(null)
  const [activeDrag, setActiveDrag] = useState<ActiveDrag | null>(null)

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }))

  const collisionDetection: CollisionDetection = (args) => {
    const collisions = pointerWithin(args)
    if (collisions.length === 0) return []
    const activeType = (args.active.data.current as DragData | undefined)?.type
    if (activeType === 'stage') {
      return collisions.filter((collision) => String(collision.id).startsWith('stage-'))
    }
    const taskCollisions = collisions.filter((collision) => String(collision.id).startsWith('task-'))
    return taskCollisions.length > 0 ? taskCollisions : collisions
  }

  const handleDragStart = (event: DragStartEvent) => {
    const data = event.active.data.current as DragData | undefined
    if (!data) return
    setActiveDrag(
      data.type === 'stage'
        ? { type: 'stage', stageId: data.stageId }
        : { type: 'task', taskId: data.taskId },
    )
  }

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event
    setActiveDrag(null)
    if (!over) return
    const activeData = active.data.current as DragData | undefined
    const overData = over.data.current as DragData | undefined
    if (!activeData || !overData) return

    if (activeData.type === 'stage') {
      if (overData.type !== 'stage' || activeData.stageId === overData.stageId) return
      const oldIndex = stages.findIndex((stage) => stage.id === activeData.stageId)
      const newIndex = stages.findIndex((stage) => stage.id === overData.stageId)
      if (oldIndex < 0 || newIndex < 0) return
      const next = [...stages]
      const [moved] = next.splice(oldIndex, 1)
      next.splice(newIndex, 0, moved)
      onReorderStages(next.map((stage) => stage.id))
      return
    }

    const draggedTask = tasks.find((task) => task.id === activeData.taskId)
    if (!draggedTask) return

    if (overData.type === 'task') {
      const toStageId = overData.stageId
      const fullList = tasks.filter((task) => task.stageId === toStageId).sort(sortByPosition)
      const newIndex = fullList.findIndex((task) => task.id === overData.taskId)
      if (newIndex < 0) return
      if (draggedTask.stageId === toStageId) {
        const oldIndex = fullList.findIndex((task) => task.id === draggedTask.id)
        if (oldIndex < 0 || oldIndex === newIndex) return
      }
      // toIndex 语义：目标阶段移除被拖动任务后的插入下标，与数组 arrayMove 语义一致
      onMoveTask(draggedTask.id, toStageId, newIndex)
      return
    }

    const toStageId = overData.stageId
    const targetList = tasks.filter((task) => task.stageId === toStageId).sort(sortByPosition)
    if (draggedTask.stageId === toStageId && targetList.at(-1)?.id === draggedTask.id) return
    const siblings = targetList.filter((task) => task.id !== draggedTask.id)
    onMoveTask(draggedTask.id, toStageId, siblings.length)
  }

  const activeStage =
    activeDrag?.type === 'stage' ? stages.find((stage) => stage.id === activeDrag.stageId) : undefined
  const activeTask =
    activeDrag?.type === 'task' ? tasks.find((task) => task.id === activeDrag.taskId) : undefined
  const editingTask = taskDialog?.mode === 'edit' ? taskDialog.task : null
  const defaultStageId = taskDialog?.mode === 'create' ? taskDialog.stageId : null

  return (
    <div className="flex h-full min-w-0 flex-1 flex-col">
      <header className="drag-region flex h-14 shrink-0 items-center justify-between border-b border-slate-200 bg-white px-6">
        <h1 className="truncate text-base font-semibold text-slate-900">{project.name}</h1>
        <button
          type="button"
          onClick={() => setStagePrompt({ mode: 'create' })}
          className="no-drag flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-sm font-medium text-white shadow-sm hover:bg-indigo-500"
        >
          <PlusIcon className="h-4 w-4" />
          添加阶段
        </button>
      </header>

      {stages.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
          <p className="text-sm leading-6 text-slate-500">
            这个项目还没有阶段
            <br />
            先创建一个阶段，再往里面添加任务吧
          </p>
          <button
            type="button"
            onClick={() => setStagePrompt({ mode: 'create' })}
            className="flex items-center gap-1.5 rounded-lg border border-dashed border-slate-300 bg-white px-4 py-2 text-sm text-slate-600 hover:border-indigo-400 hover:text-indigo-600"
          >
            <PlusIcon className="h-4 w-4" />
            添加第一个阶段
          </button>
        </div>
      ) : (
        <DndContext
          sensors={sensors}
          collisionDetection={collisionDetection}
          onDragStart={handleDragStart}
          onDragEnd={handleDragEnd}
          onDragCancel={() => setActiveDrag(null)}
        >
          <div className="flex-1 overflow-x-auto overflow-y-hidden">
            <div className="flex h-full w-max min-w-full items-stretch gap-4 p-5">
              <SortableContext
                items={stages.map((stage) => `stage-${stage.id}`)}
                strategy={horizontalListSortingStrategy}
              >
                {stages.map((stage) => (
                  <StageColumn
                    key={stage.id}
                    stage={stage}
                    tasks={tasks.filter((task) => task.stageId === stage.id).sort(sortByPosition)}
                    onRename={onRenameStage}
                    onDeleteRequest={setStageToDelete}
                    onAddTask={(stageId) => setTaskDialog({ mode: 'create', stageId })}
                    onEditTask={(task) => setTaskDialog({ mode: 'edit', task })}
                  />
                ))}
              </SortableContext>
              <button
                type="button"
                onClick={() => setStagePrompt({ mode: 'create' })}
                className="flex h-12 w-56 shrink-0 items-center justify-center gap-1.5 self-start rounded-xl border border-dashed border-slate-300 text-sm text-slate-500 hover:border-indigo-400 hover:bg-white hover:text-indigo-600"
              >
                <PlusIcon className="h-4 w-4" />
                添加阶段
              </button>
            </div>
          </div>
          <DragOverlay dropAnimation={null}>
            {activeStage && (
              <div className="w-72 rounded-xl border border-indigo-200 bg-white px-4 py-3 text-sm font-semibold text-slate-700 shadow-lg">
                {activeStage.name}
              </div>
            )}
            {activeTask && (
              <div className="w-64 rotate-2 rounded-lg border border-indigo-200 bg-white p-3 text-sm font-medium text-slate-800 shadow-lg">
                {activeTask.title}
              </div>
            )}
          </DragOverlay>
        </DndContext>
      )}

      <TextPromptDialog
        open={stagePrompt !== null}
        title={stagePrompt?.mode === 'rename' ? '重命名阶段' : '添加阶段'}
        label="阶段名称"
        initialValue={stagePrompt?.mode === 'rename' ? stagePrompt.stage.name : ''}
        placeholder="例如：规划中、执行中、审查中"
        confirmLabel={stagePrompt?.mode === 'rename' ? '保存' : '添加'}
        onConfirm={(name) => {
          const prompt = stagePrompt
          setStagePrompt(null)
          if (!prompt) return
          if (prompt.mode === 'create') onCreateStage(name)
          else onRenameStage(prompt.stage.id, name)
        }}
        onCancel={() => setStagePrompt(null)}
      />

      <ConfirmDialog
        open={stageToDelete !== null}
        title="删除阶段"
        message={`确定删除阶段「${stageToDelete?.name ?? ''}」吗？`}
        onConfirm={() => {
          const stage = stageToDelete
          setStageToDelete(null)
          if (stage) onDeleteStage(stage.id)
        }}
        onCancel={() => setStageToDelete(null)}
      />

      <TaskDialog
        open={taskDialog !== null}
        task={editingTask}
        defaultStageId={defaultStageId}
        stages={stages}
        onSave={async (input) => {
          const ok = await onSaveTask(input, editingTask?.id ?? null)
          if (ok) setTaskDialog(null)
          return ok
        }}
        onDelete={(task) => {
          onDeleteTask(task)
          setTaskDialog(null)
        }}
        onClose={() => setTaskDialog(null)}
      />
    </div>
  )
}
```

**Step 8: 运行测试、类型检查并提交**

Run: `npx vitest run tests/board.test.ts && npx tsc --noEmit`
Expected: 看板工具测试 `Tests 3 passed`；类型检查无输出。

```bash
git add tests/board.test.ts lib/board.ts components/TaskCard.tsx components/StageColumn.tsx components/Board.tsx
git commit -m "feat: 实现看板阶段列与任务拖拽（含乐观重排）"
```

---

### Task 9: 页面装配 `app/page.tsx`

**Files:**
- Modify: `app/page.tsx`（替换占位内容）

**Step 1: 写入完整页面**

页面职责：加载项目列表与当前看板数据；包装所有 IPC 调用（成功 toast + 刷新，失败 toast + 回滚乐观更新）；管理项目弹窗与删除确认；无项目时显示引导页。阶段/任务弹窗由 `Board` 内部管理。

```tsx
'use client'

import { useCallback, useEffect, useState } from 'react'
import type { Project, Stage, Task, TaskInput } from '../shared/types'
import { api, call, errorMessage } from '../lib/api'
import { optimisticMove } from '../lib/board'
import Board from '../components/Board'
import ConfirmDialog from '../components/ConfirmDialog'
import Sidebar from '../components/Sidebar'
import TextPromptDialog from '../components/TextPromptDialog'
import { ToastProvider, useToast } from '../components/Toast'
import { PlusIcon } from '../components/icons'

export default function Home() {
  return (
    <ToastProvider>
      <KanbanApp />
    </ToastProvider>
  )
}

function EmptyState({ onCreateRequest }: { onCreateRequest(): void }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-4 px-6 text-center">
      <img src="./logo.png" alt="任务看板" className="h-20 w-20 rounded-2xl shadow-lg" draggable={false} />
      <div>
        <h1 className="text-xl font-semibold text-slate-900">欢迎使用任务看板</h1>
        <p className="mt-1.5 text-sm text-slate-500">还没有项目，创建一个项目开始规划你的任务吧</p>
      </div>
      <button
        type="button"
        onClick={onCreateRequest}
        className="flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-indigo-500"
      >
        <PlusIcon className="h-4 w-4" />
        新建项目
      </button>
    </div>
  )
}

function KanbanApp() {
  const toast = useToast()
  const [ready, setReady] = useState(false)
  const [projects, setProjects] = useState<Project[]>([])
  const [currentProjectId, setCurrentProjectId] = useState<number | null>(null)
  const [stages, setStages] = useState<Stage[]>([])
  const [tasks, setTasks] = useState<Task[]>([])
  const [projectPrompt, setProjectPrompt] = useState<{ mode: 'create' } | { mode: 'rename'; project: Project } | null>(
    null,
  )
  const [projectToDelete, setProjectToDelete] = useState<Project | null>(null)

  const reloadProjects = useCallback(
    async (preferId?: number | null) => {
      try {
        const list = await call(api().projects.list())
        setProjects(list)
        setCurrentProjectId((prev) => {
          const wanted = preferId !== undefined ? preferId : prev
          if (wanted != null && list.some((project) => project.id === wanted)) return wanted
          return list[0]?.id ?? null
        })
      } catch (error) {
        toast.error(errorMessage(error))
      }
    },
    [toast],
  )

  useEffect(() => {
    void reloadProjects().finally(() => setReady(true))
  }, [reloadProjects])

  const reloadBoard = useCallback(
    async (projectId: number) => {
      try {
        const [stageList, taskList] = await Promise.all([
          call(api().stages.list(projectId)),
          call(api().tasks.list(projectId)),
        ])
        setStages(stageList)
        setTasks(taskList)
      } catch (error) {
        toast.error(errorMessage(error))
      }
    },
    [toast],
  )

  useEffect(() => {
    if (currentProjectId == null) {
      setStages([])
      setTasks([])
      return
    }
    void reloadBoard(currentProjectId)
  }, [currentProjectId, reloadBoard])

  const handleCreateProject = async (name: string) => {
    try {
      const created = await call(api().projects.create(name))
      await reloadProjects(created.id)
      toast.success('项目已创建')
    } catch (error) {
      toast.error(errorMessage(error))
    }
  }

  const handleRenameProject = async (id: number, name: string) => {
    try {
      await call(api().projects.rename(id, name))
      await reloadProjects()
      toast.success('项目已重命名')
    } catch (error) {
      toast.error(errorMessage(error))
    }
  }

  const handleDeleteProject = async (id: number) => {
    try {
      await call(api().projects.remove(id))
      await reloadProjects(id === currentProjectId ? null : undefined)
      toast.success('项目已删除')
    } catch (error) {
      toast.error(errorMessage(error))
    }
  }

  const handleCreateStage = async (name: string) => {
    if (currentProjectId == null) return
    try {
      await call(api().stages.create(currentProjectId, name))
      await reloadBoard(currentProjectId)
      toast.success('阶段已添加')
    } catch (error) {
      toast.error(errorMessage(error))
    }
  }

  const handleRenameStage = async (id: number, name: string) => {
    if (currentProjectId == null) return
    try {
      await call(api().stages.rename(id, name))
      await reloadBoard(currentProjectId)
    } catch (error) {
      toast.error(errorMessage(error))
    }
  }

  const handleDeleteStage = async (id: number) => {
    if (currentProjectId == null) return
    try {
      await call(api().stages.remove(id))
      await reloadBoard(currentProjectId)
      toast.success('阶段已删除')
    } catch (error) {
      toast.error(errorMessage(error))
    }
  }

  const handleReorderStages = async (orderedIds: number[]) => {
    if (currentProjectId == null) return
    const projectId = currentProjectId
    const previous = stages
    const byId = new Map(stages.map((stage) => [stage.id, stage]))
    const next = orderedIds
      .map((id, index) => {
        const stage = byId.get(id)
        return stage ? { ...stage, position: index } : null
      })
      .filter((stage): stage is Stage => stage !== null)
    setStages(next)
    try {
      await call(api().stages.reorder(projectId, orderedIds))
    } catch (error) {
      setStages(previous)
      toast.error(errorMessage(error))
      void reloadBoard(projectId)
    }
  }

  const handleSaveTask = async (input: TaskInput, taskId: number | null): Promise<boolean> => {
    if (currentProjectId == null) return false
    try {
      if (taskId == null) {
        await call(api().tasks.create(input))
        toast.success('任务已创建')
      } else {
        await call(api().tasks.update(taskId, input))
        toast.success('任务已保存')
      }
      await reloadBoard(currentProjectId)
      return true
    } catch (error) {
      toast.error(errorMessage(error))
      return false
    }
  }

  const handleDeleteTask = async (task: Task) => {
    if (currentProjectId == null) return
    try {
      await call(api().tasks.remove(task.id))
      await reloadBoard(currentProjectId)
      toast.success('任务已删除')
    } catch (error) {
      toast.error(errorMessage(error))
    }
  }

  const handleMoveTask = async (taskId: number, toStageId: number, toIndex: number) => {
    if (currentProjectId == null) return
    const projectId = currentProjectId
    const previous = tasks
    setTasks(optimisticMove(tasks, taskId, toStageId, toIndex))
    try {
      await call(api().tasks.move(taskId, toStageId, toIndex))
    } catch (error) {
      setTasks(previous)
      toast.error(errorMessage(error))
      void reloadBoard(projectId)
    }
  }

  const currentProject = projects.find((project) => project.id === currentProjectId) ?? null

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-slate-50 text-slate-800">
      {ready && (
        <>
          <Sidebar
            projects={projects}
            currentProjectId={currentProjectId}
            onSelect={setCurrentProjectId}
            onCreateRequest={() => setProjectPrompt({ mode: 'create' })}
            onRenameRequest={(project) => setProjectPrompt({ mode: 'rename', project })}
            onDeleteRequest={setProjectToDelete}
          />
          <main className="flex min-w-0 flex-1">
            {currentProject ? (
              <Board
                key={currentProject.id}
                project={currentProject}
                stages={stages}
                tasks={tasks}
                onCreateStage={(name) => void handleCreateStage(name)}
                onRenameStage={(id, name) => void handleRenameStage(id, name)}
                onDeleteStage={(id) => void handleDeleteStage(id)}
                onReorderStages={(orderedIds) => void handleReorderStages(orderedIds)}
                onSaveTask={handleSaveTask}
                onDeleteTask={(task) => void handleDeleteTask(task)}
                onMoveTask={(taskId, toStageId, toIndex) => void handleMoveTask(taskId, toStageId, toIndex)}
              />
            ) : (
              <EmptyState onCreateRequest={() => setProjectPrompt({ mode: 'create' })} />
            )}
          </main>

          <TextPromptDialog
            open={projectPrompt !== null}
            title={projectPrompt?.mode === 'rename' ? '重命名项目' : '新建项目'}
            label="项目名称"
            initialValue={projectPrompt?.mode === 'rename' ? projectPrompt.project.name : ''}
            placeholder="例如：个人成长、工作项目"
            confirmLabel={projectPrompt?.mode === 'rename' ? '保存' : '创建'}
            onConfirm={(name) => {
              const prompt = projectPrompt
              setProjectPrompt(null)
              if (!prompt) return
              if (prompt.mode === 'create') void handleCreateProject(name)
              else void handleRenameProject(prompt.project.id, name)
            }}
            onCancel={() => setProjectPrompt(null)}
          />
          <ConfirmDialog
            open={projectToDelete !== null}
            title="删除项目"
            message={`确定删除项目「${projectToDelete?.name ?? ''}」吗？\n该项目下的所有阶段和任务都会一并删除，且无法恢复。`}
            onConfirm={() => {
              const project = projectToDelete
              setProjectToDelete(null)
              if (project) void handleDeleteProject(project.id)
            }}
            onCancel={() => setProjectToDelete(null)}
          />
        </>
      )}
    </div>
  )
}
```

**Step 2: 类型检查与构建**

Run: `npx tsc --noEmit && npm run build`
Expected: 类型检查无输出；`next build`（静态导出到 `out/`）与 esbuild 打包成功。
若 `next build` 报未使用变量/导入等类型告警，按报错修正后重跑。

**Step 3: 启动开发模式手动验证**

Run: `npm run dev`
Expected: Electron 窗口打开，标题「任务看板」。按清单逐项验证（若当前执行环境没有图形界面，记录为「待人工验证」并留到 Task 12）：
1. 首次打开显示欢迎引导页，点击「新建项目」创建「个人项目」，再在侧栏新建第二个项目「工作项目」并能切换。
2. 侧栏悬停项目项出现重命名/删除图标；重命名生效；删除项目有确认框。
3. 在「个人项目」添加「规划中」「执行中」「审查中」三个阶段列；拖拽列头手柄可调整列顺序；双击列名可改名，Esc 不改名，输入空值失焦恢复原名。
4. 在「执行中」列点击「添加任务」，弹窗阶段默认选中「执行中」；只填标题即可保存；卡片出现在该列。
5. 在当前任务的编辑弹窗中：把阶段改为「审查中」并设置开始/截止时间（截止时间设为昨天），保存后卡片移动到「审查中」并显示红色「已逾期」。
6. 将任务卡片拖拽到另一列（包括拖到空列空白处），刷新/重启后位置保持不变；同列拖动调整顺序。
7. 有任务的阶段删除按钮置灰，悬停提示「该阶段下还有 N 个任务，无法删除」；把任务移走后删除按钮可用，确认后阶段删除。
8. 删除任务有确认框；关闭应用（Cmd+Q）后重新 `npm run dev`，数据仍在。

验证完成后在终端 Ctrl+C 结束开发进程。

**Step 4: 提交**

```bash
git add app/page.tsx
git commit -m "feat: 装配看板主页面与项目管理交互"
```

---

### Task 10: Logo 设计与图标生成

**Files:**
- Create: `public/logo.svg`
- Create: `scripts/generate-icons.mjs`
- Generated: `build/icon.icns`、`build/icon.png`、`public/logo.png`

**Step 1: 创建 `public/logo.svg`**

设计：靛蓝到蓝紫渐变的圆角方形底（按 macOS 11+ HIG 占 1024 画布内 824×824、rx=185、居中留白），内部三列半透明看板列、错落的白色任务卡片，中间列一张琥珀色高亮卡片突出「流转中的任务」。

```svg
<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#6366F1"/>
      <stop offset="1" stop-color="#4338CA"/>
    </linearGradient>
    <linearGradient id="accent" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#FDE68A"/>
      <stop offset="1" stop-color="#F59E0B"/>
    </linearGradient>
    <filter id="cardShadow" x="-30%" y="-30%" width="160%" height="160%">
      <feDropShadow dx="0" dy="12" stdDeviation="14" flood-color="#1E1B4B" flood-opacity="0.28"/>
    </filter>
  </defs>

  <rect x="100" y="100" width="824" height="824" rx="185" fill="url(#bg)"/>

  <!-- 三列看板底板 -->
  <rect x="232" y="268" width="156" height="488" rx="44" fill="#FFFFFF" fill-opacity="0.16"/>
  <rect x="434" y="268" width="156" height="488" rx="44" fill="#FFFFFF" fill-opacity="0.16"/>
  <rect x="636" y="268" width="156" height="488" rx="44" fill="#FFFFFF" fill-opacity="0.16"/>

  <!-- 列标题条 -->
  <rect x="232" y="222" width="156" height="18" rx="9" fill="#FFFFFF" fill-opacity="0.75"/>
  <rect x="434" y="222" width="156" height="18" rx="9" fill="#FFFFFF" fill-opacity="0.75"/>
  <rect x="636" y="222" width="156" height="18" rx="9" fill="#FFFFFF" fill-opacity="0.75"/>

  <!-- 第一列卡片 -->
  <rect x="254" y="304" width="112" height="92" rx="24" fill="#FFFFFF" filter="url(#cardShadow)"/>
  <rect x="254" y="424" width="112" height="92" rx="24" fill="#FFFFFF" fill-opacity="0.92"/>
  <rect x="254" y="544" width="112" height="92" rx="24" fill="#FFFFFF" fill-opacity="0.66"/>
  <rect x="274" y="332" width="66" height="12" rx="6" fill="#A5B4FC"/>
  <rect x="274" y="354" width="44" height="12" rx="6" fill="#E0E7FF"/>

  <!-- 第二列卡片（高亮） -->
  <rect x="456" y="304" width="112" height="116" rx="24" fill="url(#accent)" filter="url(#cardShadow)"/>
  <rect x="456" y="448" width="112" height="92" rx="24" fill="#FFFFFF" fill-opacity="0.92"/>
  <rect x="476" y="334" width="66" height="12" rx="6" fill="#B45309" fill-opacity="0.8"/>
  <rect x="476" y="356" width="44" height="12" rx="6" fill="#B45309" fill-opacity="0.4"/>

  <!-- 第三列卡片 -->
  <rect x="658" y="304" width="112" height="92" rx="24" fill="#FFFFFF" fill-opacity="0.92"/>
  <rect x="658" y="424" width="112" height="92" rx="24" fill="#FFFFFF" fill-opacity="0.66"/>
  <rect x="678" y="332" width="66" height="12" rx="6" fill="#A5B4FC"/>
  <rect x="678" y="354" width="44" height="12" rx="6" fill="#E0E7FF"/>
</svg>
```

**Step 2: 创建 `scripts/generate-icons.mjs`**

使用 `sharp` 从 SVG 直接按目标尺寸渲染（`density: 144` 先放大再缩小，小尺寸更清晰），再用 macOS 自带的 `iconutil` 合成 `.icns`，生成标准 iconset（16/32/128/256/512 及 @2x = 1024），与正常 macOS 应用图标规格一致。

```js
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
```

**Step 3: 生成并验证图标**

Run: `npm run icons`
Expected: 输出三个已生成文件路径；无报错。

Run: `sips -g pixelWidth -g pixelHeight build/icon.png public/logo.png && file build/icon.icns && ls -la build public`
Expected: 两张 PNG 均为 `1024 x 1024`；`build/icon.icns` 为 Apple Icon Image 格式；`ls build` 有 `icon.icns`、`icon.png`（无残留 `icon.iconset`）。

**Step 4: 提交**

```bash
git add public/logo.svg public/logo.png build/icon.icns build/icon.png scripts/generate-icons.mjs
git commit -m "feat: 添加应用 Logo 与 macOS 图标生成脚本"
```

---

### Task 11: README.md 与 AGENTS.md

**Files:**
- Create: `README.md`
- Create: `AGENTS.md`

**Step 1: 创建 `README.md`**

```markdown
# 任务看板

个人使用的 macOS 任务看板桌面应用。每个项目拥有独立看板，任务在可排序的阶段列之间拖拽流转，数据保存在本地 SQLite。

## 功能

- **项目管理**：新增、重命名、删除项目；侧栏切换不同项目。
- **看板阶段**：每个项目可添加多个阶段列；拖拽列头手柄横向排序；双击或点击铅笔图标改名；没有任务的阶段才能删除（有任务时按钮置灰并提示原因，数据库层同样拒绝）。
- **任务管理**：标题（必填）、阶段（必填）、开始时间、截止时间、内容；卡片显示标题、内容摘要、开始/截止日期，逾期以红色「已逾期」标识。
- **修改阶段**：任务卡片可拖拽到其他列或同列调整顺序；也可在编辑弹窗中修改阶段。

## 技术栈

- Electron 45 + Next.js 16（App Router，静态导出）+ React 19 + TypeScript 5.9
- SQLite：Node/Electron 内置 `node:sqlite`（`DatabaseSync`），数据文件位于 `~/Library/Application Support/任务看板/kanban.db`
- `@dnd-kit` 拖拽排序、Tailwind CSS 4、esbuild、vitest、electron-builder、sharp（生成图标）

## 环境要求

- macOS 12+（图标生成依赖系统自带 `iconutil`）
- Node.js >= 20.9（建议 22 LTS）、npm

## 快速开始

项目 `.npmrc` 已配置中国镜像（npmmirror），安装依赖与下载 Electron 均走镜像：

```bash
npm install
npm run dev
```

应用使用说明：先新建项目，再添加阶段（如「规划中」「执行中」「审查中」），然后在阶段列底部添加任务，拖拽卡片即可改变阶段或顺序。

## 常用命令

| 命令 | 说明 |
| --- | --- |
| `npm run dev` | 开发模式：启动 Next.js 开发服务器并打开 Electron 窗口 |
| `npm test` | 运行 vitest 单元测试（数据库层、日期工具、看板重排） |
| `npm run build` | 构建静态前端（`out/`）与主进程（`dist-electron/`） |
| `npm run start` | 以生产产物启动 Electron（需先 `npm run build`） |
| `npm run icons` | 由 `public/logo.svg` 生成 `build/icon.icns`、`build/icon.png`、`public/logo.png` |
| `npm run dist:mac` | 打包 macOS arm64 与 x64 的 dmg/zip，输出到 `release/` |

## 中国镜像

`.npmrc`：

```ini
registry=https://registry.npmmirror.com
electron_mirror=https://npmmirror.com/mirrors/electron/
electron_builder_binaries_mirror=https://npmmirror.com/mirrors/electron-builder-binaries/
```

- `electron-builder.yml` 中 `electronDownload.mirror` 与 `dist:mac` 脚本中的环境变量同样指向 npmmirror。
- 如需切回官方源：注释掉 `.npmrc` 中三行，并删除 `electron-builder.yml` 的 `electronDownload` 配置及 `dist:mac` 脚本里的 `ELECTRON_MIRROR`、`ELECTRON_BUILDER_BINARIES_MIRROR`。

## 打包与安装

```bash
npm run dist:mac
```

产物位于 `release/`：

- `TaskKanban-1.0.0-arm64.dmg` / `TaskKanban-1.0.0-arm64-mac.zip`（Apple Silicon）
- `TaskKanban-1.0.0-x64.dmg` / `TaskKanban-1.0.0-x64-mac.zip`（Intel）

安装：打开对应架构的 dmg，将「任务看板」拖入「应用程序」。应用未签名，首次打开如提示无法验证开发者，请在「应用程序」中右键点击「任务看板」选择「打开」，或执行：

```bash
xattr -dr com.apple.quarantine "/Applications/任务看板.app"
```

## 数据存储

- 位置：`~/Library/Application Support/任务看板/kanban.db`（开发模式与应用同名，位于 Electron 的 `userData` 目录）。
- 备份：退出应用后复制该文件即可；删除该文件会清空所有数据。
- 表结构：`projects`、`stages`、`tasks`；阶段对项目级联删除，任务对阶段为 `RESTRICT`（有任务的阶段无法删除），删除项目时先删除其任务再删除项目。

## 目录结构

```
electron/      主进程、preload、IPC、SQLite 数据层
shared/        跨进程共享类型与 IPC 通道常量
app/           Next.js App Router 页面与全局样式
components/    侧栏、看板、阶段列、任务卡片、弹窗、Toast、图标
lib/           渲染进程 IPC 封装、日期工具、乐观重排工具
scripts/       主进程打包、开发启动、图标生成脚本
tests/         vitest 单元测试
docs/plans/    设计文档与实施计划
build/         macOS 应用图标（icns / png）
```

## 开发流程

本项目要求使用 superpowers 开发流程，详见 `AGENTS.md`。设计与计划文档位于 `docs/plans/`。
```

**Step 2: 创建 `AGENTS.md`**

```markdown
# AGENTS.md

本仓库由 AI 编程助手与用户协作开发。所有改动都必须遵循 superpowers 开发流程，并遵守下面的架构约定。

## 必须遵循的开发流程（superpowers）

1. **需求澄清与设计**：任何新功能或行为变更，先使用 `superpowers:brainstorming` 与用户澄清需求，把确认后的设计写入 `docs/plans/YYYY-MM-DD-<topic>-design.md` 并提交。
2. **先写计划**：动手编码前，使用 `superpowers:writing-plans` 编写或更新实施计划 `docs/plans/YYYY-MM-DD-<topic>.md`。计划需包含每个任务涉及的文件、完整代码、验证命令与提交节点。
3. **测试驱动**：逻辑代码（数据库层、工具函数）遵循 `superpowers:test-driven-development`——先写失败测试，确认失败，再写最小实现，测试通过后提交。
4. **按计划执行**：多任务实现使用 `superpowers:executing-plans`（或在当前会话用 `superpowers:subagent-driven-development`）逐个任务推进，每个任务完成后单独 commit，不跳过验证步骤。
5. **完成前验证**：声明完成前必须使用 `superpowers:verification-before-completion`，实际运行并通过：
   - `npm test`
   - `npx tsc --noEmit`
   - `npm run build`
   - 涉及打包或发布配置时再运行 `npm run dist:mac` 并检查 `release/` 产物
   未实际执行的检查不得声称通过。
6. **系统化调试**：遇到 Bug 或测试失败先用 `superpowers:systematic-debugging` 定位根因，再修复并补测试。

## 架构约定

- **数据库只在主进程**：SQLite 逻辑集中在 `electron/db.ts`（`node:sqlite` 的 `DatabaseSync`），通过 `electron/ipc.ts` 注册 `ipcMain.handle`，`electron/preload.ts` 用 `contextBridge` 暴露 `window.kanban`。渲染进程不得直接访问 Node/Electron API。
- **渲染进程统一入口**：调用 IPC 只能通过 `lib/api.ts` 的 `api()` 与 `call()`；`call()` 在 `ok: false` 时抛出错误，由调用方 toast 中文错误信息。
- **共享类型集中**：跨进程类型与 `IPC` 通道常量放在 `shared/types.ts`，所有 IPC 返回 `ApiResult<T>`（`{ ok: true, data }` 或 `{ ok: false, error }`）。
- **业务错误**：数据库层使用 `DbError` 抛出中文提示（如「该阶段下还有 N 个任务，无法删除」），其他未知错误返回通用提示并记录日志。
- **数据约束**：阶段删除限制（有任务不可删）在数据库层校验；`tasks.stage_id` 为 `RESTRICT`，删除项目时先删任务再删项目，避免级联冲突。`position` 为从 0 连续的整数，重排必须在事务中完成。
- **不引入原生模块**：使用 Node/Electron 内置 `node:sqlite`，不要替换为 `better-sqlite3` 等原生依赖，以保证 vitest 可在系统 Node 运行、arm64 主机可交叉打包 x64。
- **界面**：浅色简洁风（Tailwind CSS 4）；不引用 Google Fonts 等外部网络资源；拖拽使用 `@dnd-kit`；所有依赖放在 `devDependencies`（主进程由 esbuild 打包为自包含 CJS，Next 导出静态文件）。
- **日期字段**：统一使用 `yyyy-MM-dd` 字符串或 `null`。

## 常用命令

```bash
npm run dev        # 开发模式（Next dev + Electron）
npm test           # vitest 单元测试
npx tsc --noEmit   # 类型检查
npm run build      # 构建静态前端与主进程
npm run icons      # 重新生成 Logo 图标
npm run dist:mac   # 打包 arm64 / x64 dmg 与 zip
```

## 文档

- 设计文档：`docs/plans/2026-12-17-task-kanban-design.md`
- 实施计划：`docs/plans/2026-12-17-task-kanban.md`
```

**Step 3: 提交**

```bash
git add README.md AGENTS.md
git commit -m "docs: 添加 README 与 AGENTS（superpowers 开发流程约定）"
```

---

### Task 12: 全量验证与双架构打包

**Files:**
- 无新增源码；只做验证与收尾（必要时修复验证中发现的问题）。

**Step 1: 全量单元测试**

Run: `npm test`
Expected: PASS，`Test Files 3 passed`、`Tests 18 passed`（db 12 + date 3 + board 3）。

**Step 2: 类型检查与生产构建**

Run: `npx tsc --noEmit && npm run build`
Expected: 无类型错误；构建成功生成 `out/` 与 `dist-electron/`。

**Step 3: 打包双架构安装包（走中国镜像）**

Run: `npm run dist:mac`
Expected: 成功结束时 `release/` 中包含（文件名以实际版本号为准）：
- `TaskKanban-1.0.0-arm64.dmg`、`TaskKanban-1.0.0-arm64-mac.zip`
- `TaskKanban-1.0.0-x64.dmg`、`TaskKanban-1.0.0-x64-mac.zip`
- `mac-arm64/任务看板.app` 与 `mac/任务看板.app`

校验命令：

```bash
ls -lh release
lipo -archs "release/mac-arm64/任务看板.app/Contents/MacOS/任务看板"   # 期望：arm64
lipo -archs "release/mac/任务看板.app/Contents/MacOS/任务看板"         # 期望：x86_64
/usr/libexec/PlistBuddy -c "Print :CFBundleName" "release/mac-arm64/任务看板.app/Contents/Info.plist"   # 期望：任务看板
ls "release/mac-arm64/任务看板.app/Contents/Resources/" | grep -i icns  # 期望：存在 icon.icns（或 electron.icns 已替换为应用图标）
```

若可执行文件名称或图标文件名称与预期不同，用 `ls "release/mac-arm64/任务看板.app/Contents/MacOS"` 与 `Resources` 确认真实名称后记录即可。

**Step 4: 启动打包后的应用验证**

Run: `open "release/mac-arm64/任务看板.app"`
Expected: 应用打开，Dock/应用内显示 Logo 图标与「任务看板」名称，数据读取自 `~/Library/Application Support/任务看板/kanban.db`，Task 9 中已创建的数据仍在，主要交互（切换项目、添加/编辑/删除阶段与任务、拖拽）正常。
- 若提示应用已损坏或闪退：先执行 `codesign --force --deep --sign - "release/mac-arm64/任务看板.app"` 后重试；如仍需处理，在 README 的安装说明补充对应步骤。
- 关闭应用后，可在 `/Applications` 之外验证 dmg：`open release/TaskKanban-1.0.0-arm64.dmg`，确认卷内应用图标与名称正确。

**Step 5: 收尾提交**

Run: `git status --short`
Expected: 仅有必要的锁文件/配置变更（若有）。提交剩余变更：

```bash
git add -A
git commit -m "chore: 完成全量验证与双架构打包收尾"  # 仅当有变更时执行
```

Run: `git log --oneline`
Expected: 可见按任务拆分的完整提交历史。
