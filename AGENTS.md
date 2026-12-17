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
