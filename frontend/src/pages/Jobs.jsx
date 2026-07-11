import React, { useEffect, useState } from 'react'
import { useAuth } from '../contexts/AuthContext'
import api from '../services/api'
import { Search, Loader2, X, Plus, Terminal, RefreshCw, AlertTriangle } from 'lucide-react'

const Jobs = () => {
  const { currentProject } = useAuth()
  const [jobs, setJobs] = useState([])
  const [queues, setQueues] = useState([])
  const [loading, setLoading] = useState(true)

  // Filters
  const [statusFilter, setStatusFilter] = useState('')
  const [typeFilter, setTypeFilter] = useState('')
  const [searchId, setSearchId] = useState('')

  // Selected Job Drawer State
  const [selectedJob, setSelectedJob] = useState(null)
  const [executions, setExecutions] = useState([])
  const [selectedExecution, setSelectedExecution] = useState(null)
  const [logs, setLogs] = useState([])
  const [logsLoading, setLogsLoading] = useState(false)

  // Manual Job Submit State
  const [showSubmitModal, setShowSubmitModal] = useState(false)
  const [targetQueueId, setTargetQueueId] = useState('')
  const [jobType, setJobType] = useState('immediate')
  const [payloadText, setPayloadText] = useState('{\n  "task_name": "send_welcome_email",\n  "email": "user@example.com"\n}')
  const [delaySec, setDelaySec] = useState('300')
  const [execAtTime, setExecAtTime] = useState('')
  const [cronExpression, setCronExpression] = useState('*/5 * * * *')
  const [timeoutSec, setTimeoutSec] = useState('120')
  const [submitting, setSubmitting] = useState(false)

  const fetchJobs = async () => {
    if (!currentProject) return
    try {
      let url = `/jobs?`
      if (statusFilter) url += `status=${statusFilter}&`
      if (typeFilter) url += `type=${typeFilter}&`
      const res = await api.get(url)
      
      let filtered = res.data
      if (searchId.trim()) {
        filtered = filtered.filter(j => j.id.toLowerCase().includes(searchId.trim().toLowerCase()))
      }
      setJobs(filtered)
    } catch (err) {
      console.error(err)
    } finally {
      setLoading(false)
    }
  }

  const fetchQueues = async () => {
    if (!currentProject) return
    try {
      const res = await api.get(`/queues?project_id=${currentProject.id}`)
      setQueues(res.data)
      if (res.data.length > 0) setTargetQueueId(res.data[0].id)
    } catch (err) {
      console.error(err)
    }
  }

  useEffect(() => {
    fetchJobs()
    fetchQueues()
  }, [currentProject, statusFilter, typeFilter, searchId])

  // Poll active executions/logs if drawer is open
  useEffect(() => {
    if (!selectedJob) return
    
    const fetchAttempts = async () => {
      try {
        const res = await api.get(`/jobs/${selectedJob.id}/executions`)
        setExecutions(res.data)
        if (res.data.length > 0 && !selectedExecution) {
          setSelectedExecution(res.data[0])
        }
      } catch (err) {
        console.error(err)
      }
    }
    
    fetchAttempts()
    const timer = setInterval(fetchAttempts, 3000)
    return () => clearInterval(timer)
  }, [selectedJob])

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

  const handleCancel = async (jobId) => {
    try {
      await api.post(`/jobs/${jobId}/cancel`)
      alert("Job cancelled successfully.")
      setSelectedJob(null)
      fetchJobs()
    } catch (err) {
      alert(err.response?.data?.detail || "Failed to cancel job")
    }
  }

  const handleRetry = async (jobId) => {
    try {
      await api.post(`/jobs/${jobId}/retry`)
      alert("Immediate retry enqueued.")
      setSelectedJob(null)
      fetchJobs()
    } catch (err) {
      alert(err.response?.data?.detail || "Failed to retry job")
    }
  }

  const handleManualSubmit = async (e) => {
    e.preventDefault()
    setSubmitting(true)
    try {
      let parsedPayload = {}
      try {
        parsedPayload = JSON.parse(payloadText)
      } catch (jsonErr) {
        alert("Payload must be valid JSON format.")
        setSubmitting(false)
        return
      }

      await api.post('/jobs', {
        queue_id: targetQueueId,
        type: jobType,
        payload: parsedPayload,
        delay_seconds: jobType === 'delayed' ? Number(delaySec) : null,
        execute_at: jobType === 'scheduled' ? new Date(execAtTime).toISOString() : null,
        cron_expression: jobType === 'recurring' ? cronExpression : null,
        timeout_seconds: Number(timeoutSec)
      })

      setShowSubmitModal(false)
      fetchJobs()
    } catch (err) {
      console.error(err)
      alert(err.response?.data?.detail || "Failed to submit job")
    } finally {
      setSubmitting(false)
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
    <div className="relative space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-white">Job Explorer</h1>
          <p className="mt-1 text-sm text-slate-400">Search, cancel, retry, and view execution log traces of jobs</p>
        </div>
        <button
          onClick={() => setShowSubmitModal(true)}
          className="flex items-center gap-2 rounded-lg bg-indigo-650 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-600"
        >
          <Plus className="h-4 w-4" />
          Submit Job
        </button>
      </div>

      {/* Filter Options */}
      <div className="grid gap-4 md:grid-cols-4 rounded-xl border border-slate-800 bg-slate-900/30 p-4">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
          <input
            type="text"
            value={searchId}
            onChange={(e) => setSearchId(e.target.value)}
            placeholder="Search by Job ID..."
            className="w-full rounded-lg border border-slate-700 bg-slate-800 py-2 pl-10 pr-4 text-xs text-white focus:border-indigo-500 focus:outline-none"
          />
        </div>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs text-white focus:border-indigo-500 focus:outline-none"
        >
          <option value="">All Statuses</option>
          <option value="queued">Queued</option>
          <option value="scheduled">Scheduled</option>
          <option value="running">Running</option>
          <option value="completed">Completed</option>
          <option value="failed">Failed</option>
          <option value="dlq">DLQ</option>
          <option value="cancelled">Cancelled</option>
        </select>

        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs text-white focus:border-indigo-500 focus:outline-none"
        >
          <option value="">All Types</option>
          <option value="immediate">Immediate</option>
          <option value="delayed">Delayed</option>
          <option value="scheduled">Scheduled</option>
          <option value="recurring">Recurring</option>
        </select>

        <button
          onClick={fetchJobs}
          className="flex items-center justify-center gap-2 rounded-lg bg-slate-800 text-xs font-semibold text-slate-200 hover:bg-slate-700"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Sync
        </button>
      </div>

      {/* Main Table */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/40 p-6 glass-panel">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-800 text-xs font-semibold text-slate-400 uppercase tracking-wider">
                <th className="pb-3 pl-4">Job ID</th>
                <th className="pb-3">Type</th>
                <th className="pb-3">Status</th>
                <th className="pb-3">Task Name</th>
                <th className="pb-3">Execution Time</th>
                <th className="pb-3 pr-4 text-right">Created</th>
              </tr>
            </thead>
            <tbody>
              {jobs.map((job) => (
                <tr
                  key={job.id}
                  onClick={() => {
                    setSelectedJob(job)
                    setExecutions([])
                    setSelectedExecution(null)
                  }}
                  className="border-b border-slate-850 hover:bg-indigo-600/5 cursor-pointer text-sm transition-colors"
                >
                  <td className="py-3.5 pl-4 font-mono text-xs text-indigo-400 font-semibold">{job.id}</td>
                  <td className="py-3.5 capitalize font-medium text-slate-200">{job.type}</td>
                  <td className="py-3.5">
                    <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold uppercase tracking-wider ${
                      job.status === 'completed' ? 'bg-emerald-500/10 text-emerald-400' :
                      job.status === 'running' ? 'bg-sky-500/10 text-sky-400' :
                      job.status === 'dlq' ? 'bg-rose-500/15 text-rose-400' :
                      job.status === 'cancelled' ? 'bg-slate-800 text-slate-500' :
                      'bg-amber-500/10 text-amber-400'
                    }`}>
                      {job.status}
                    </span>
                  </td>
                  <td className="py-3.5 font-medium text-slate-300">{job.payload?.task_name || 'custom_task'}</td>
                  <td className="py-3.5 text-slate-400 text-xs">{new Date(job.execute_at).toLocaleString()}</td>
                  <td className="py-3.5 pr-4 text-right text-xs text-slate-500">
                    {new Date(job.created_at).toLocaleString()}
                  </td>
                </tr>
              ))}

              {jobs.length === 0 && (
                <tr>
                  <td colSpan="6" className="py-12 text-center text-sm text-slate-500">
                    No jobs matching your filter workspace. Try adjusting criteria.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Right Drawer details panel */}
      {selectedJob && (
        <div className="fixed inset-y-0 right-0 z-40 flex w-[550px] flex-col border-l border-slate-800 bg-slate-900/95 shadow-2xl backdrop-blur-md transition-transform duration-300">
          <div className="flex items-center justify-between border-b border-slate-800 p-6">
            <div>
              <h3 className="font-bold text-white text-base">Job Inspection</h3>
              <p className="font-mono text-xs text-slate-500 mt-1">{selectedJob.id}</p>
            </div>
            <button
              onClick={() => setSelectedJob(null)}
              className="rounded p-1 hover:bg-slate-800 text-slate-400 hover:text-white"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-6 space-y-6">
            {/* Meta tags & Action Buttons */}
            <div className="flex items-center justify-between rounded-lg bg-slate-800 p-4 border border-slate-800">
              <div>
                <span className="text-[10px] uppercase font-bold text-slate-500">Status</span>
                <p className="mt-1 text-sm font-semibold uppercase tracking-wider text-indigo-400">{selectedJob.status}</p>
              </div>
              <div className="flex gap-2">
                {['queued', 'scheduled'].includes(selectedJob.status) && (
                  <button
                    onClick={() => handleCancel(selectedJob.id)}
                    className="rounded bg-rose-500/10 px-3 py-1.5 text-xs font-semibold text-rose-400 hover:bg-rose-500/20"
                  >
                    Cancel Job
                  </button>
                )}
                {['failed', 'dlq', 'cancelled'].includes(selectedJob.status) && (
                  <button
                    onClick={() => handleRetry(selectedJob.id)}
                    className="rounded bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500"
                  >
                    Retry Job
                  </button>
                )}
              </div>
            </div>

            {/* JSON Payload Display */}
            <div>
              <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider block mb-2">Job Payload (JSON)</span>
              <pre className="rounded-lg bg-slate-950 p-4 overflow-x-auto text-xs text-emerald-400 border border-slate-800">
                {JSON.stringify(selectedJob.payload, null, 2)}
              </pre>
            </div>

            {/* Run attempts timelines */}
            <div>
              <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider block mb-3">Attempt Timeline logs</span>
              {executions.length > 0 ? (
                <div className="space-y-4">
                  {/* Tabs */}
                  <div className="flex gap-2 border-b border-slate-800 pb-2">
                    {executions.map((exec) => (
                      <button
                        key={exec.id}
                        onClick={() => setSelectedExecution(exec)}
                        className={`px-3 py-1 text-xs rounded font-medium ${
                          selectedExecution?.id === exec.id 
                            ? 'bg-indigo-600 text-white' 
                            : 'bg-slate-800 text-slate-400 hover:bg-slate-700'
                        }`}
                      >
                        Run #{exec.attempt_number}
                      </button>
                    ))}
                  </div>

                  {/* Execution Details & Terminal logs */}
                  {selectedExecution && (
                    <div className="space-y-3">
                      <div className="flex justify-between text-xs text-slate-400">
                        <span>Worker: {selectedExecution.worker_id}</span>
                        <span>Started: {new Date(selectedExecution.started_at).toLocaleTimeString()}</span>
                      </div>
                      
                      {/* Log Console Terminal */}
                      <div className="rounded-lg bg-black/90 p-4 border border-slate-850 h-56 overflow-y-auto flex flex-col gap-1.5">
                        <div className="flex items-center gap-1.5 text-xs text-slate-500 border-b border-slate-900 pb-2 mb-1">
                          <Terminal className="h-3.5 w-3.5 text-indigo-400" />
                          <span>Console Log Trace</span>
                        </div>
                        
                        {logsLoading ? (
                          <div className="flex h-full items-center justify-center">
                            <Loader2 className="h-5 w-5 animate-spin text-slate-500" />
                          </div>
                        ) : logs.length > 0 ? (
                          logs.map((log) => (
                            <div key={log.id} className="font-mono text-[11px] leading-relaxed select-text">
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
                          <span className="text-slate-600 text-xs italic">No console logs recorded for this attempt.</span>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="text-sm text-slate-500 bg-slate-900 border border-slate-800 p-4 rounded-lg">
                  No execution runs found. Job is currently waiting in queue.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Manual Submit Modal */}
      {showSubmitModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-xl border border-slate-800 bg-slate-900 p-6 shadow-2xl overflow-y-auto max-h-[90vh]">
            <h3 className="text-lg font-bold text-white mb-4">Manual Submit Background Job</h3>
            <form onSubmit={handleManualSubmit} className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-semibold text-slate-300">Target Queue</label>
                  <select
                    value={targetQueueId}
                    onChange={(e) => setTargetQueueId(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs text-white focus:outline-none"
                  >
                    {queues.map(q => (
                      <option key={q.id} value={q.id}>{q.name}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-300">Job Type</label>
                  <select
                    value={jobType}
                    onChange={(e) => setJobType(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs text-white focus:outline-none"
                  >
                    <option value="immediate">Immediate</option>
                    <option value="delayed">Delayed</option>
                    <option value="scheduled">Scheduled</option>
                    <option value="recurring">Recurring (Cron)</option>
                  </select>
                </div>
              </div>

              {/* Conditional parameters based on job type */}
              {jobType === 'delayed' && (
                <div>
                  <label className="text-xs font-semibold text-slate-300">Delay Duration (Seconds)</label>
                  <input
                    type="number"
                    required
                    value={delaySec}
                    onChange={(e) => setDelaySec(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs text-white focus:outline-none"
                  />
                </div>
              )}

              {jobType === 'scheduled' && (
                <div>
                  <label className="text-xs font-semibold text-slate-300">Execution Timestamp</label>
                  <input
                    type="datetime-local"
                    required
                    value={execAtTime}
                    onChange={(e) => setExecAtTime(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs text-white focus:outline-none"
                  />
                </div>
              )}

              {jobType === 'recurring' && (
                <div>
                  <label className="text-xs font-semibold text-slate-300">Cron Pattern Expression</label>
                  <input
                    type="text"
                    required
                    value={cronExpression}
                    onChange={(e) => setCronExpression(e.target.value)}
                    placeholder="*/5 * * * *"
                    className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs text-white focus:outline-none"
                  />
                </div>
              )}

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-semibold text-slate-300">Execution Timeout (Seconds)</label>
                  <input
                    type="number"
                    required
                    value={timeoutSec}
                    onChange={(e) => setTimeoutSec(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs text-white focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-300">JSON Payload</label>
                <textarea
                  rows="4"
                  required
                  value={payloadText}
                  onChange={(e) => setPayloadText(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-800 p-3 font-mono text-xs text-emerald-400 focus:outline-none"
                />
              </div>

              <div className="mt-6 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setShowSubmitModal(false)}
                  className="rounded-lg bg-slate-800 px-4 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex items-center gap-2 rounded-lg bg-indigo-650 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-600 disabled:opacity-50"
                >
                  {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Enqueue Background Job'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}

export default Jobs
