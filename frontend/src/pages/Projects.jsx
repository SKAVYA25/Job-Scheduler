import React, { useState } from 'react'
import { useAuth } from '../contexts/AuthContext'
import api from '../services/api'
import { Folder, Trash2, Plus, Loader2 } from 'lucide-react'

const Projects = () => {
  const { projects, currentProject, selectProject, fetchProjects } = useAuth()
  const [newProjectName, setNewProjectName] = useState('')
  const [creating, setCreating] = useState(false)
  const [deletingId, setDeletingId] = useState(null)

  const handleCreate = async (e) => {
    e.preventDefault()
    if (!newProjectName.trim()) return
    setCreating(true)
    try {
      await api.post('/projects', { name: newProjectName })
      setNewProjectName('')
      await fetchProjects()
    } catch (err) {
      console.error(err)
      alert("Failed to create project")
    } finally {
      setCreating(false)
    }
  }

  const handleDelete = async (id) => {
    if (!window.confirm("Are you sure you want to delete this project? This will delete all queues, jobs, and executions associated with it.")) {
      return
    }
    setDeletingId(id)
    try {
      await api.delete(`/projects/${id}`)
      await fetchProjects()
    } catch (err) {
      console.error(err)
      alert("Failed to delete project")
    } finally {
      setDeletingId(null)
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-white">Project Workspaces</h1>
          <p className="mt-1 text-sm text-slate-400">Create and isolate your background queues across projects</p>
        </div>
      </div>

      <div className="grid gap-6 md:grid-cols-3">
        {/* Create new project card */}
        <div className="rounded-xl border border-dashed border-slate-700 bg-slate-900/10 p-6 flex flex-col justify-center">
          <h3 className="text-base font-semibold text-slate-200 mb-4 flex items-center gap-2">
            <Plus className="h-5 w-5 text-indigo-500" />
            Add Project Workspace
          </h3>
          <form onSubmit={handleCreate} className="space-y-3">
            <input
              type="text"
              required
              value={newProjectName}
              onChange={(e) => setNewProjectName(e.target.value)}
              placeholder="e.g. Production Billing"
              className="w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={creating}
              className="flex w-full items-center justify-center rounded-lg bg-indigo-600 py-2 text-sm font-semibold text-white hover:bg-indigo-500 disabled:bg-indigo-750"
            >
              {creating ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Create Workspace'}
            </button>
          </form>
        </div>

        {/* Existing projects list */}
        {projects.map((proj) => {
          const isActive = currentProject?.id === proj.id
          return (
            <div
              key={proj.id}
              onClick={() => selectProject(proj)}
              className={`cursor-pointer rounded-xl border p-6 transition-all ${
                isActive 
                  ? 'border-indigo-500 bg-indigo-600/5 shadow-md shadow-indigo-500/5' 
                  : 'border-slate-800 bg-slate-900/30 hover:border-slate-700'
              }`}
            >
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-3">
                  <div className={`flex h-10 w-10 items-center justify-center rounded-lg ${
                    isActive ? 'bg-indigo-600/20 text-indigo-400' : 'bg-slate-800 text-slate-400'
                  }`}>
                    <Folder className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="font-semibold text-slate-200">{proj.name}</h3>
                    <p className="text-[10px] text-slate-500 mt-0.5">ID: {proj.id.substring(0, 8)}...</p>
                  </div>
                </div>
                
                <button
                  onClick={(e) => {
                    e.stopPropagation() // Prevent selecting
                    handleDelete(proj.id)
                  }}
                  disabled={deletingId === proj.id}
                  className="rounded p-1 text-slate-500 hover:bg-slate-800 hover:text-rose-500 transition-colors"
                >
                  {deletingId === proj.id ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Trash2 className="h-4 w-4" />
                  )}
                </button>
              </div>

              <div className="mt-6 flex items-center justify-between text-xs text-slate-400 border-t border-slate-800/40 pt-4">
                <span>Created {new Date(proj.created_at).toLocaleDateString()}</span>
                {isActive && (
                  <span className="rounded bg-indigo-500/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-indigo-400">
                    Selected Workspace
                  </span>
                )}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

export default Projects
