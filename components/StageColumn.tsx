'use client'

import { useEffect, useRef, useState } from 'react'
import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import type { Stage, Task } from '../shared/types'
import TaskCard from './TaskCard'
import { GripIcon, PencilIcon, PlusIcon, TrashIcon } from './icons'

interface StageColumnProps {
  stage: Stage
  tasks: Task[]
  onRename(id: number, name: string): void
  onDeleteRequest(stage: Stage): void
  onAddTask(stageId: number): void
  onEditTask(task: Task): void
}

export default function StageColumn({
  stage,
  tasks,
  onRename,
  onDeleteRequest,
  onAddTask,
  onEditTask,
}: StageColumnProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: `stage-${stage.id}`,
    data: { type: 'stage', stageId: stage.id },
  })

  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(stage.name)
  const inputRef = useRef<HTMLInputElement>(null)
  const skipBlurRef = useRef(false)

  useEffect(() => {
    if (!editing) return
    skipBlurRef.current = false
    setDraft(stage.name)
    const timer = setTimeout(() => {
      inputRef.current?.focus()
      inputRef.current?.select()
    }, 0)
    return () => clearTimeout(timer)
  }, [editing, stage.name])

  const commit = () => {
    if (skipBlurRef.current) {
      skipBlurRef.current = false
      return
    }
    const name = draft.trim()
    setEditing(false)
    if (!name || name === stage.name) {
      setDraft(stage.name)
      return
    }
    onRename(stage.id, name)
  }

  const cancel = () => {
    skipBlurRef.current = true
    setDraft(stage.name)
    setEditing(false)
  }

  return (
    <section
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`flex h-full w-72 shrink-0 flex-col rounded-xl bg-slate-100 ${isDragging ? 'opacity-40' : ''}`}
    >
      <div className="flex items-center gap-1 px-2.5 pb-2 pt-2.5">
        <button
          type="button"
          {...attributes}
          {...listeners}
          aria-label="拖动调整阶段顺序"
          title="拖动调整阶段顺序"
          className="cursor-grab touch-none rounded p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-600 active:cursor-grabbing"
        >
          <GripIcon className="h-4 w-4" />
        </button>

        {editing ? (
          <input
            ref={inputRef}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onBlur={commit}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                event.currentTarget.blur()
              }
              if (event.key === 'Escape') {
                event.preventDefault()
                cancel()
              }
            }}
            className="min-w-0 flex-1 rounded-md border border-indigo-300 bg-white px-2 py-1 text-sm font-semibold text-slate-800 outline-none ring-2 ring-indigo-100"
          />
        ) : (
          <h2
            onDoubleClick={() => setEditing(true)}
            title="双击重命名"
            className="min-w-0 flex-1 cursor-text truncate text-sm font-semibold text-slate-700"
          >
            {stage.name}
          </h2>
        )}

        <span className="rounded-full bg-slate-200 px-1.5 py-0.5 text-[11px] font-medium text-slate-600">
          {tasks.length}
        </span>

        {!editing && (
          <button
            type="button"
            onClick={() => setEditing(true)}
            aria-label="重命名阶段"
            title="重命名阶段"
            className="rounded p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-600"
          >
            <PencilIcon className="h-3.5 w-3.5" />
          </button>
        )}

        <span title={tasks.length > 0 ? `该阶段下还有 ${tasks.length} 个任务，无法删除` : '删除阶段'}>
          <button
            type="button"
            disabled={tasks.length > 0}
            onClick={() => onDeleteRequest(stage)}
            aria-label="删除阶段"
            className="rounded p-1 text-slate-400 hover:bg-rose-100 hover:text-rose-600 disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-slate-400"
          >
            <TrashIcon className="h-3.5 w-3.5" />
          </button>
        </span>
      </div>

      <SortableContext items={tasks.map((task) => `task-${task.id}`)} strategy={verticalListSortingStrategy}>
        <div className="flex-1 space-y-2 overflow-y-auto px-2.5 pb-2">
          {tasks.map((task) => (
            <TaskCard key={task.id} task={task} onClick={() => onEditTask(task)} />
          ))}
          {tasks.length === 0 && (
            <p className="rounded-lg border border-dashed border-slate-300 px-3 py-5 text-center text-xs leading-5 text-slate-400">
              暂无任务
              <br />
              拖拽任务到这里，或点击下方添加
            </p>
          )}
        </div>
      </SortableContext>

      <button
        type="button"
        onClick={() => onAddTask(stage.id)}
        className="mx-2.5 mb-2.5 flex items-center justify-center gap-1 rounded-lg px-2 py-2 text-sm text-slate-500 hover:bg-white hover:text-indigo-600"
      >
        <PlusIcon className="h-4 w-4" />
        添加任务
      </button>
    </section>
  )
}
