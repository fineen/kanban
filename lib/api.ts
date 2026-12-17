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
