'use client'

import { useEffect, useState } from 'react'
import PageHeader from '@/components/PageHeader'
import { CalendarClock, CheckCircle2, AlertTriangle, Clock } from 'lucide-react'
import {
  fetchDeadlines,
  fetchCases,
  insertDeadline,
  updateDeadlineStatus,
  deleteDeadline,
  type Deadline,
  type Case,
} from '@/lib/supabase/client'
import { useUserRole } from '@/lib/hooks'

const PRIORITIES = ['low', 'normal', 'high', 'urgent']

const priorityColors: Record<string, string> = {
  low:    'bg-slate-100 text-slate-500',
  normal: 'bg-blue-100 text-blue-600',
  high:   'bg-amber-100 text-amber-700',
  urgent: 'bg-red-100 text-red-700',
}

// Parse YYYY-MM-DD as local midnight so timezone doesn't shift the day
function parseLocalDate(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number)
  return new Date(y, m - 1, d)
}

function getDaysLeft(dueDateStr: string): number {
  const due = parseLocalDate(dueDateStr)
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  return Math.round((due.getTime() - today.getTime()) / (1000 * 60 * 60 * 24))
}

function formatDate(dateStr: string): string {
  return parseLocalDate(dateStr).toLocaleDateString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric',
  })
}

function TimeLeftBadge({ days }: { days: number }) {
  if (days < 0)  return <span className="flex items-center gap-1 text-red-600 text-xs font-semibold"><AlertTriangle size={13} /> Overdue</span>
  if (days === 0) return <span className="flex items-center gap-1 text-red-600 text-xs font-semibold"><Clock size={13} /> Today</span>
  if (days <= 2)  return <span className="flex items-center gap-1 text-red-500 text-xs font-semibold"><Clock size={13} /> {days}d left</span>
  if (days <= 7)  return <span className="text-amber-600 text-xs font-medium">{days}d left</span>
  return <span className="text-slate-500 text-xs">{days}d left</span>
}

const selectClass =
  'rounded-lg border border-slate-200 bg-white py-2 px-3 text-sm text-slate-800 focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-100'

export default function DeadlinesPage() {
  const role = useUserRole()
  const canEdit = role === 'admin' || role === 'staff'

  const [deadlines, setDeadlines] = useState<Deadline[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // Cases dropdown
  const [cases, setCases] = useState<Case[]>([])
  const [caseId, setCaseId] = useState('')

  // Form
  const [title, setTitle] = useState('')
  const [dueDate, setDueDate] = useState('')
  const [priority, setPriority] = useState('normal')
  const [submitting, setSubmitting] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  useEffect(() => {
    if (cases.length > 0 && !caseId) setCaseId(cases[0].id)
  }, [cases, caseId])

  async function loadData() {
    setLoading(true)
    setError(null)
    const [casesResult, deadlinesResult] = await Promise.all([
      fetchCases(),
      fetchDeadlines(),
    ])
    if (casesResult.error) setError(casesResult.error)
    else setCases(casesResult.data ?? [])
    if (deadlinesResult.error) setError(deadlinesResult.error)
    else setDeadlines(deadlinesResult.data ?? [])
    setLoading(false)
  }

  useEffect(() => { loadData() }, [])

  // --- Add ---
  async function handleAdd(e: React.FormEvent) {
    e.preventDefault()
    setFormError(null)
    setSubmitting(true)
    const { error } = await insertDeadline({
      case_id: caseId,
      title: title.trim(),
      due_date: dueDate,
      priority,
    })
    if (error) setFormError(error)
    else { setTitle(''); setDueDate(''); setPriority('normal'); await loadData() }
    setSubmitting(false)
  }

  // --- Status toggles ---
  async function handleMarkDone(id: string) {
    const { error } = await updateDeadlineStatus(id, 'completed')
    if (error) alert('Error: ' + error)
    else await loadData()
  }

  async function handleReopen(id: string) {
    const { error } = await updateDeadlineStatus(id, 'pending')
    if (error) alert('Error: ' + error)
    else await loadData()
  }

  // --- Delete ---
  async function handleDelete(id: string, deadlineTitle: string) {
    if (!window.confirm(`Delete "${deadlineTitle}"? This cannot be undone.`)) return
    const { error } = await deleteDeadline(id)
    if (error) alert('Failed to delete: ' + error)
    else await loadData()
  }

  // Split and sort client-side
  const pending = deadlines
    .filter((d) => d.status === 'pending')
    .sort((a, b) => a.due_date.localeCompare(b.due_date))

  const completed = deadlines.filter((d) => d.status === 'completed')
  const dueSoon = pending.filter((d) => getDaysLeft(d.due_date) <= 2).length

  return (
    <div>
      <PageHeader
        title="Deadlines"
        description="Track all case deadlines and important dates."
      />

      {/* Add Deadline Form — admin/staff only */}
      {canEdit && <form
        onSubmit={handleAdd}
        className="mb-6 rounded-xl bg-white border border-slate-200 shadow-xs p-4 flex flex-col gap-3"
      >
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="sm:w-64">
            <label className="block text-xs font-medium text-slate-600 mb-1">Case</label>
            <select
              value={caseId}
              onChange={(e) => setCaseId(e.target.value)}
              required
              className={`w-full ${selectClass}`}
            >
              {cases.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}{c.companies?.name ? ` (${c.companies.name})` : ''}
                </option>
              ))}
            </select>
          </div>
          <div className="flex-1">
            <label className="block text-xs font-medium text-slate-600 mb-1">Deadline title</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Submit BIR registration documents"
              required
              className={`w-full ${selectClass}`}
            />
          </div>
        </div>
        <div className="flex flex-col sm:flex-row gap-3 sm:items-end">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Due date</label>
            <input
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              required
              className={selectClass}
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Priority</label>
            <select value={priority} onChange={(e) => setPriority(e.target.value)} className={selectClass}>
              {PRIORITIES.map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
          </div>
          <button
            type="submit"
            disabled={submitting || !title.trim() || !dueDate || !caseId}
            className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {submitting ? 'Adding…' : 'Add Deadline'}
          </button>
        </div>
      </form>}

      {canEdit && formError && (
        <div className="mb-4 rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-600">
          Failed to add deadline: {formError}
        </div>
      )}

      {loading && (
        <div className="rounded-xl bg-white border border-slate-200 shadow-xs px-6 py-12 text-center text-sm text-slate-400">
          Loading deadlines…
        </div>
      )}

      {!loading && error && (
        <div className="rounded-xl bg-red-50 border border-red-200 px-6 py-12 text-center text-sm text-red-600">
          Something went wrong: {error}
        </div>
      )}

      {!loading && !error && (
        <>
          {/* Summary cards */}
          <div className="grid grid-cols-3 gap-4 mb-6">
            <div className="rounded-xl bg-white border border-slate-200 p-4 shadow-xs">
              <p className="text-xs text-slate-500 font-medium">Total Pending</p>
              <p className="text-2xl font-bold text-slate-900 mt-1">{pending.length}</p>
            </div>
            <div className="rounded-xl bg-red-50 border border-red-200 p-4 shadow-xs">
              <p className="text-xs text-red-600 font-medium">Due within 48h</p>
              <p className="text-2xl font-bold text-red-700 mt-1">{dueSoon}</p>
            </div>
            <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-4 shadow-xs">
              <p className="text-xs text-emerald-600 font-medium">Completed</p>
              <p className="text-2xl font-bold text-emerald-700 mt-1">{completed.length}</p>
            </div>
          </div>

          {/* Upcoming */}
          <div className="rounded-xl bg-white border border-slate-200 shadow-xs mb-4">
            <div className="flex items-center gap-2 px-6 py-4 border-b border-slate-200">
              <CalendarClock size={16} className="text-slate-400" />
              <h2 className="text-base font-semibold text-slate-900">Upcoming</h2>
              {pending.length === 0 && (
                <span className="text-xs text-slate-400 ml-1">— all clear</span>
              )}
            </div>
            {pending.length > 0 && (
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-100">
                    <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Deadline</th>
                    <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Case</th>
                    <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Company</th>
                    <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Due date</th>
                    <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Time left</th>
                    <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Priority</th>
                    <th className="px-6 py-3" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-50">
                  {pending.map((d) => {
                    const days = getDaysLeft(d.due_date)
                    return (
                      <tr
                        key={d.id}
                        className={`transition-colors ${days <= 2 ? 'bg-red-50/40 hover:bg-red-50/70' : 'hover:bg-slate-50'}`}
                      >
                        <td className="px-6 py-3.5 font-medium text-slate-800">{d.title}</td>
                        <td className="px-6 py-3.5 text-slate-500">{d.cases?.title ?? '—'}</td>
                        <td className="px-6 py-3.5 text-slate-400">{d.cases?.companies?.name ?? '—'}</td>
                        <td className="px-6 py-3.5 text-slate-600 whitespace-nowrap">{formatDate(d.due_date)}</td>
                        <td className="px-6 py-3.5 whitespace-nowrap"><TimeLeftBadge days={days} /></td>
                        <td className="px-6 py-3.5">
                          <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium capitalize ${priorityColors[d.priority] ?? 'bg-slate-100 text-slate-500'}`}>
                            {d.priority}
                          </span>
                        </td>
                        <td className="px-6 py-3.5">
                          {canEdit && (
                            <div className="flex items-center justify-end gap-3">
                              <button
                                onClick={() => handleMarkDone(d.id)}
                                className="text-xs text-emerald-600 hover:text-emerald-700 font-medium"
                              >
                                Mark done
                              </button>
                              <button
                                onClick={() => handleDelete(d.id, d.title)}
                                className="text-xs text-red-400 hover:text-red-600 font-medium"
                              >
                                Delete
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            )}
          </div>

          {/* Completed */}
          <div className="rounded-xl bg-white border border-slate-200 shadow-xs">
            <div className="flex items-center gap-2 px-6 py-4 border-b border-slate-200">
              <CheckCircle2 size={16} className="text-slate-400" />
              <h2 className="text-base font-semibold text-slate-900">Completed</h2>
              {completed.length === 0 && (
                <span className="text-xs text-slate-400 ml-1">— none yet</span>
              )}
            </div>
            {completed.length > 0 && (
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-100">
                    <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Deadline</th>
                    <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Case</th>
                    <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Company</th>
                    <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Was due</th>
                    <th className="px-6 py-3" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-50">
                  {completed.map((d) => (
                    <tr key={d.id} className="hover:bg-slate-50 transition-colors opacity-70">
                      <td className="px-6 py-3.5 text-slate-600 line-through">{d.title}</td>
                      <td className="px-6 py-3.5 text-slate-400">{d.cases?.title ?? '—'}</td>
                      <td className="px-6 py-3.5 text-slate-400">{d.cases?.companies?.name ?? '—'}</td>
                      <td className="px-6 py-3.5 text-slate-400 whitespace-nowrap">{formatDate(d.due_date)}</td>
                      <td className="px-6 py-3.5">
                        <div className="flex items-center justify-end gap-3">
                          <span className="flex items-center gap-1 text-emerald-600 text-xs font-medium">
                            <CheckCircle2 size={13} /> Done
                          </span>
                          {canEdit && (
                            <>
                              <button
                                onClick={() => handleReopen(d.id)}
                                className="text-xs text-slate-400 hover:text-indigo-600 font-medium"
                              >
                                Reopen
                              </button>
                              <button
                                onClick={() => handleDelete(d.id, d.title)}
                                className="text-xs text-red-400 hover:text-red-600 font-medium"
                              >
                                Delete
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </>
      )}
    </div>
  )
}
