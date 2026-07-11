import React, { useEffect, useState } from 'react'
import { useAuth } from '../contexts/AuthContext'
import api from '../services/api'
import { AlertTriangle, RefreshCw, RefreshCw as LoopIcon, Play, Loader2 } from 'lucide-react'

const DeadLetterQueue = () => {
  const { currentProject } = useAuth()
  const [dlqJobs, setDlqJobs] = useState([])
  const [loading, setLoading] = useState(true)
  const [retryingId, setRetryingId] = useState(null)
  const [bulkRetrying, setBulkRetrying] = useState(false)

  const fetchDLQ = async () => {
    if (!currentProject) return
    try {
      const res = await api.get('/jobs/dlq')
      setDlqJobs(res.data)
    } catch (err) {
      console.error(err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchDLQ()
  }, [currentProject])

  const handleRetry = async (jobId) => {
    setRetryingId(jobId)
    try {
      await api.post(`/jobs/${jobId}/retry`)
      alert("Job re-queued successfully!")
      fetchDLQ()
    } catch (err) {
      alert("Failed to retry job.")
    } finally {
      setRetryingId(null)
    }
  }

  const handleBulkRetry = async () => {
    if (dlqJobs.length === 0) return
    if (!window.confirm(`Are you sure you want to retry all ${dlqJobs.length} jobs currently in the DLQ?`)) return
    
    setBulkRetrying(true)
    try {
      for (const job of dlqJobs) {
        await api.post(`/jobs/${job.id}/retry`)
      }
      alert("All DLQ jobs successfully re-queued.")
      fetchDLQ()
    } catch (err) {
      console.error(err)
      alert("Error occurred during bulk retry.")
    } finally {
      setBulkRetrying(false)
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
          <h1 className="text-3xl font-bold tracking-tight text-white">Dead Letter Queue (DLQ)</h1>
          <p className="mt-1 text-sm text-slate-400">Manage permanent background execution failures and trigger manual overrides</p>
        </div>
        <div className="flex gap-3">
          <button
            onClick={fetchDLQ}
            className="flex items-center gap-2 rounded-lg bg-slate-800 px-4 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700"
          >
            <LoopIcon className="h-3.5 w-3.5" />
            Refresh
          </button>
          {dlqJobs.length > 0 && (
            <button
              onClick={handleBulkRetry}
              disabled={bulkRetrying}
              className="flex items-center gap-2 rounded-lg bg-indigo-650 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-600 disabled:opacity-50"
            >
              {bulkRetrying ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
              Retry All DLQ Jobs
            </button>
          )}
        </div>
      </div>

      <div className="rounded-xl border border-slate-800 bg-slate-900/40 p-6 glass-panel">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-800 text-xs font-semibold text-slate-400 G_tracking-wider uppercase">
                <th className="pb-3 pl-4">Job ID</th>
                <th className="pb-3">Task Name</th>
                <th className="pb-3">Failed At</th>
                <th className="pb-3">Error Context</th>
                <th className="pb-3 pr-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {dlqJobs.map((job) => (
                <tr key={job.id} className="border-b border-slate-850 hover:bg-rose-500/5 text-sm transition-colors">
                  <td className="py-4 pl-4 font-mono text-xs text-indigo-400 font-semibold">{job.id}</td>
                  <td className="py-4 font-medium text-slate-200">{job.payload?.task_name || 'custom_task'}</td>
                  <td className="py-4 text-xs text-slate-400">{new Date(job.updated_at).toLocaleString()}</td>
                  <td className="py-4 text-rose-400 max-w-[220px] truncate text-xs font-mono" title={job.payload?.error_message}>
                    {job.payload?.error_message || "Execution attempts exhausted."}
                  </td>
                  <td className="py-4 pr-4 text-right">
                    <button
                      onClick={() => handleRetry(job.id)}
                      disabled={retryingId === job.id}
                      className="inline-flex items-center gap-1.5 rounded bg-indigo-600/20 px-2.5 py-1 text-xs font-semibold text-indigo-400 hover:bg-indigo-600/30 transition-all disabled:opacity-50"
                    >
                      {retryingId === job.id ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <>
                          <Play className="h-3 w-3" />
                          Retry Now
                        </>
                      )}
                    </button>
                  </td>
                </tr>
              ))}

              {dlqJobs.length === 0 && (
                <tr>
                  <td colSpan="5" className="py-12 text-center text-sm text-slate-500">
                    <div className="flex flex-col items-center justify-center gap-2">
                      <AlertTriangle className="h-8 w-8 text-emerald-500" />
                      <span>Dead Letter Queue is clean. No permanently failed jobs.</span>
                    </div>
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

export default DeadLetterQueue
