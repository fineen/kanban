'use client'

import type { Project } from '../shared/types'
import { PencilIcon, PlusIcon, TrashIcon } from './icons'

interface SidebarProps {
  projects: Project[]
  currentProjectId: number | null
  onSelect(projectId: number): void
  onCreateRequest(): void
  onRenameRequest(project: Project): void
  onDeleteRequest(project: Project): void
}

export default function Sidebar({
  projects,
  currentProjectId,
  onSelect,
  onCreateRequest,
  onRenameRequest,
  onDeleteRequest,
}: SidebarProps) {
  return (
    <aside className="flex h-full w-60 shrink-0 flex-col border-r border-slate-200 bg-white">
      <div className="drag-region flex items-center gap-2.5 px-4 pb-4 pt-10">
        <img src="./logo.png" alt="任务看板" className="h-8 w-8 rounded-lg" draggable={false} />
        <span className="text-base font-semibold text-slate-900">任务看板</span>
      </div>

      <div className="flex-1 overflow-y-auto px-2 pb-2">
        <p className="px-2 pb-1.5 pt-2 text-xs font-medium tracking-wide text-slate-400">项目</p>
        {projects.length === 0 ? (
          <p className="px-2 py-3 text-sm text-slate-400">还没有项目</p>
        ) : (
          <ul className="space-y-0.5">
            {projects.map((project) => {
              const active = project.id === currentProjectId
              return (
                <li key={project.id}>
                  <div
                    className={`group flex items-center gap-0.5 rounded-lg py-1.5 pl-2.5 pr-1 text-sm ${
                      active ? 'bg-indigo-50 font-medium text-indigo-700' : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onSelect(project.id)}
                      className="min-w-0 flex-1 truncate py-0.5 text-left"
                      title={project.name}
                    >
                      {project.name}
                    </button>
                    <button
                      type="button"
                      onClick={() => onRenameRequest(project)}
                      aria-label="重命名项目"
                      title="重命名项目"
                      className="rounded p-1 text-slate-400 opacity-0 transition-opacity hover:bg-slate-200 hover:text-slate-700 group-hover:opacity-100"
                    >
                      <PencilIcon className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteRequest(project)}
                      aria-label="删除项目"
                      title="删除项目"
                      className="rounded p-1 text-slate-400 opacity-0 transition-opacity hover:bg-rose-100 hover:text-rose-600 group-hover:opacity-100"
                    >
                      <TrashIcon className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </div>

      <div className="border-t border-slate-100 p-3">
        <button
          type="button"
          onClick={onCreateRequest}
          className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-slate-300 px-3 py-2 text-sm text-slate-600 transition-colors hover:border-indigo-400 hover:bg-indigo-50 hover:text-indigo-700"
        >
          <PlusIcon className="h-4 w-4" />
          新建项目
        </button>
      </div>
    </aside>
  )
}
