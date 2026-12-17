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
