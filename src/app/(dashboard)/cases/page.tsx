'use client'

import { useEffect, useState } from 'react'
import PageHeader from '@/components/PageHeader'
import {
  fetchCompanies,
  fetchCases,
  insertCase,
  updateCase,
  deleteCase,
  type Company,
  type Case,
} from '@/lib/supabase/client'
import { useUserRole } from '@/lib/hooks'

const CASE_TYPES = ['incorporation', 'visa', 'tax', 'legal', 'hmo', 'finance']
const STATUSES = ['open', 'in_progress', 'waiting_client', 'completed']
const PRIORITIES = ['low', 'normal', 'high', 'urgent']

const statusColors: Record<string, string> = {
  open: 'bg-blue-100 text-blue-700',
  in_progress: 'bg-amber-100 text-amber-700',
  waiting_client: 'bg-purple-100 text-purple-700',
  completed: 'bg-emerald-100 text-emerald-700',
}

const priorityColors: Record<string, string> = {
  low: 'text-slate-400',
  normal: 'text-slate-600',
  high: 'text-amber-600',
  urgent: 'text-red-600',
}

const inputClass =
  'w-full rounded-lg border border-indigo-300 py-1.5 px-2 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-100'

const selectClass =
  'rounded-lg border border-slate-200 bg-white py-2 px-3 text-sm text-slate-800 focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-100'

const editSelectClass =
  'rounded-lg border border-indigo-300 bg-white py-1.5 px-2 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-100'

export default function CasesPage() {
  const role = useUserRole()
  const canEdit = role === 'admin' || role === 'staff'

  // List state
  const [cases, setCases] = useState<Case[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // Companies for dropdowns
  const [companies, setCompanies] = useState<Company[]>([])

  // Add form state
  const [companyId, setCompanyId] = useState('')
  const [title, setTitle] = useState('')
  const [caseType, setCaseType] = useState(CASE_TYPES[0])
  const [status, setStatus] = useState(STATUSES[0])
  const [priority, setPriority] = useState('normal')
  const [dueDate, setDueDate] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  // Inline edit state
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editTitle, setEditTitle] = useState('')
  const [editCaseType, setEditCaseType] = useState(CASE_TYPES[0])
  const [editStatus, setEditStatus] = useState(STATUSES[0])
  const [editPriority, setEditPriority] = useState('normal')
  const [editDueDate, setEditDueDate] = useState('')
  const [editSaving, setEditSaving] = useState(false)

  // Auto-select first company on load
  useEffect(() => {
    if (companies.length > 0 && !companyId) {
      setCompanyId(companies[0].id)
    }
  }, [companies, companyId])

  async function loadData() {
    setLoading(true)
    setError(null)

    const [companiesResult, casesResult] = await Promise.all([
      fetchCompanies(),
      fetchCases(),
    ])

    if (companiesResult.error) setError(companiesResult.error)
    else setCompanies(companiesResult.data ?? [])

    if (casesResult.error) setError(casesResult.error)
    else setCases(casesResult.data ?? [])

    setLoading(false)
  }

  useEffect(() => { loadData() }, [])

  // --- Add new case ---
  async function handleAdd(e: React.FormEvent) {
    e.preventDefault()
    setFormError(null)
    setSubmitting(true)

    const payload: Parameters<typeof insertCase>[0] = {
      company_id: companyId,
      title: title.trim(),
      case_type: caseType,
      status,
      priority,
    }
    if (dueDate) payload.due_date = dueDate

    const { error } = await insertCase(payload)

    if (error) {
      setFormError(error)
    } else {
      setTitle('')
      setDueDate('')
      setCaseType(CASE_TYPES[0])
      setStatus(STATUSES[0])
      setPriority('normal')
      await loadData()
    }

    setSubmitting(false)
  }

  // --- Inline edit ---
  function startEdit(c: Case) {
    setEditingId(c.id)
    setEditTitle(c.title)
    setEditCaseType(c.case_type)
    setEditStatus(c.status)
    setEditPriority(c.priority)
    setEditDueDate(c.due_date ?? '')
  }

  function cancelEdit() {
    setEditingId(null)
  }

  async function handleSave(id: string) {
    if (!editTitle.trim()) return
    setEditSaving(true)

    const { error } = await updateCase(id, {
      title: editTitle.trim(),
      case_type: editCaseType,
      status: editStatus,
      priority: editPriority,
      due_date: editDueDate || null,
    })

    if (error) alert('Failed to save: ' + error)
    else { cancelEdit(); await loadData() }

    setEditSaving(false)
  }

  // --- Delete ---
  async function handleDelete(id: string, caseTitle: string) {
    if (!window.confirm(`Delete "${caseTitle}"? This cannot be undone.`)) return
    const { error } = await deleteCase(id)
    if (error) alert('Failed to delete: ' + error)
    else await loadData()
  }

  return (
    <div>
      <PageHeader
        title="Cases"
        description="Track and manage all active cases."
      />

      {/* Add Case Form — admin/staff only */}
      {canEdit && <form
        onSubmit={handleAdd}
        className="mb-6 rounded-xl bg-white border border-slate-200 shadow-xs p-4 flex flex-col gap-3"
      >
        {/* Row 1: company + title */}
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="sm:w-56">
            <label className="block text-xs font-medium text-slate-600 mb-1">Company</label>
            <select
              value={companyId}
              onChange={(e) => setCompanyId(e.target.value)}
              required
              className={`w-full ${selectClass}`}
            >
              {companies.map((co) => (
                <option key={co.id} value={co.id}>{co.name}</option>
              ))}
            </select>
          </div>
          <div className="flex-1">
            <label className="block text-xs font-medium text-slate-600 mb-1">Title</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Work permit application"
              required
              className={`w-full ${selectClass}`}
            />
          </div>
        </div>

        {/* Row 2: dropdowns + submit */}
        <div className="flex flex-col sm:flex-row gap-3 sm:items-end flex-wrap">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Type</label>
            <select value={caseType} onChange={(e) => setCaseType(e.target.value)} className={selectClass}>
              {CASE_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Status</label>
            <select value={status} onChange={(e) => setStatus(e.target.value)} className={selectClass}>
              {STATUSES.map((s) => <option key={s} value={s}>{s.replace(/_/g, ' ')}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Priority</label>
            <select value={priority} onChange={(e) => setPriority(e.target.value)} className={selectClass}>
              {PRIORITIES.map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Due date</label>
            <input
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className={selectClass}
            />
          </div>
          <button
            type="submit"
            disabled={submitting || !title.trim() || !companyId}
            className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {submitting ? 'Adding...' : 'Add Case'}
          </button>
        </div>
      </form>}

      {canEdit && formError && (
        <div className="mb-4 rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-600">
          Failed to add case: {formError}
        </div>
      )}

      {loading && (
        <div className="rounded-xl bg-white border border-slate-200 shadow-xs px-6 py-12 text-center text-sm text-slate-400">
          Loading cases...
        </div>
      )}

      {!loading && error && (
        <div className="rounded-xl bg-red-50 border border-red-200 px-6 py-12 text-center text-sm text-red-600">
          Something went wrong: {error}
        </div>
      )}

      {!loading && !error && cases.length === 0 && (
        <div className="rounded-xl bg-white border border-slate-200 shadow-xs px-6 py-12 text-center text-sm text-slate-400">
          No cases yet
        </div>
      )}

      {!loading && !error && cases.length > 0 && (
        <div className="rounded-xl bg-white border border-slate-200 shadow-xs overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200">
                <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Title</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Company</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Type</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Status</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Priority</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Due date</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50">
              {cases.map((c) => {
                const isEditing = editingId === c.id

                return (
                  <tr key={c.id} className={`transition-colors ${isEditing ? 'bg-indigo-50/40' : 'hover:bg-slate-50'}`}>

                    {/* Title */}
                    <td className="px-4 py-3">
                      {isEditing ? (
                        <input
                          type="text"
                          value={editTitle}
                          onChange={(e) => setEditTitle(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') handleSave(c.id)
                            if (e.key === 'Escape') cancelEdit()
                          }}
                          autoFocus
                          className={inputClass}
                        />
                      ) : (
                        <span className="font-medium text-slate-800">{c.title}</span>
                      )}
                    </td>

                    {/* Company — read-only */}
                    <td className="px-4 py-3 text-slate-500">{c.companies?.name ?? '—'}</td>

                    {/* Type */}
                    <td className="px-4 py-3">
                      {isEditing ? (
                        <select value={editCaseType} onChange={(e) => setEditCaseType(e.target.value)} className={editSelectClass}>
                          {CASE_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                        </select>
                      ) : (
                        <span className="text-slate-500 capitalize">{c.case_type}</span>
                      )}
                    </td>

                    {/* Status */}
                    <td className="px-4 py-3">
                      {isEditing ? (
                        <select value={editStatus} onChange={(e) => setEditStatus(e.target.value)} className={editSelectClass}>
                          {STATUSES.map((s) => <option key={s} value={s}>{s.replace(/_/g, ' ')}</option>)}
                        </select>
                      ) : (
                        <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${statusColors[c.status] ?? 'bg-slate-100 text-slate-500'}`}>
                          {c.status.replace(/_/g, ' ')}
                        </span>
                      )}
                    </td>

                    {/* Priority */}
                    <td className="px-4 py-3">
                      {isEditing ? (
                        <select value={editPriority} onChange={(e) => setEditPriority(e.target.value)} className={editSelectClass}>
                          {PRIORITIES.map((p) => <option key={p} value={p}>{p}</option>)}
                        </select>
                      ) : (
                        <span className={`text-xs font-semibold capitalize ${priorityColors[c.priority] ?? 'text-slate-500'}`}>
                          {c.priority}
                        </span>
                      )}
                    </td>

                    {/* Due date */}
                    <td className="px-4 py-3">
                      {isEditing ? (
                        <input
                          type="date"
                          value={editDueDate}
                          onChange={(e) => setEditDueDate(e.target.value)}
                          className={inputClass}
                        />
                      ) : (
                        <span className="text-slate-500">{c.due_date ?? '—'}</span>
                      )}
                    </td>

                    {/* Actions — admin/staff only */}
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      {isEditing ? (
                        <div className="flex items-center justify-end gap-3">
                          <button
                            onClick={() => handleSave(c.id)}
                            disabled={editSaving || !editTitle.trim()}
                            className="text-xs text-emerald-600 hover:text-emerald-700 font-medium disabled:opacity-50"
                          >
                            {editSaving ? 'Saving…' : 'Save'}
                          </button>
                          <button onClick={cancelEdit} className="text-xs text-slate-400 hover:text-slate-600">
                            Cancel
                          </button>
                        </div>
                      ) : canEdit ? (
                        <div className="flex items-center justify-end gap-3">
                          <button
                            onClick={() => startEdit(c)}
                            className="text-xs text-indigo-600 hover:text-indigo-700 font-medium"
                          >
                            Edit
                          </button>
                          <button
                            onClick={() => handleDelete(c.id, c.title)}
                            className="text-xs text-red-400 hover:text-red-600 font-medium"
                          >
                            Delete
                          </button>
                        </div>
                      ) : null}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          <div className="px-6 py-3 border-t border-slate-100 text-xs text-slate-400">
            {cases.length} {cases.length === 1 ? 'case' : 'cases'}
          </div>
        </div>
      )}
    </div>
  )
}
