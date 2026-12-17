'use client'

import { useState } from 'react'
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  pointerWithin,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core'
import { SortableContext, horizontalListSortingStrategy } from '@dnd-kit/sortable'
import type { Project, Stage, Task, TaskInput } from '../shared/types'
import ConfirmDialog from './ConfirmDialog'
import StageColumn from './StageColumn'
import TaskDialog from './TaskDialog'
import TextPromptDialog from './TextPromptDialog'
import { PlusIcon } from './icons'

interface BoardProps {
  project: Project
  stages: Stage[]
  tasks: Task[]
  onCreateStage(name: string): void
  onRenameStage(id: number, name: string): void
  onDeleteStage(id: number): void
  onReorderStages(orderedIds: number[]): void
  onSaveTask(input: TaskInput, taskId: number | null): Promise<boolean>
  onDeleteTask(task: Task): void
  onMoveTask(taskId: number, toStageId: number, toIndex: number): void
}

type StagePrompt = { mode: 'create' } | { mode: 'rename'; stage: Stage }
type TaskDialogState = { mode: 'create'; stageId: number } | { mode: 'edit'; task: Task }
type DragData =
  | { type: 'stage'; stageId: number }
  | { type: 'task'; taskId: number; stageId: number }
type ActiveDrag = { type: 'stage'; stageId: number } | { type: 'task'; taskId: number }

const sortByPosition = (a: Task, b: Task) => a.position - b.position

export default function Board({
  project,
  stages,
  tasks,
  onCreateStage,
  onRenameStage,
  onDeleteStage,
  onReorderStages,
  onSaveTask,
  onDeleteTask,
  onMoveTask,
}: BoardProps) {
  const [stagePrompt, setStagePrompt] = useState<StagePrompt | null>(null)
  const [stageToDelete, setStageToDelete] = useState<Stage | null>(null)
  const [taskDialog, setTaskDialog] = useState<TaskDialogState | null>(null)
  const [activeDrag, setActiveDrag] = useState<ActiveDrag | null>(null)

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }))

  const collisionDetection: CollisionDetection = (args) => {
    const collisions = pointerWithin(args)
    if (collisions.length === 0) return []
    const activeType = (args.active.data.current as DragData | undefined)?.type
    if (activeType === 'stage') {
      return collisions.filter((collision) => String(collision.id).startsWith('stage-'))
    }
    const taskCollisions = collisions.filter((collision) => String(collision.id).startsWith('task-'))
    return taskCollisions.length > 0 ? taskCollisions : collisions
  }

  const handleDragStart = (event: DragStartEvent) => {
    const data = event.active.data.current as DragData | undefined
    if (!data) return
    setActiveDrag(
      data.type === 'stage'
        ? { type: 'stage', stageId: data.stageId }
        : { type: 'task', taskId: data.taskId },
    )
  }

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event
    setActiveDrag(null)
    if (!over) return
    const activeData = active.data.current as DragData | undefined
    const overData = over.data.current as DragData | undefined
    if (!activeData || !overData) return

    if (activeData.type === 'stage') {
      if (overData.type !== 'stage' || activeData.stageId === overData.stageId) return
      const oldIndex = stages.findIndex((stage) => stage.id === activeData.stageId)
      const newIndex = stages.findIndex((stage) => stage.id === overData.stageId)
      if (oldIndex < 0 || newIndex < 0) return
      const next = [...stages]
      const [moved] = next.splice(oldIndex, 1)
      next.splice(newIndex, 0, moved)
      onReorderStages(next.map((stage) => stage.id))
      return
    }

    const draggedTask = tasks.find((task) => task.id === activeData.taskId)
    if (!draggedTask) return

    if (overData.type === 'task') {
      const toStageId = overData.stageId
      const fullList = tasks.filter((task) => task.stageId === toStageId).sort(sortByPosition)
      const newIndex = fullList.findIndex((task) => task.id === overData.taskId)
      if (newIndex < 0) return
      if (draggedTask.stageId === toStageId) {
        const oldIndex = fullList.findIndex((task) => task.id === draggedTask.id)
        if (oldIndex < 0 || oldIndex === newIndex) return
      }
      // toIndex 语义：目标阶段移除被拖动任务后的插入下标，与数组 arrayMove 语义一致
      onMoveTask(draggedTask.id, toStageId, newIndex)
      return
    }

    const toStageId = overData.stageId
    const targetList = tasks.filter((task) => task.stageId === toStageId).sort(sortByPosition)
    if (draggedTask.stageId === toStageId && targetList.at(-1)?.id === draggedTask.id) return
    const siblings = targetList.filter((task) => task.id !== draggedTask.id)
    onMoveTask(draggedTask.id, toStageId, siblings.length)
  }

  const activeStage =
    activeDrag?.type === 'stage' ? stages.find((stage) => stage.id === activeDrag.stageId) : undefined
  const activeTask =
    activeDrag?.type === 'task' ? tasks.find((task) => task.id === activeDrag.taskId) : undefined
  const editingTask = taskDialog?.mode === 'edit' ? taskDialog.task : null
  const defaultStageId = taskDialog?.mode === 'create' ? taskDialog.stageId : null

  return (
    <div className="flex h-full min-w-0 flex-1 flex-col">
      <header className="drag-region flex h-14 shrink-0 items-center justify-between border-b border-slate-200 bg-white px-6">
        <h1 className="truncate text-base font-semibold text-slate-900">{project.name}</h1>
        <button
          type="button"
          onClick={() => setStagePrompt({ mode: 'create' })}
          className="no-drag flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-sm font-medium text-white shadow-sm hover:bg-indigo-500"
        >
          <PlusIcon className="h-4 w-4" />
          添加阶段
        </button>
      </header>

      {stages.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
          <p className="text-sm leading-6 text-slate-500">
            这个项目还没有阶段
            <br />
            先创建一个阶段，再往里面添加任务吧
          </p>
          <button
            type="button"
            onClick={() => setStagePrompt({ mode: 'create' })}
            className="flex items-center gap-1.5 rounded-lg border border-dashed border-slate-300 bg-white px-4 py-2 text-sm text-slate-600 hover:border-indigo-400 hover:text-indigo-600"
          >
            <PlusIcon className="h-4 w-4" />
            添加第一个阶段
          </button>
        </div>
      ) : (
        <DndContext
          sensors={sensors}
          collisionDetection={collisionDetection}
          onDragStart={handleDragStart}
          onDragEnd={handleDragEnd}
          onDragCancel={() => setActiveDrag(null)}
        >
          <div className="flex-1 overflow-x-auto overflow-y-hidden">
            <div className="flex h-full w-max min-w-full items-stretch gap-4 p-5">
              <SortableContext
                items={stages.map((stage) => `stage-${stage.id}`)}
                strategy={horizontalListSortingStrategy}
              >
                {stages.map((stage) => (
                  <StageColumn
                    key={stage.id}
                    stage={stage}
                    tasks={tasks.filter((task) => task.stageId === stage.id).sort(sortByPosition)}
                    onRename={onRenameStage}
                    onDeleteRequest={setStageToDelete}
                    onAddTask={(stageId) => setTaskDialog({ mode: 'create', stageId })}
                    onEditTask={(task) => setTaskDialog({ mode: 'edit', task })}
                  />
                ))}
              </SortableContext>
              <button
                type="button"
                onClick={() => setStagePrompt({ mode: 'create' })}
                className="flex h-12 w-56 shrink-0 items-center justify-center gap-1.5 self-start rounded-xl border border-dashed border-slate-300 text-sm text-slate-500 hover:border-indigo-400 hover:bg-white hover:text-indigo-600"
              >
                <PlusIcon className="h-4 w-4" />
                添加阶段
              </button>
            </div>
          </div>
          <DragOverlay dropAnimation={null}>
            {activeStage && (
              <div className="w-72 rounded-xl border border-indigo-200 bg-white px-4 py-3 text-sm font-semibold text-slate-700 shadow-lg">
                {activeStage.name}
              </div>
            )}
            {activeTask && (
              <div className="w-64 rotate-2 rounded-lg border border-indigo-200 bg-white p-3 text-sm font-medium text-slate-800 shadow-lg">
                {activeTask.title}
              </div>
            )}
          </DragOverlay>
        </DndContext>
      )}

      <TextPromptDialog
        open={stagePrompt !== null}
        title={stagePrompt?.mode === 'rename' ? '重命名阶段' : '添加阶段'}
        label="阶段名称"
        initialValue={stagePrompt?.mode === 'rename' ? stagePrompt.stage.name : ''}
        placeholder="例如：规划中、执行中、审查中"
        confirmLabel={stagePrompt?.mode === 'rename' ? '保存' : '添加'}
        onConfirm={(name) => {
          const prompt = stagePrompt
          setStagePrompt(null)
          if (!prompt) return
          if (prompt.mode === 'create') onCreateStage(name)
          else onRenameStage(prompt.stage.id, name)
        }}
        onCancel={() => setStagePrompt(null)}
      />

      <ConfirmDialog
        open={stageToDelete !== null}
        title="删除阶段"
        message={`确定删除阶段「${stageToDelete?.name ?? ''}」吗？`}
        onConfirm={() => {
          const stage = stageToDelete
          setStageToDelete(null)
          if (stage) onDeleteStage(stage.id)
        }}
        onCancel={() => setStageToDelete(null)}
      />

      <TaskDialog
        open={taskDialog !== null}
        task={editingTask}
        defaultStageId={defaultStageId}
        stages={stages}
        onSave={async (input) => {
          const ok = await onSaveTask(input, editingTask?.id ?? null)
          if (ok) setTaskDialog(null)
          return ok
        }}
        onDelete={(task) => {
          onDeleteTask(task)
          setTaskDialog(null)
        }}
        onClose={() => setTaskDialog(null)}
      />
    </div>
  )
}
