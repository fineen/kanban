# 任务看板

个人使用的 macOS 任务看板桌面应用。每个项目拥有独立看板，任务在可排序的阶段列之间拖拽流转，数据保存在本地 SQLite。

## 界面预览

> 以下截图使用示例数据。

![任务看板主界面：左侧为项目列表，右侧为带阶段列与任务卡片的看板](docs/images/board.png)

![任务编辑弹窗：可修改标题、阶段、开始/截止时间与内容](docs/images/task-dialog.png)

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
- Node.js >= 22.13（推荐 22 LTS 或 24，`node:sqlite` 需要该版本以上才能免参数使用）、npm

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

- `TaskKanban-1.0.0-arm64.dmg` / `TaskKanban-1.0.0-arm64.zip`（Apple Silicon）
- `TaskKanban-1.0.0-x64.dmg` / `TaskKanban-1.0.0-x64.zip`（Intel）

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
