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
