import React, { useEffect, useState } from 'react'
import { useAuth } from '../contexts/AuthContext'
import api from '../services/api'
import { History, Terminal, X, Loader2, RefreshCw } from 'lucide-react'

const JobHistory = () => {
  const { currentProject } = useAuth()
  const [executions, setExecutions] = useState([])
  const [loading, setLoading] = useState(true)

  // Drawer states
  const [selectedExecution, setSelectedExecution] = useState(null)
  const [logs, setLogs] = useState([])
  const [logsLoading, setLogsLoading] = useState(false)

  const fetchExecutions = async () => {
    if (!currentProject) return
    try {
      // Query jobs in project first, then grab execution attempts
      const jobsRes = await api.get('/jobs')
      const activeJobs = jobsRes.data

      const allExecutions = []
      // Query execution records for recent jobs (parallel fetches)
      await Promise.all(
        activeJobs.slice(0, 30).map(async (job) => {
          try {
            const execRes = await api.get(`/jobs/${job.id}/executions`)
            allExecutions.push(...execRes.data)
          } catch (err) {
            console.error(err)
          }
        })
      )

      // Sort by start date desc
      allExecutions.sort((a, b) => new Date(b.started_at) - new Date(a.started_at))
      setExecutions(allExecutions)
    } catch (err) {
      console.error(err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchExecutions()
  }, [currentProject])

  useEffect(() => {
    if (!selectedExecution) {
      setLogs([])
      return
    }
    const fetchLogs = async () => {
      setLogsLoading(true)
      try {
        const res = await api.get(`/jobs/executions/${selectedExecution.id}/logs?limit=200`)
        setLogs(res.data)
      } catch (err) {
        console.error(err)
      } finally {
        setLogsLoading(false)
      }
    }
    fetchLogs()
  }, [selectedExecution])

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
          <h1 className="text-3xl font-bold tracking-tight text-white">Execution History</h1>
          <p className="mt-1 text-sm text-slate-400">Global audit trail showing worker tasks execution status, attempts, and durations</p>
        </div>
        <button
          onClick={fetchExecutions}
          className="flex items-center gap-2 rounded-lg bg-slate-800 px-4 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh
        </button>
      </div>

      <div className="rounded-xl border border-slate-800 bg-slate-900/40 p-6 glass-panel">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-800 text-xs font-semibold text-slate-400 uppercase tracking-wider">
                <th className="pb-3 pl-4">Execution ID</th>
                <th className="pb-3">Job ID</th>
                <th className="pb-3">Worker ID</th>
                <th className="pb-3">Attempt</th>
                <th className="pb-3">Status</th>
                <th className="pb-3">Duration</th>
                <th className="pb-3 pr-4 text-right">Started At</th>
              </tr>
            </thead>
            <tbody>
              {executions.map((exec) => {
                const start = new Date(exec.started_at)
                const end = exec.finished_at ? new Date(exec.finished_at) : null
                const duration = end ? `${((end - start) / 1000).toFixed(1)}s` : 'running'
                
                return (
                  <tr
                    key={exec.id}
                    onClick={() => setSelectedExecution(exec)}
                    className="border-b border-slate-850 hover:bg-indigo-600/5 cursor-pointer text-sm transition-colors"
                  >
                    <td className="py-3.5 pl-4 font-mono text-xs text-indigo-400">{exec.id.substring(0, 8)}...</td>
                    <td className="py-3.5 font-mono text-xs text-slate-300">{exec.job_id.substring(0, 8)}...</td>
                    <td className="py-3.5 text-xs text-slate-400">{exec.worker_id}</td>
                    <td className="py-3.5 font-medium text-slate-255">Attempt #{exec.attempt_number}</td>
                    <td className="py-3.5">
                      <span className={`inline-flex rounded-full px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${
                        exec.status === 'completed' ? 'bg-emerald-500/10 text-emerald-400' :
                        exec.status === 'running' ? 'bg-sky-500/10 text-sky-400' : 'bg-rose-500/10 text-rose-400'
                      }`}>
                        {exec.status}
                      </span>
                    </td>
                    <td className="py-3.5 text-xs text-slate-400 font-semibold">{duration}</td>
                    <td className="py-3.5 pr-4 text-right text-xs text-slate-500">{start.toLocaleString()}</td>
                  </tr>
                )
              })}

              {executions.length === 0 && (
                <tr>
                  <td colSpan="7" className="py-12 text-center text-sm text-slate-500">
                    No execution audits recorded in this project yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Log Console Drawer */}
      {selectedExecution && (
        <div className="fixed inset-y-0 right-0 z-40 flex w-[500px] flex-col border-l border-slate-800 bg-slate-900/95 shadow-2xl backdrop-blur-md transition-transform duration-300">
          <div className="flex items-center justify-between border-b border-slate-800 p-6">
            <div>
              <h3 className="font-bold text-white text-base">Execution Console Logs</h3>
              <p className="font-mono text-xs text-slate-500 mt-1">Run: {selectedExecution.id}</p>
            </div>
            <button
              onClick={() => setSelectedExecution(null)}
              className="rounded p-1 hover:bg-slate-800 text-slate-400 hover:text-white"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-6 flex flex-col gap-3">
            <div className="rounded-lg bg-black/95 p-4 border border-slate-850 h-[80vh] overflow-y-auto flex flex-col gap-1.5 font-mono text-[11px] leading-relaxed">
              <div className="flex items-center gap-1.5 text-xs text-slate-500 border-b border-slate-900 pb-2 mb-2">
                <Terminal className="h-3.5 w-3.5 text-indigo-400" />
                <span>Standard Output logs</span>
              </div>
              
              {logsLoading ? (
                <div className="flex h-full items-center justify-center">
                  <Loader2 className="h-5 w-5 animate-spin text-slate-500" />
                </div>
              ) : logs.length > 0 ? (
                logs.map((log) => (
                  <div key={log.id} className="select-text">
                    <span className="text-slate-600 mr-2">[{new Date(log.timestamp).toLocaleTimeString()}]</span>
                    <span className={`font-bold mr-1.5 ${
                      log.log_level === 'ERROR' ? 'text-rose-500' :
                      log.log_level === 'WARNING' ? 'text-amber-500' : 'text-emerald-500'
                    }`}>
                      [{log.log_level}]
                    </span>
                    <span className="text-slate-300">{log.message}</span>
                  </div>
                ))
              ) : (
                <span className="text-slate-600 text-xs italic">No logs generated for this execution attempt.</span>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default JobHistory
