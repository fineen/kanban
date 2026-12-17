# 任务看板桌面应用设计文档

日期：2026-12-17
状态：已确认（仅设计，尚未实现）

## 1. 背景与目标

开发一个个人使用的 macOS 任务看板桌面应用，软件名为「任务看板」。每个项目拥有独立的看板，看板由若干可排序的阶段列组成，任务在阶段之间拖拽流转。数据保存在本地 SQLite，技术栈为 Electron + Next.js，支持 macOS arm64 与 x64 双架构安装包。

## 2. 需求范围

### 2.1 功能需求

- **项目管理**：新增、编辑（重命名）、删除项目；每个项目对应一个看板；左侧栏切换不同项目。
- **看板/阶段**：每个项目可添加多个阶段，每个阶段一列；拖拽调整阶段顺序；修改阶段名称；在某个阶段中添加任务时自动归入该阶段；只能删除没有任何任务的阶段。
- **任务**：添加、编辑、删除；字段为标题（必填）、阶段（必填）、开始时间（选填）、截止时间（选填）、内容（选填）。
- **修改任务阶段**：任务可从一列拖到另一列；也可在编辑弹窗中修改阶段。

### 2.2 技术需求

- SQLite 本地存储。
- Electron + Next.js，支持 macOS arm64 / x64。
- 安装 npm 包、Electron、electron-builder 等使用中国镜像（npmmirror）。
- 为本项目设计 Logo，尺寸符合 macOS 应用图标规范。
- 软件名称为「任务看板」。
- 生成 `README.md` 与 `AGENTS.md`，指明使用 superpowers 开发流程。

### 2.3 已确认的细节决策

| 议题 | 决策 |
| --- | --- |
| 交付形式 | 用 electron-builder 分别产出 arm64 与 x64 的 `.dmg` / `.zip` |
| 时间字段 | 仅日期（`yyyy-MM-dd`），卡片显示截止日期，逾期用醒目红色标识，不做系统通知 |
| 架构 | Next.js 静态导出 + Electron IPC，无本地 HTTP 端口 |
| 界面风格 | 浅色简洁风（参考 Linear / Trello），仅一套浅色主题 |

### 2.4 非目标（YAGNI）

- 不做多用户、云同步、协作。
- 不做任务子项、标签、优先级、附件、搜索/筛选。
- 不做深色主题、系统通知、多窗口。
- 不做 Windows / Linux 打包。

## 3. 整体架构

```
┌─────────────────────────── Electron 主进程 ───────────────────────────┐
│  main.ts  窗口/生命周期/单实例锁/IPC 注册                              │
│  db.ts    node:sqlite 打开 userData/kanban.db，建表、CRUD、事务排序   │
└───────────────▲───────────────────────────────────────────────────────┘
                │ ipcMain.handle / ipcRenderer.invoke
┌───────────────┴──────── Electron Preload ─────────────────────────────┐
│  contextBridge.exposeInMainWorld('kanban', { projects, stages, tasks })│
└───────────────▲───────────────────────────────────────────────────────┘
                │ window.kanban.*
┌───────────────┴──────── 渲染进程（Next.js 静态导出）──────────────────┐
│  app/page.tsx → Sidebar / Board / StageColumn / TaskCard / 弹窗 / Toast │
└────────────────────────────────────────────────────────────────────────┘
```

### 3.1 进程与通信

- **主进程**（`electron/main.ts`）：`contextIsolation: true`、`nodeIntegration: false`、`sandbox: false`（preload 需要）；申请单实例锁；macOS 窗口使用 `titleBarStyle: 'hiddenInset'`，窗口标题为「任务看板」，默认 `1280×800`，最小 `1024×680`。
- **数据库位置**：`app.getPath('userData')/kanban.db`（打包后为 `~/Library/Application Support/任务看板/kanban.db` 一类的应用数据目录）。启动时建表并执行 `PRAGMA foreign_keys = ON`、`PRAGMA journal_mode = WAL`。
- **Preload**（`electron/preload.ts`）：只暴露白名单方法，不暴露 `ipcRenderer` 本体。
- **渲染进程**：Next.js 15 App Router，`output: 'export'`，`assetPrefix: './'`，`images.unoptimized: true`。开发时主进程加载 `http://localhost:3000`；打包后 `loadFile(out/index.html)`。页面为单页客户端组件，无 SSR 数据需求。
- **IPC 返回约定**：统一 `{ ok: true, data }` 或 `{ ok: false, error: string }`。主进程用 try/catch 包裹每个 handler，校验输入（去除首尾空白、标题与阶段非空、日期格式），业务错误返回可读中文信息；未知错误记录日志并返回通用错误。
- **类型共享**：`shared/types.ts` 定义 `Project`、`Stage`、`Task`、`ApiResult<T>` 及各 IPC 通道名，主进程、preload、渲染进程共同引用。

### 3.2 IPC 接口

| 分组 | 方法 | 说明 |
| --- | --- | --- |
| projects | `list()` | 按 `position` 返回全部项目 |
| | `create(name)` | 校验名称非空，追加到末尾 |
| | `rename(id, name)` | 校验名称非空 |
| | `remove(id)` | 级联删除项目下阶段与任务 |
| stages | `list(projectId)` | 按 `position` 返回项目的阶段 |
| | `create(projectId, name)` | 追加到末尾 |
| | `rename(id, name)` | 校验名称非空 |
| | `reorder(projectId, orderedIds)` | 事务内重写 `position` |
| | `remove(id)` | 有任务时拒绝并返回「该阶段下还有 N 个任务，无法删除」；成功则重排剩余阶段 |
| tasks | `list(projectId)` | 返回项目下全部任务（含阶段内顺序） |
| | `create(input)` | `{ stageId, title, startDate?, dueDate?, content? }`，归入对应阶段的末尾 |
| | `update(id, input)` | 可修改全部字段；修改 `stageId` 时移到目标阶段末尾 |
| | `move(id, toStageId, toIndex)` | 拖拽跨列或同列重排，事务内更新阶段与两侧 `position` |
| | `remove(id)` | 删除任务，同阶段其余任务重排 |

## 4. 数据模型

```sql
CREATE TABLE projects (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  name       TEXT NOT NULL,
  position   INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE stages (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  name       TEXT NOT NULL,
  position   INTEGER NOT NULL
);

CREATE TABLE tasks (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  stage_id   INTEGER NOT NULL REFERENCES stages(id) ON DELETE RESTRICT,
  title      TEXT NOT NULL,
  content    TEXT NOT NULL DEFAULT '',
  start_date TEXT,
  due_date   TEXT,
  position   INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX idx_stages_project ON stages(project_id, position);
CREATE INDEX idx_tasks_stage ON tasks(stage_id, position);
```

- 任务只通过 `stage_id` 关联阶段，所属项目由阶段推导，避免数据不一致。
- `stages.project_id` 级联删除：删除项目时清除阶段。由于任务的 `RESTRICT` 约束会阻止阶段被级联删除，`removeProject` 在事务中先删除该项目下的全部任务，再删除项目（阶段随项目级联删除）。
- `tasks.stage_id` 使用 `RESTRICT`：数据库层兜底保证「有任务的阶段不可删除」；界面层同时禁用删除按钮并提示原因。
- `position` 为从 0 开始的整数；新建或移动后在事务中重新编号，保证连续有序。
- 日期以 `yyyy-MM-dd` 文本或 `NULL` 存储，排序和比较按字典序即可。
- 迁移：`CREATE TABLE IF NOT EXISTS` 幂等初始化；当前无历史版本，不引入迁移框架。

## 5. 功能与交互设计

### 5.1 主界面布局

- **左侧栏**（宽 240px）：顶部为 Logo 与应用名「任务看板」；中部为可滚动的项目列表，每项显示项目名，悬停显示编辑（重命名）与删除图标；底部为「＋ 新建项目」按钮。点击项目项切换右侧看板，当前项目高亮。
- **右侧主区域**：顶栏左侧显示当前项目名称，右侧为「＋ 添加阶段」按钮；下方为可横向滚动的阶段列区域。无项目时，整块区域展示引导页（引导创建第一个项目）；无阶段时提示添加阶段。

### 5.2 阶段

- 列头部：拖拽手柄、阶段名称（双击或点击编辑图标原地改名，Enter/失焦保存，空值恢复原值）、任务数量徽章、删除按钮。
- 阶段间距拖拽手柄横向排序，拖拽时用占位与半透明反馈。
- 删除规则：无任务时弹出确认框后删除；有任务时删除按钮置灰，悬停提示「该阶段下还有 N 个任务，无法删除」，后端 `stages.remove` 再次校验。
- 列底部「＋ 添加任务」按钮，点击后在当前阶段中打开新建任务弹窗。

### 5.3 任务

- 卡片显示标题、截止日期徽章（早于今天显示红色「已逾期」）、开始日期小字（可选）、内容最多两行省略。逾期颜色为红色，其余为中性色。
- 点击卡片打开编辑弹窗；卡片自身可拖拽，支持跨列移动与同列内调整顺序。
- 任务弹窗字段：标题（必填）、阶段下拉（必填，列出当前项目全部阶段；新建时默认选中触发的列）、开始时间与截止时间（原生日期输入，可清空）、内容（多行文本）。保存时校验标题非空、阶段存在；编辑时可改阶段。
- 删除任务前弹出确认框。

### 5.4 通用交互

- 所有写操作成功后局部刷新列表，失败通过 toast 展示中文错误信息。
- 模态框按 Esc 关闭，遮罩点击关闭；删除确认使用轻量自建对话框。
- 拖拽使用 `@dnd-kit/core` + `@dnd-kit/sortable`（`pointerWithin` 碰撞检测区分列与卡片）；`drop` 事件统一 `preventDefault` 避免 Electron 打开文件。
- 样式使用 Tailwind CSS 4；无额外全局状态库，页面持有当前项目、阶段、任务状态与刷新函数。

## 6. 工程结构

```
kanban/
├── electron/
│   ├── main.ts            # 窗口、生命周期、IPC 注册
│   ├── preload.ts         # contextBridge API
│   ├── db.ts              # SQLite 初始化与全部 CRUD
│   └── ipc.ts             # IPC handler 注册（参数校验、结果包装）
├── shared/
│   └── types.ts           # 跨进程共享类型与通道名
├── app/
│   ├── layout.tsx         # 根布局、字体、标题「任务看板」
│   ├── page.tsx           # 看板主页面
│   └── globals.css        # Tailwind 入口与全局样式
├── components/
│   ├── Sidebar.tsx
│   ├── Board.tsx
│   ├── StageColumn.tsx
│   ├── TaskCard.tsx
│   ├── TaskDialog.tsx
│   ├── TextPromptDialog.tsx
│   ├── ConfirmDialog.tsx
│   ├── Toast.tsx
│   └── icons.tsx
├── lib/
│   ├── api.ts             # window.kanban 类型封装
│   └── date.ts            # 日期格式化、逾期判断
├── scripts/
│   └── generate-icons.mjs # SVG Logo → PNG → iconset → icns
├── build/
│   ├── icon.icns          # macOS 应用图标
│   └── icon.png           # 1024×1024 源图
├── public/
│   ├── logo.svg
│   └── logo.png
├── tests/
│   └── db.test.ts         # vitest 数据库层测试
├── docs/plans/            # 设计文档与实施计划
├── .npmrc                 # 中国镜像配置
├── electron-builder.yml
├── package.json
├── README.md
└── AGENTS.md
```

### 6.1 构建脚本

- 数据库驱动采用 Node.js 内置的 `node:sqlite`（`DatabaseSync`），不使用 `better-sqlite3` 等原生模块：Electron 45 与系统 Node 22 均内置该模块，无需针对 Electron ABI 重编译，`vitest` 可直接在系统 Node 下测试，且 arm64 主机交叉打包 x64 时无需处理原生二进制，双架构打包更可靠。
- `esbuild` 将 `electron/main.ts`、`electron/preload.ts` 分别打包为 CJS 输出到 `dist-electron/`，`electron` 标记为 external；`node:sqlite` 等内置模块由 esbuild 自动保持 external。全部依赖均为构建期依赖（`devDependencies`），运行时主进程包已自带所需代码，`electron-builder` 无需携带 `node_modules`。
- npm scripts：
  - `dev`：`concurrently` 并行启动 `next dev -p 3000` 与 `scripts/dev-electron.mjs`（esbuild 打包主进程、等待 `localhost:3000` 就绪后启动 Electron）。
  - `build`：`next build` + esbuild 打包主进程。
  - `test`：`vitest run`，覆盖 `electron/db.ts`、`lib/date.ts`、`lib/board.ts`。
  - `icons`：运行 `scripts/generate-icons.mjs`。
  - `dist:mac`：`npm run build` 后以 npmmirror 镜像环境变量执行 `electron-builder --mac --arm64 --x64`，同时设置 `CSC_IDENTITY_AUTO_DISCOVERY=false` 跳过签名发现。

### 6.2 中国镜像

- `.npmrc`：`registry=https://registry.npmmirror.com`、`electron_mirror=https://npmmirror.com/mirrors/electron/`、`electron_builder_binaries_mirror=https://npmmirror.com/mirrors/electron-builder-binaries/`。
- `electron-builder.yml` 中 `electronDownload.mirror` 指向 npmmirror 的 Electron 镜像；`dist:mac` 脚本显式传入 `ELECTRON_MIRROR`、`ELECTRON_BUILDER_BINARIES_MIRROR` 环境变量；`sharp`（仅图标生成使用）随 npm 镜像安装。
- README 中说明镜像配置，并给出可切换回官方源的注释方式。

## 7. Logo 与打包

- **Logo 设计**：圆角方形渐变底（靛蓝到蓝紫），内部为三列白色看板列与错落的卡片图形，其中一张卡片用亮色强调，体现「拖拽流转的任务看板」。
- **尺寸规范**：源图 1024×1024 PNG；按 macOS 11+ HIG，主体圆角矩形约占画布 824×824 并居中留白；`generate-icons.mjs` 用 `sharp` 直接从 SVG 按各尺寸渲染 PNG（`16/32/128/256/512` 及 `@2x`），再用系统自带 `iconutil` 合成 `build/icon.icns`。
- 侧栏顶部显示 `public/logo.png`（1024 源图）。
- **electron-builder**：`appId: com.kanban.tasks`，`productName: 任务看板`，`mac.target: dmg + zip`，`mac.icon: build/icon.icns`，`mac.category: public.app-category.productivity`，输出到 `release/`，`artifactName: TaskKanban-${version}-${arch}.${ext}`；`files` 只包含 `out/`、`dist-electron/` 与 `package.json`（无运行时 `node_modules`）；不配置签名与公证（个人本机使用）。

## 8. 测试策略

- **单元测试（vitest）**：对 `electron/db.ts` 用内存/临时文件数据库测试——项目 CRUD 与级联删除、阶段排序与重命名、非空阶段删除被拒绝、空阶段删除后重排、任务创建默认归属阶段、任务字段校验、任务跨阶段移动与同列重排后 `position` 连续、编辑任务修改阶段、删除任务后重排、日期格式校验；对 `lib/date.ts` 测试日期格式化与逾期判断；对 `lib/board.ts` 测试乐观移动的本地重排逻辑。
- **构建验证**：`npm run build` 通过；`npm run dev` 启动应用并手工走通主要流程；`npm run dist:mac` 产出 arm64 与 x64 的 dmg/zip。
- 遵循 superpowers 的 test-driven-development：先写失败的数据库测试，再实现。

## 9. 文档与开发流程

- **README.md**：功能简介、界面截图说明、技术栈、环境要求、安装（含中国镜像说明）、开发/测试/打包命令、数据存储位置、目录结构、常见问题。
- **AGENTS.md**：规定使用 superpowers 开发流程——需求变更先走 brainstorming 并更新 `docs/plans/`；实现前用 writing-plans 写计划；编码遵循 test-driven-development；多步任务用 executing-plans；完成前用 verification-before-completion 运行测试与构建验证；代码风格与架构约定（IPC 统一返回、数据库访问只在主进程、共享类型放 `shared/` 等）。
- 本次设计文档提交到 git（`docs/plans/2026-12-17-task-kanban-design.md`）；实现前另写实施计划 `docs/plans/2026-12-17-task-kanban.md`。
