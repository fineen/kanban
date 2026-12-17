'use client'

import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import type { Task } from '../shared/types'
import { formatDate, isOverdue, todayString } from '../lib/date'
import { CalendarIcon } from './icons'

interface TaskCardProps {
  task: Task
  onClick(): void
}

export default function TaskCard({ task, onClick }: TaskCardProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: `task-${task.id}`,
    data: { type: 'task', taskId: task.id, stageId: task.stageId },
  })

  const overdue = isOverdue(task.dueDate)
  const dueToday = task.dueDate === todayString()

  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      {...attributes}
      {...listeners}
      onClick={onClick}
      className={`cursor-pointer rounded-lg border border-slate-200 bg-white p-3 shadow-sm transition-shadow hover:shadow-md ${
        isDragging ? 'opacity-40' : ''
      }`}
    >
      <p className="break-words text-sm font-medium text-slate-800">{task.title}</p>
      {task.content && <p className="mt-1 line-clamp-2 text-xs text-slate-500">{task.content}</p>}
      {(task.startDate || task.dueDate) && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
          {task.startDate && <span className="text-slate-400">开始 {formatDate(task.startDate)}</span>}
          {task.dueDate && (
            <span
              className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 ${
                overdue
                  ? 'bg-rose-100 text-rose-700'
                  : dueToday
                    ? 'bg-amber-100 text-amber-700'
                    : 'bg-slate-100 text-slate-600'
              }`}
            >
              <CalendarIcon className="h-3 w-3" />
              {overdue ? '已逾期 · ' : ''}
              {formatDate(task.dueDate)}
            </span>
          )}
        </div>
      )}
    </div>
  )
}
