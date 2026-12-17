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
