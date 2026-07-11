import React, { useEffect, useState } from 'react'
import { useAuth } from '../contexts/AuthContext'
import api from '../services/api'
import { 
  LineChart, 
  Line, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  Legend, 
  ResponsiveContainer 
} from 'recharts'
import { Cpu, Layers, PlayCircle, CheckCircle2, AlertTriangle, RefreshCw, List } from 'lucide-react'
import { Link } from 'react-router-dom'

const Dashboard = () => {
  const { currentProject } = useAuth()
  const [summary, setSummary] = useState(null)
  const [throughput, setThroughput] = useState([])
  const [queues, setQueues] = useState([])
  const [loading, setLoading] = useState(true)
  const [reaping, setReaping] = useState(false)

  const fetchData = async () => {
    if (!currentProject) {
      setLoading(false)
      return
    }
    try {
      const summaryRes = await api.get('/metrics/summary')
      setSummary(summaryRes.data)

      const tpRes = await api.get('/metrics/throughput?hours=24')
      setThroughput(tpRes.data)

      const queuesRes = await api.get(`/queues?project_id=${currentProject.id}`)
      setQueues(queuesRes.data)
    } catch (err) {
      console.error("Dashboard fetching failed:", err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchData()
    // Poll stats every 5 seconds for live dashboard updates
    const timer = setInterval(fetchData, 5000)
    return () => clearInterval(timer)
  }, [currentProject])

  const triggerReap = async () => {
    setReaping(true)
    try {
      const res = await api.post('/workers/reap')
      alert(`Reaped ${res.data.reaped_workers_count} dead workers and rescheduled ${res.data.rescheduled_jobs_count} running jobs.`)
      fetchData()
    } catch (err) {
      console.error(err)
      alert("Failed to reap workers.")
    } finally {
      setReaping(false)
    }
  }

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <RefreshCw className="h-8 w-8 animate-spin text-indigo-500" />
      </div>
    )
  }

  if (!currentProject) {
    return (
      <div className="rounded-xl border border-slate-800 bg-slate-900/30 p-12 text-center">
        <h2 className="text-xl font-semibold text-slate-200">No Projects Found</h2>
        <p className="text-slate-400 mt-2">Go to the Projects page and create a workspace to get started.</p>
        <Link
          to="/projects"
          className="mt-6 inline-flex items-center rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-500"
        >
          Create Project
        </Link>
      </div>
    )
  }

  const statCards = [
    { title: 'Active Workers', val: summary?.active_workers || 0, icon: Cpu, color: 'text-indigo-400', bg: 'bg-indigo-500/10' },
    { title: 'Pending Jobs', val: summary?.pending_jobs || 0, icon: Layers, color: 'text-amber-400', bg: 'bg-amber-500/10' },
    { title: 'Running Jobs', val: summary?.running_jobs || 0, icon: PlayCircle, color: 'text-sky-400', bg: 'bg-sky-500/10' },
    { title: 'Completed', val: summary?.completed_jobs || 0, icon: CheckCircle2, color: 'text-emerald-400', bg: 'bg-emerald-500/10' },
    { title: 'Dead Letter (DLQ)', val: summary?.dlq_count || 0, icon: AlertTriangle, color: 'text-rose-400', bg: 'bg-rose-500/10' },
  ]

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-white">Dashboard Overview</h1>
          <p className="mt-1 text-sm text-slate-400">
            Real-time throughput metrics for <strong>{currentProject.name}</strong>
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button
            onClick={triggerReap}
            disabled={reaping}
            className="flex items-center gap-2 rounded-lg bg-slate-800 px-4 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${reaping ? 'animate-spin' : ''}`} />
            Reap Crashed Nodes
          </button>
          <button
            onClick={fetchData}
            className="flex items-center gap-2 rounded-lg bg-indigo-650 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-600"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
        </div>
      </div>

      {/* Metrics Cards */}
      <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-5">
        {statCards.map((card, idx) => {
          const Icon = card.icon
          return (
            <div key={idx} className="rounded-xl border border-slate-800 bg-slate-900/40 p-6 glass-panel">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-400">{card.title}</span>
                <div className={`rounded-lg p-2 ${card.bg} ${card.color}`}>
                  <Icon className="h-4 w-4" />
                </div>
              </div>
              <p className="mt-4 text-3xl font-bold tracking-tight text-white">{card.val}</p>
            </div>
          )
        })}
      </div>

      {/* Charts Grid */}
      <div className="grid gap-6 md:grid-cols-3">
        {/* Throughput Chart */}
        <div className="md:col-span-2 rounded-xl border border-slate-800 bg-slate-900/40 p-6 glass-panel">
          <h3 className="text-base font-semibold text-slate-200 mb-6">Throughput History (Last 24 Hours)</h3>
          <div className="h-80 w-full">
            {throughput.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={throughput}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="time" stroke="#64748b" fontSize={11} />
                  <YAxis stroke="#64748b" fontSize={11} />
                  <Tooltip 
                    contentStyle={{ backgroundColor: '#0f172a', borderColor: '#1e293b', color: '#f1f5f9' }}
                    labelStyle={{ color: '#94a3b8' }}
                  />
                  <Legend verticalAlign="top" height={36} iconType="circle" />
                  <Line type="monotone" dataKey="completed" name="Completed" stroke="#10b981" strokeWidth={2} dot={false} />
                  <Line type="monotone" dataKey="failed" name="Failed" stroke="#ef4444" strokeWidth={2} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex h-full items-center justify-center text-sm text-slate-500">
                No recent throughput execution data.
              </div>
            )}
          </div>
        </div>

        {/* Queues list sidebar */}
        <div className="rounded-xl border border-slate-800 bg-slate-900/40 p-6 glass-panel">
          <h3 className="text-base font-semibold text-slate-200 mb-6">Active Queues Status</h3>
          <div className="space-y-4 max-h-[320px] overflow-y-auto pr-2">
            {queues.length > 0 ? (
              queues.map((q) => (
                <Link
                  key={q.id}
                  to={`/queues/${q.id}`}
                  className="block rounded-lg border border-slate-850 bg-slate-900/60 p-4 hover:border-slate-700 transition-colors"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-200 text-sm truncate max-w-[120px]">{q.name}</span>
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${
                      q.status === 'active' 
                        ? 'bg-emerald-500/15 text-emerald-400' 
                        : 'bg-rose-500/15 text-rose-400'
                    }`}>
                      {q.status}
                    </span>
                  </div>
                  <div className="mt-3 flex items-center justify-between text-xs text-slate-400">
                    <span className="capitalize">Priority: {q.priority}</span>
                    <span>Limit: {q.concurrency_limit} concurrent</span>
                  </div>
                </Link>
              ))
            ) : (
              <div className="text-center py-8 text-sm text-slate-500">
                No queues created in this project.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

export default Dashboard
