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
