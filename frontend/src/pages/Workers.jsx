import React, { useEffect, useState } from 'react'
import api from '../services/api'
import { Cpu, RefreshCw, Activity, Loader2 } from 'lucide-react'

const Workers = () => {
  const [workers, setWorkers] = useState([])
  const [loading, setLoading] = useState(true)

  const fetchWorkers = async () => {
    try {
      const res = await api.get('/workers')
      setWorkers(res.data)
    } catch (err) {
      console.error(err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchWorkers()
    const timer = setInterval(fetchWorkers, 4000)
    return () => clearInterval(timer)
  }, [])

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
          <h1 className="text-3xl font-bold tracking-tight text-white">Worker Service Nodes</h1>
          <p className="mt-1 text-sm text-slate-400">Monitor active daemon instances, concurrency utilization, and heartbeats</p>
        </div>
        <button
          onClick={fetchWorkers}
          className="flex items-center gap-2 rounded-lg bg-slate-800 px-4 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh
        </button>
      </div>

      {/* Workers list grid */}
      <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
        {workers.map((worker) => {
          const loadPercent = Math.min(
            100,
            Math.round((worker.current_concurrency / worker.max_concurrency) * 100)
          )
          
          return (
            <div key={worker.id} className="rounded-xl border border-slate-800 bg-slate-900/40 p-6 glass-panel flex flex-col justify-between">
              <div>
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-3">
                    <div className={`flex h-9 w-9 items-center justify-center rounded-lg ${
                      worker.status === 'active' ? 'bg-emerald-500/10 text-emerald-400' : 'bg-slate-800 text-slate-500'
                    }`}>
                      <Cpu className="h-5 w-5" />
                    </div>
                    <div>
                      <h3 className="font-semibold text-slate-200 text-sm truncate max-w-[200px]" title={worker.id}>
                        {worker.id}
                      </h3>
                      <p className="text-[10px] text-slate-500">Registered: {new Date(worker.registered_at).toLocaleDateString()}</p>
                    </div>
                  </div>
                  <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                    worker.status === 'active' ? 'bg-emerald-500/15 text-emerald-400' :
                    worker.status === 'shutting_down' ? 'bg-amber-500/15 text-amber-400' : 'bg-slate-800 text-slate-500'
                  }`}>
                    {worker.status}
                  </span>
                </div>

                {/* Concurrency utilization meter */}
                <div className="mt-6 space-y-2 border-t border-slate-800/40 pt-4">
                  <div className="flex justify-between text-xs text-slate-400">
                    <span>Concurrency Load:</span>
                    <span className="font-semibold text-slate-200">{worker.current_concurrency} / {worker.max_concurrency} threads</span>
                  </div>
                  
                  {/* Load progress bar */}
                  <div className="h-2 w-full rounded-full bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${
                        loadPercent > 80 ? 'bg-rose-500' :
                        loadPercent > 50 ? 'bg-amber-500' : 'bg-indigo-500'
                      }`}
                      style={{ width: `${loadPercent}%` }}
                    />
                  </div>
                </div>
              </div>

              {/* Heartbeat & Diagnostic info */}
              <div className="mt-6 flex items-center justify-between text-xs text-slate-400 border-t border-slate-800/40 pt-4">
                <span className="flex items-center gap-1">
                  <Activity className={`h-3 w-3 ${worker.status === 'active' ? 'text-emerald-400 animate-pulse' : 'text-slate-600'}`} />
                  Heartbeat
                </span>
                <span>{new Date(worker.last_heartbeat_at).toLocaleTimeString()}</span>
              </div>
            </div>
          )
        })}

        {workers.length === 0 && (
          <div className="col-span-full rounded-xl border border-slate-800 bg-slate-900/10 p-12 text-center text-slate-500">
            No worker nodes connected. Start a worker daemon process to begin executing jobs.
          </div>
        )}
      </div>
    </div>
  )
}

export default Workers
