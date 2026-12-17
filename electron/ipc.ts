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
