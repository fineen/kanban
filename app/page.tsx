'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import type { Project, Stage, Task, TaskInput } from '../shared/types'
import { api, call, errorMessage } from '../lib/api'
import { optimisticMove } from '../lib/board'
import Board from '../components/Board'
import ConfirmDialog from '../components/ConfirmDialog'
import Sidebar from '../components/Sidebar'
import TextPromptDialog from '../components/TextPromptDialog'
import { ToastProvider, useToast } from '../components/Toast'
import { PlusIcon } from '../components/icons'

export default function Home() {
  return (
    <ToastProvider>
      <KanbanApp />
    </ToastProvider>
  )
}

function EmptyState({ onCreateRequest }: { onCreateRequest(): void }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-4 px-6 text-center">
      <img src="./logo.png" alt="任务看板" className="h-20 w-20 rounded-2xl shadow-lg" draggable={false} />
      <div>
        <h1 className="text-xl font-semibold text-slate-900">欢迎使用任务看板</h1>
        <p className="mt-1.5 text-sm text-slate-500">还没有项目，创建一个项目开始规划你的任务吧</p>
      </div>
      <button
        type="button"
        onClick={onCreateRequest}
        className="flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-indigo-500"
      >
        <PlusIcon className="h-4 w-4" />
        新建项目
      </button>
    </div>
  )
}

function KanbanApp() {
  const toast = useToast()
  const [ready, setReady] = useState(false)
  const [projects, setProjects] = useState<Project[]>([])
  const [currentProjectId, setCurrentProjectId] = useState<number | null>(null)
  const [stages, setStages] = useState<Stage[]>([])
  const [tasks, setTasks] = useState<Task[]>([])
  const [projectPrompt, setProjectPrompt] = useState<{ mode: 'create' } | { mode: 'rename'; project: Project } | null>(
    null,
  )
  const [projectToDelete, setProjectToDelete] = useState<Project | null>(null)
  const boardRequestRef = useRef(0)
  const currentProjectIdRef = useRef<number | null>(null)
  currentProjectIdRef.current = currentProjectId

  useEffect(() => {
    const preventDefault = (event: Event) => event.preventDefault()
    window.addEventListener('dragover', preventDefault)
    window.addEventListener('drop', preventDefault)
    return () => {
      window.removeEventListener('dragover', preventDefault)
      window.removeEventListener('drop', preventDefault)
    }
  }, [])

  const reloadProjects = useCallback(
    async (preferId?: number | null) => {
      try {
        const list = await call(api().projects.list())
        setProjects(list)
        setCurrentProjectId((prev) => {
          const wanted = preferId !== undefined ? preferId : prev
          if (wanted != null && list.some((project) => project.id === wanted)) return wanted
          return list[0]?.id ?? null
        })
      } catch (error) {
        toast.error(errorMessage(error))
      }
    },
    [toast],
  )

  useEffect(() => {
    void reloadProjects().finally(() => setReady(true))
  }, [reloadProjects])

  const reloadBoard = useCallback(
    async (projectId: number) => {
      const requestId = ++boardRequestRef.current
      try {
        const [stageList, taskList] = await Promise.all([
          call(api().stages.list(projectId)),
          call(api().tasks.list(projectId)),
        ])
        if (requestId !== boardRequestRef.current || projectId !== currentProjectIdRef.current) return
        setStages(stageList)
        setTasks(taskList)
      } catch (error) {
        if (requestId !== boardRequestRef.current || projectId !== currentProjectIdRef.current) return
        toast.error(errorMessage(error))
      }
    },
    [toast],
  )

  useEffect(() => {
    boardRequestRef.current += 1
    setStages([])
    setTasks([])
    if (currentProjectId == null) return
    void reloadBoard(currentProjectId)
  }, [currentProjectId, reloadBoard])

  const handleCreateProject = async (name: string) => {
    try {
      const created = await call(api().projects.create(name))
      await reloadProjects(created.id)
      toast.success('项目已创建')
    } catch (error) {
      toast.error(errorMessage(error))
    }
  }

  const handleRenameProject = async (id: number, name: string) => {
    try {
      await call(api().projects.rename(id, name))
      await reloadProjects()
      toast.success('项目已重命名')
    } catch (error) {
      toast.error(errorMessage(error))
    }
  }

  const handleDeleteProject = async (id: number) => {
    try {
      await call(api().projects.remove(id))
      await reloadProjects(id === currentProjectId ? null : undefined)
      toast.success('项目已删除')
    } catch (error) {
      toast.error(errorMessage(error))
    }
  }

  const handleCreateStage = async (name: string) => {
    if (currentProjectId == null) return
    try {
      await call(api().stages.create(currentProjectId, name))
      await reloadBoard(currentProjectId)
      toast.success('阶段已添加')
    } catch (error) {
      toast.error(errorMessage(error))
    }
  }

  const handleRenameStage = async (id: number, name: string) => {
    if (currentProjectId == null) return
    try {
      await call(api().stages.rename(id, name))
      await reloadBoard(currentProjectId)
    } catch (error) {
      toast.error(errorMessage(error))
    }
  }

  const handleDeleteStage = async (id: number) => {
    if (currentProjectId == null) return
    try {
      await call(api().stages.remove(id))
      await reloadBoard(currentProjectId)
      toast.success('阶段已删除')
    } catch (error) {
      toast.error(errorMessage(error))
    }
  }

  const handleReorderStages = async (orderedIds: number[]) => {
    if (currentProjectId == null) return
    const projectId = currentProjectId
    const previous = stages
    const byId = new Map(stages.map((stage) => [stage.id, stage]))
    const next = orderedIds
      .map((id, index) => {
        const stage = byId.get(id)
        return stage ? { ...stage, position: index } : null
      })
      .filter((stage): stage is Stage => stage !== null)
    setStages(next)
    try {
      await call(api().stages.reorder(projectId, orderedIds))
    } catch (error) {
      setStages(previous)
      toast.error(errorMessage(error))
      void reloadBoard(projectId)
    }
  }

  const handleSaveTask = async (input: TaskInput, taskId: number | null): Promise<boolean> => {
    if (currentProjectId == null) return false
    try {
      if (taskId == null) {
        await call(api().tasks.create(input))
        toast.success('任务已创建')
      } else {
        await call(api().tasks.update(taskId, input))
        toast.success('任务已保存')
      }
      await reloadBoard(currentProjectId)
      return true
    } catch (error) {
      toast.error(errorMessage(error))
      return false
    }
  }

  const handleDeleteTask = async (task: Task) => {
    if (currentProjectId == null) return
    try {
      await call(api().tasks.remove(task.id))
      await reloadBoard(currentProjectId)
      toast.success('任务已删除')
    } catch (error) {
      toast.error(errorMessage(error))
    }
  }

  const handleMoveTask = async (taskId: number, toStageId: number, toIndex: number) => {
    if (currentProjectId == null) return
    const projectId = currentProjectId
    const previous = tasks
    setTasks(optimisticMove(tasks, taskId, toStageId, toIndex))
    try {
      await call(api().tasks.move(taskId, toStageId, toIndex))
    } catch (error) {
      setTasks(previous)
      toast.error(errorMessage(error))
      void reloadBoard(projectId)
    }
  }

  const currentProject = projects.find((project) => project.id === currentProjectId) ?? null

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-slate-50 text-slate-800">
      {ready && (
        <>
          <Sidebar
            projects={projects}
            currentProjectId={currentProjectId}
            onSelect={setCurrentProjectId}
            onCreateRequest={() => setProjectPrompt({ mode: 'create' })}
            onRenameRequest={(project) => setProjectPrompt({ mode: 'rename', project })}
            onDeleteRequest={setProjectToDelete}
          />
          <main className="flex min-w-0 flex-1">
            {currentProject ? (
              <Board
                key={currentProject.id}
                project={currentProject}
                stages={stages}
                tasks={tasks}
                onCreateStage={(name) => void handleCreateStage(name)}
                onRenameStage={(id, name) => void handleRenameStage(id, name)}
                onDeleteStage={(id) => void handleDeleteStage(id)}
                onReorderStages={(orderedIds) => void handleReorderStages(orderedIds)}
                onSaveTask={handleSaveTask}
                onDeleteTask={(task) => void handleDeleteTask(task)}
                onMoveTask={(taskId, toStageId, toIndex) => void handleMoveTask(taskId, toStageId, toIndex)}
              />
            ) : (
              <EmptyState onCreateRequest={() => setProjectPrompt({ mode: 'create' })} />
            )}
          </main>

          <TextPromptDialog
            open={projectPrompt !== null}
            title={projectPrompt?.mode === 'rename' ? '重命名项目' : '新建项目'}
            label="项目名称"
            initialValue={projectPrompt?.mode === 'rename' ? projectPrompt.project.name : ''}
            placeholder="例如：个人成长、工作项目"
            confirmLabel={projectPrompt?.mode === 'rename' ? '保存' : '创建'}
            onConfirm={(name) => {
              const prompt = projectPrompt
              setProjectPrompt(null)
              if (!prompt) return
              if (prompt.mode === 'create') void handleCreateProject(name)
              else void handleRenameProject(prompt.project.id, name)
            }}
            onCancel={() => setProjectPrompt(null)}
          />
          <ConfirmDialog
            open={projectToDelete !== null}
            title="删除项目"
            message={`确定删除项目「${projectToDelete?.name ?? ''}」吗？\n该项目下的所有阶段和任务都会一并删除，且无法恢复。`}
            onConfirm={() => {
              const project = projectToDelete
              setProjectToDelete(null)
              if (project) void handleDeleteProject(project.id)
            }}
            onCancel={() => setProjectToDelete(null)}
          />
        </>
      )}
    </div>
  )
}
