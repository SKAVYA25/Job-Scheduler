import React, { useEffect, useState } from 'react'
import api from '../services/api'
import { Settings as SettingsIcon, Plus, Loader2 } from 'lucide-react'

const Settings = () => {
  const [policies, setPolicies] = useState([])
  const [loading, setLoading] = useState(true)

  // Policy Form State
  const [name, setName] = useState('')
  const [strategy, setStrategy] = useState('fixed')
  const [maxRetries, setMaxRetries] = useState(3)
  const [baseDelay, setBaseDelay] = useState(5)
  const [factor, setFactor] = useState(2.0)
  const [submitting, setSubmitting] = useState(false)

  const fetchPolicies = async () => {
    try {
      const res = await api.get('/queues/retry-policies')
      setPolicies(res.data)
    } catch (err) {
      console.error(err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchPolicies()
  }, [])

  const handleSubmit = async (e) => {
    e.preventDefault()
    setSubmitting(true)
    try {
      await api.post('/queues/retry-policies', {
        name,
        strategy,
        max_retries: Number(maxRetries),
        base_delay_seconds: Number(baseDelay),
        backoff_factor: Number(factor)
      })
      setName('')
      setStrategy('fixed')
      setMaxRetries(3)
      setBaseDelay(5)
      setFactor(2.0)
      fetchPolicies()
    } catch (err) {
      console.error(err)
      alert("Failed to create retry policy.")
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
    <div className="space-y-8">
      {/* Header */}
      <div>
        <h1 className="text-3xl font-bold tracking-tight text-white">Retry Settings</h1>
        <p className="mt-1 text-sm text-slate-400">Manage task failure handlers and retry backoff strategies</p>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        {/* Creation panel */}
        <div className="rounded-xl border border-slate-800 bg-slate-900/40 p-6 glass-panel">
          <h3 className="text-base font-semibold text-slate-200 mb-4 flex items-center gap-2">
            <Plus className="h-5 w-5 text-indigo-500" />
            Build Retry Policy
          </h3>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="text-xs font-semibold text-slate-300">Policy Name</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. exponential-backoff-policy"
                className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-sm text-white focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="text-xs font-semibold text-slate-300">Backoff Strategy</label>
                <select
                  value={strategy}
                  onChange={(e) => setStrategy(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-sm text-white focus:outline-none"
                >
                  <option value="fixed">Fixed Delay</option>
                  <option value="linear">Linear Backoff</option>
                  <option value="exponential">Exponential Backoff</option>
                </select>
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-300">Max Retries</label>
                <input
                  type="number"
                  required
                  min="1"
                  value={maxRetries}
                  onChange={(e) => setMaxRetries(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-sm text-white focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="text-xs font-semibold text-slate-300">Base Delay (Seconds)</label>
                <input
                  type="number"
                  required
                  min="1"
                  value={baseDelay}
                  onChange={(e) => setBaseDelay(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-sm text-white focus:outline-none"
                />
              </div>

              {strategy === 'exponential' && (
                <div>
                  <label className="text-xs font-semibold text-slate-300">Backoff Multiplier Factor</label>
                  <input
                    type="number"
                    step="0.1"
                    required
                    min="1"
                    value={factor}
                    onChange={(e) => setFactor(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-sm text-white focus:outline-none"
                  />
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="flex w-full items-center justify-center rounded-lg bg-indigo-600 py-2 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
            >
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Create Policy'}
            </button>
          </form>
        </div>

        {/* Policies catalog list */}
        <div className="rounded-xl border border-slate-800 bg-slate-900/40 p-6 glass-panel">
          <h3 className="text-base font-semibold text-slate-200 mb-4">Configured Policies Catalog</h3>
          <div className="space-y-4 max-h-[365px] overflow-y-auto pr-2">
            {policies.map((p) => (
              <div key={p.id} className="rounded-lg border border-slate-800 bg-slate-900/50 p-4">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-sm text-slate-200">{p.name}</span>
                  <span className="rounded bg-indigo-500/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-indigo-400">
                    {p.strategy}
                  </span>
                </div>
                <div className="mt-4 grid grid-cols-3 gap-2 text-xs text-slate-400 border-t border-slate-800/40 pt-3">
                  <div>
                    <p className="text-[10px] text-slate-500 uppercase tracking-wide">Max Retries</p>
                    <p className="mt-0.5 font-medium text-slate-350">{p.max_retries} attempts</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-slate-500 uppercase tracking-wide">Base Delay</p>
                    <p className="mt-0.5 font-medium text-slate-350">{p.base_delay_seconds}s</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-slate-500 uppercase tracking-wide">Factor</p>
                    <p className="mt-0.5 font-medium text-slate-350">{p.backoff_factor}x</p>
                  </div>
                </div>
              </div>
            ))}

            {policies.length === 0 && (
              <div className="text-center py-8 text-sm text-slate-500">
                No retry policies defined yet. Define one using the editor.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

export default Settings
