import { describe, expect, it } from 'vitest'
import { openDatabase } from '../electron/db'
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

describe('乐观更新与数据库移动结果一致', () => {
  it('同列向后、同列向前、跨列移动结果一致', () => {
    const db = openDatabase(':memory:')
    try {
      const project = db.createProject('项目')
      const s1 = db.createStage(project.id, 'A')
      const s2 = db.createStage(project.id, 'B')
      const a = db.createTask({ stageId: s1.id, title: '1' })
      const b = db.createTask({ stageId: s1.id, title: '2' })
      const c = db.createTask({ stageId: s1.id, title: '3' })
      db.createTask({ stageId: s2.id, title: 'x' })

      const cases: Array<[number, number, number]> = [
        [a.id, s1.id, 2],
        [c.id, s1.id, 0],
        [b.id, s2.id, 0],
      ]
      for (const [taskId, toStageId, toIndex] of cases) {
        const before = db.listTasks(project.id)
        const expected = optimisticMove(before, taskId, toStageId, toIndex)
        db.moveTask(taskId, toStageId, toIndex)
        const actual = db.listTasks(project.id)
        for (const stageId of [s1.id, s2.id]) {
          expect(byStage(actual, stageId)).toEqual(byStage(expected, stageId))
        }
      }
    } finally {
      db.close()
    }
  })
})
