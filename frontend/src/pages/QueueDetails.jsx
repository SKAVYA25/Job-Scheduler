import React, { useEffect, useState } from 'react'
import { useParams, Link } from 'react-router-dom'
import api from '../services/api'
import { 
  PlayCircle, 
  CheckCircle2, 
  AlertTriangle, 
  Layers, 
  Clock, 
  Activity, 
  ArrowLeft, 
  Pause, 
  Play, 
  Loader2 
} from 'lucide-react'

const QueueDetails = () => {
  const { id } = useParams()
  const [queue, setQueue] = useState(null)
  const [stats, setStats] = useState(null)
  const [jobs, setJobs] = useState([])
  const [loading, setLoading] = useState(true)

  const fetchData = async () => {
    try {
      // Get stats
      const statsRes = await api.get(`/queues/${id}/statistics`)
      setStats(statsRes.data)

      // Get queue details from general listing
      const queuesRes = await api.get(`/queues`)
      const match = queuesRes.data.find(q => q.id === id)
      setQueue(match)

      // Get jobs in queue
      const jobsRes = await api.get(`/jobs?queue_id=${id}&limit=10`)
      setJobs(jobsRes.data)
    } catch (err) {
      console.error(err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchData()
    const timer = setInterval(fetchData, 4000)
    return () => clearInterval(timer)
  }, [id])

  const toggleStatus = async () => {
    if (!queue) return
    const action = queue.status === 'active' ? 'pause' : 'resume'
    try {
      await api.post(`/queues/${id}/${action}`)
      fetchData()
    } catch (err) {
      console.error(err)
      alert(`Failed to ${action} queue.`)
    }
  }

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-indigo-500" />
      </div>
    )
  }

  if (!queue) {
    return (
      <div className="text-center py-12">
        <p className="text-rose-400">Queue not found or access denied.</p>
        <Link to="/queues" className="mt-4 inline-flex items-center gap-2 text-indigo-400">
          <ArrowLeft className="h-4 w-4" /> Back to Queues
        </Link>
      </div>
    )
  }

  const statBoxes = [
    { title: 'Pending Jobs', val: stats?.pending_jobs || 0, icon: Layers, color: 'text-amber-400', bg: 'bg-amber-500/10' },
    { title: 'Running Jobs', val: stats?.running_jobs || 0, icon: PlayCircle, color: 'text-sky-400', bg: 'bg-sky-500/10' },
    { title: 'Completed', val: stats?.completed_jobs || 0, icon: CheckCircle2, color: 'text-emerald-400', bg: 'bg-emerald-500/10' },
    { title: 'Failed', val: stats?.failed_jobs || 0, icon: AlertTriangle, color: 'text-rose-400', bg: 'bg-rose-500/10' },
    { title: 'Retries', val: stats?.retry_count || 0, icon: Activity, color: 'text-indigo-400', bg: 'bg-indigo-500/10' },
    { title: 'DLQ Count', val: stats?.dlq_count || 0, icon: AlertTriangle, color: 'text-rose-500', bg: 'bg-rose-500/20' },
  ]

  return (
    <div className="space-y-8">
      {/* Navigation & Header */}
      <div className="flex items-center justify-between">
        <div className="space-y-1">
          <Link to="/queues" className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-400 hover:text-slate-200">
            <ArrowLeft className="h-3.5 w-3.5" /> Back to Queues
          </Link>
          <div className="flex items-center gap-3">
            <h1 className="text-3xl font-bold tracking-tight text-white">{queue.name}</h1>
            <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold uppercase tracking-wider ${
              queue.status === 'active' 
                ? 'bg-emerald-500/15 text-emerald-400' 
                : 'bg-rose-500/15 text-rose-400'
            }`}>
              {queue.status}
            </span>
          </div>
        </div>

        <button
          onClick={toggleStatus}
          className={`flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold text-white transition-colors ${
            queue.status === 'active' ? 'bg-rose-650 hover:bg-rose-600' : 'bg-emerald-650 hover:bg-emerald-600'
          }`}
        >
          {queue.status === 'active' ? (
            <>
              <Pause className="h-4 w-4" /> Pause Queue
            </>
          ) : (
            <>
              <Play className="h-4 w-4" /> Resume Queue
            </>
          )}
        </button>
      </div>

      {/* Numerical Stats */}
      <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-6">
        {statBoxes.map((box, idx) => {
          const Icon = box.icon
          return (
            <div key={idx} className="rounded-xl border border-slate-800 bg-slate-900/40 p-4 glass-panel">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-400">{box.title}</span>
                <div className={`rounded-lg p-1.5 ${box.bg} ${box.color}`}>
                  <Icon className="h-3.5 w-3.5" />
                </div>
              </div>
              <p className="mt-3 text-2xl font-bold text-white">{box.val}</p>
            </div>
          )
        })}
      </div>

      {/* Latency & Duration Metrics */}
      <div className="grid gap-6 md:grid-cols-2">
        <div className="rounded-xl border border-slate-800 bg-slate-900/40 p-6 glass-panel flex items-center gap-4">
          <div className="rounded-xl bg-indigo-500/10 p-3 text-indigo-400">
            <Clock className="h-8 w-8" />
          </div>
          <div>
            <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Average Execution Time</p>
            <p className="mt-1 text-3xl font-bold text-white">{stats?.average_execution_time_seconds || 0}s</p>
            <p className="mt-0.5 text-xs text-slate-500">Duration spent processing in worker threads</p>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/40 p-6 glass-panel flex items-center gap-4">
          <div className="rounded-xl bg-amber-500/10 p-3 text-amber-400">
            <Clock className="h-8 w-8" />
          </div>
          <div>
            <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Average Wait Time</p>
            <p className="mt-1 text-3xl font-bold text-white">{stats?.average_wait_time_seconds || 0}s</p>
            <p className="mt-0.5 text-xs text-slate-500">Duration spent sitting queued before workers claimed</p>
          </div>
        </div>
      </div>

      {/* Queue Job List */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/40 p-6 glass-panel">
        <h3 className="text-base font-semibold text-slate-200 mb-4">Queue Activity Explorer (Recent 10 Jobs)</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-800 text-xs font-semibold text-slate-400 uppercase tracking-wider">
                <th className="pb-3 pl-4">Job ID</th>
                <th className="pb-3">Type</th>
                <th className="pb-3">Status</th>
                <th className="pb-3">Task Name</th>
                <th className="pb-3 pr-4 text-right">Created At</th>
              </tr>
            </thead>
            <tbody>
              {jobs.map((job) => (
                <tr key={job.id} className="border-b border-slate-850 hover:bg-slate-800/10 text-sm">
                  <td className="py-3.5 pl-4 font-mono text-xs text-indigo-400">
                    <Link to="/jobs" className="hover:underline">{job.id.substring(0, 8)}...</Link>
                  </td>
                  <td className="py-3.5 capitalize font-medium text-slate-200">{job.type}</td>
                  <td className="py-3.5">
                    <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                      job.status === 'completed' ? 'bg-emerald-500/10 text-emerald-400' :
                      job.status === 'running' ? 'bg-sky-500/10 text-sky-400' :
                      job.status === 'dlq' ? 'bg-rose-500/10 text-rose-400' :
                      'bg-slate-800 text-slate-400'
                    }`}>
                      {job.status}
                    </span>
                  </td>
                  <td className="py-3.5 text-slate-300">{job.payload?.task_name || 'Generic Task'}</td>
                  <td className="py-3.5 pr-4 text-right text-xs text-slate-500">
                    {new Date(job.created_at).toLocaleString()}
                  </td>
                </tr>
              ))}

              {jobs.length === 0 && (
                <tr>
                  <td colSpan="5" className="py-8 text-center text-sm text-slate-500">
                    No active or historical jobs found in this queue.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}

export default QueueDetails
