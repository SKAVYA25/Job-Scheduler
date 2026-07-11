import React, { useEffect, useState } from 'react'
import { useAuth } from '../contexts/AuthContext'
import api from '../services/api'
import { Link } from 'react-router-dom'
import { ListOrdered, Plus, Pause, Play, Trash2, ArrowUpRight, Loader2 } from 'lucide-react'

const Queues = () => {
  const { currentProject } = useAuth()
  const [queues, setQueues] = useState([])
  const [policies, setPolicies] = useState([])
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)

  // Form State
  const [name, setName] = useState('')
  const [priority, setPriority] = useState('medium')
  const [concurrency, setConcurrency] = useState(10)
  const [policyId, setPolicyId] = useState('')
  const [showModal, setShowModal] = useState(false)

  const fetchQueues = async () => {
    if (!currentProject) return
    try {
      const res = await api.get(`/queues?project_id=${currentProject.id}`)
      setQueues(res.data)

      const polRes = await api.get('/queues/retry-policies')
      setPolicies(polRes.data)
    } catch (err) {
      console.error(err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchQueues()
  }, [currentProject])

  const handleCreate = async (e) => {
    e.preventDefault()
    setSubmitting(true)
    try {
      await api.post('/queues', {
        name,
        project_id: currentProject.id,
        priority,
        concurrency_limit: Number(concurrency),
        retry_policy_id: policyId || null
      })
      setName('')
      setPriority('medium')
      setConcurrency(10)
      setPolicyId('')
      setShowModal(false)
      fetchQueues()
    } catch (err) {
      console.error(err)
      alert("Failed to create queue.")
    } finally {
      setSubmitting(false)
    }
  }

  const toggleStatus = async (id, currentStatus) => {
    const action = currentStatus === 'active' ? 'pause' : 'resume'
    try {
      await api.post(`/queues/${id}/${action}`)
      fetchQueues()
    } catch (err) {
      console.error(err)
      alert(`Failed to ${action} queue.`)
    }
  }

  const handleDelete = async (id) => {
    if (!window.confirm("Are you sure you want to delete this queue? All jobs in this queue will also be deleted.")) {
      return
    }
    try {
      await api.delete(`/queues/${id}`)
      fetchQueues()
    } catch (err) {
      console.error(err)
      alert("Failed to delete queue.")
    }
  }

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-indigo-500" />
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-white">Job Queues</h1>
          <p className="mt-1 text-sm text-slate-400">Configure priorities, limits, and retry policies for worker nodes</p>
        </div>
        <button
          onClick={() => setShowModal(true)}
          className="flex items-center gap-2 rounded-lg bg-indigo-650 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-600"
        >
          <Plus className="h-4 w-4" />
          Create Queue
        </button>
      </div>

      {/* Queues grid */}
      <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
        {queues.map((q) => {
          const matchedPolicy = policies.find(p => p.id === q.retry_policy_id)
          return (
            <div key={q.id} className="rounded-xl border border-slate-800 bg-slate-900/40 p-6 glass-panel flex flex-col justify-between">
              <div>
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-3">
                    <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-800 text-slate-400">
                      <ListOrdered className="h-5 w-5" />
                    </div>
                    <div>
                      <h3 className="font-semibold text-slate-200">{q.name}</h3>
                      <p className="text-[10px] text-slate-500">ID: {q.id.substring(0, 8)}...</p>
                    </div>
                  </div>
                  <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold uppercase tracking-wider ${
                    q.status === 'active' 
                      ? 'bg-emerald-500/15 text-emerald-400' 
                      : 'bg-rose-500/15 text-rose-400'
                  }`}>
                    {q.status}
                  </span>
                </div>

                <div className="mt-6 space-y-2 border-t border-slate-800/40 pt-4">
                  <div className="flex justify-between text-sm">
                    <span className="text-slate-400">Priority:</span>
                    <span className="capitalize font-medium text-slate-200">{q.priority}</span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-slate-400">Concurrency Limit:</span>
                    <span className="font-medium text-slate-200">{q.concurrency_limit} active workers</span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-slate-400">Retry Policy:</span>
                    <span className="font-medium text-slate-200">{matchedPolicy?.name || 'Default (Fixed 3x)'}</span>
                  </div>
                </div>
              </div>

              <div className="mt-6 flex items-center justify-between gap-3 border-t border-slate-800/40 pt-4">
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => toggleStatus(q.id, q.status)}
                    className="flex items-center gap-1.5 rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700"
                    title={q.status === 'active' ? 'Pause Queue' : 'Resume Queue'}
                  >
                    {q.status === 'active' ? (
                      <>
                        <Pause className="h-3 w-3 text-rose-400" />
                        Pause
                      </>
                    ) : (
                      <>
                        <Play className="h-3 w-3 text-emerald-400" />
                        Resume
                      </>
                    )}
                  </button>
                  
                  <button
                    onClick={() => handleDelete(q.id)}
                    className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-800 hover:text-rose-500 transition-colors"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>

                <Link
                  to={`/queues/${q.id}`}
                  className="flex items-center gap-1 text-xs font-semibold text-indigo-400 hover:text-indigo-300 transition-colors"
                >
                  View Stats
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          )
        })}

        {queues.length === 0 && (
          <div className="col-span-full rounded-xl border border-slate-800 bg-slate-900/10 p-12 text-center text-slate-500">
            No queues defined. Click "Create Queue" to configure your first background queue.
          </div>
        )}
      </div>

      {/* Create Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-xl border border-slate-800 bg-slate-900 p-6 shadow-2xl">
            <h3 className="text-lg font-bold text-white mb-4">Create Job Queue</h3>
            <form onSubmit={handleCreate} className="space-y-4">
              <div>
                <label className="text-xs font-semibold text-slate-300">Queue Name</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. email-delivery-queue"
                  className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-sm text-white focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-semibold text-slate-300">Priority</label>
                  <select
                    value={priority}
                    onChange={(e) => setPriority(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-sm text-white focus:border-indigo-500 focus:outline-none"
                  >
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                  </select>
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-300">Concurrency Limit</label>
                  <input
                    type="number"
                    required
                    min="1"
                    value={concurrency}
                    onChange={(e) => setConcurrency(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-sm text-white focus:border-indigo-500 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-300">Retry Policy (Optional)</label>
                <select
                  value={policyId}
                  onChange={(e) => setPolicyId(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-sm text-white focus:border-indigo-500 focus:outline-none"
                >
                  <option value="">Default (3 Retries, Fixed Backoff)</option>
                  {policies.map(p => (
                    <option key={p.id} value={p.id}>{p.name} ({p.strategy})</option>
                  ))}
                </select>
              </div>

              <div className="mt-6 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="rounded-lg bg-slate-800 px-4 py-2 text-sm font-semibold text-slate-300 hover:bg-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
                >
                  {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Create Queue'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}

export default Queues
