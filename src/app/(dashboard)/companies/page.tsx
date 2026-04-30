'use client'

import { useEffect, useState } from 'react'
import PageHeader from '@/components/PageHeader'
import { Search } from 'lucide-react'
import {
  fetchCompanies,
  insertCompany,
  updateCompany,
  deleteCompany,
  type Company,
} from '@/lib/supabase/client'
import { useUserRole } from '@/lib/hooks'

const statusColors: Record<string, string> = {
  Active: 'bg-emerald-100 text-emerald-700',
  Inactive: 'bg-slate-100 text-slate-500',
}

export default function CompaniesPage() {
  const role = useUserRole()
  const canEdit = role === 'admin' || role === 'staff'

  const [companies, setCompanies] = useState<Company[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // Add form
  const [name, setName] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  // Inline edit
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editName, setEditName] = useState('')
  const [editSaving, setEditSaving] = useState(false)

  async function loadCompanies() {
    setLoading(true)
    setError(null)
    const { data, error } = await fetchCompanies()
    if (error) setError(error)
    else setCompanies(data ?? [])
    setLoading(false)
  }

  useEffect(() => { loadCompanies() }, [])

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault()
    setFormError(null)
    setSubmitting(true)
    const { error } = await insertCompany(name.trim())
    if (error) setFormError(error)
    else { setName(''); await loadCompanies() }
    setSubmitting(false)
  }

  function startEdit(co: Company) {
    setEditingId(co.id)
    setEditName(co.name)
  }

  function cancelEdit() {
    setEditingId(null)
    setEditName('')
  }

  async function handleSave(id: string) {
    if (!editName.trim()) return
    setEditSaving(true)
    const { error } = await updateCompany(id, editName.trim())
    if (error) alert('Failed to update: ' + error)
    else { cancelEdit(); await loadCompanies() }
    setEditSaving(false)
  }

  async function handleDelete(id: string, companyName: string) {
    if (!window.confirm(`Delete "${companyName}"? This cannot be undone.`)) return
    const { error } = await deleteCompany(id)
    if (error) alert('Failed to delete: ' + error)
    else await loadCompanies()
  }

  return (
    <div>
      <PageHeader
        title="Companies"
        description="Manage your client companies and their associated cases."
      />

      {/* Add Company Form — admin/staff only */}
      {canEdit && (
        <form
          onSubmit={handleAdd}
          className="mb-6 rounded-xl bg-white border border-slate-200 shadow-xs p-4 flex flex-col gap-3 sm:flex-row sm:items-end"
        >
          <div className="flex-1">
            <label htmlFor="company-name" className="block text-xs font-medium text-slate-600 mb-1">
              Company name
            </label>
            <input
              id="company-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Acme Corp"
              required
              className="w-full rounded-lg border border-slate-200 bg-white py-2 px-3 text-sm text-slate-800 placeholder:text-slate-400 focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-100"
            />
          </div>
          <button
            type="submit"
            disabled={submitting || name.trim() === ''}
            className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {submitting ? 'Adding...' : 'Add Company'}
          </button>
        </form>
      )}

      {canEdit && formError && (
        <div className="mb-4 rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-600">
          Failed to add company: {formError}
        </div>
      )}

      {/* Search */}
      <div className="mb-4 relative max-w-sm">
        <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
        <input
          type="text"
          placeholder="Search companies..."
          className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-4 text-sm text-slate-800 placeholder:text-slate-400 focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-100"
        />
      </div>

      {loading && (
        <div className="rounded-xl bg-white border border-slate-200 shadow-xs px-6 py-12 text-center text-sm text-slate-400">
          Loading companies...
        </div>
      )}

      {!loading && error && (
        <div className="rounded-xl bg-red-50 border border-red-200 px-6 py-12 text-center text-sm text-red-600">
          Something went wrong: {error}
        </div>
      )}

      {!loading && !error && companies.length === 0 && (
        <div className="rounded-xl bg-white border border-slate-200 shadow-xs px-6 py-12 text-center text-sm text-slate-400">
          No companies yet
        </div>
      )}

      {!loading && !error && companies.length > 0 && (
        <div className="rounded-xl bg-white border border-slate-200 shadow-xs">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200">
                <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Company</th>
                <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Industry</th>
                <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Cases</th>
                <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Contact</th>
                <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Status</th>
                <th className="px-6 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50">
              {companies.map((co) => (
                <tr key={co.id} className="hover:bg-slate-50 transition-colors">
                  {/* Name cell — switches to input when editing */}
                  <td className="px-6 py-4">
                    {editingId === co.id ? (
                      <input
                        type="text"
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleSave(co.id)
                          if (e.key === 'Escape') cancelEdit()
                        }}
                        autoFocus
                        className="w-full rounded-lg border border-indigo-300 py-1.5 px-2 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-100"
                      />
                    ) : (
                      <div className="flex items-center gap-3">
                        <div className="h-8 w-8 rounded-full bg-indigo-100 flex items-center justify-center text-xs font-bold text-indigo-600">
                          {co.name.charAt(0).toUpperCase()}
                        </div>
                        <span className="font-medium text-slate-800">{co.name}</span>
                      </div>
                    )}
                  </td>
                  <td className="px-6 py-4 text-slate-500">{co.industry ?? '—'}</td>
                  <td className="px-6 py-4 text-slate-700">{co.cases ?? '—'}</td>
                  <td className="px-6 py-4 text-slate-500">{co.contact ?? '—'}</td>
                  <td className="px-6 py-4">
                    {co.status ? (
                      <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${statusColors[co.status] ?? 'bg-slate-100 text-slate-500'}`}>
                        {co.status}
                      </span>
                    ) : (
                      <span className="text-slate-400">—</span>
                    )}
                  </td>
                  {/* Action buttons — admin/staff only */}
                  <td className="px-6 py-4 text-right">
                    {editingId === co.id ? (
                      <div className="flex items-center justify-end gap-3">
                        <button
                          onClick={() => handleSave(co.id)}
                          disabled={editSaving || !editName.trim()}
                          className="text-xs text-emerald-600 hover:text-emerald-700 font-medium disabled:opacity-50"
                        >
                          {editSaving ? 'Saving…' : 'Save'}
                        </button>
                        <button
                          onClick={cancelEdit}
                          className="text-xs text-slate-400 hover:text-slate-600"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : canEdit ? (
                      <div className="flex items-center justify-end gap-3">
                        <button
                          onClick={() => startEdit(co)}
                          className="text-xs text-indigo-600 hover:text-indigo-700 font-medium"
                        >
                          Edit
                        </button>
                        <button
                          onClick={() => handleDelete(co.id, co.name)}
                          className="text-xs text-red-400 hover:text-red-600 font-medium"
                        >
                          Delete
                        </button>
                      </div>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="px-6 py-3 border-t border-slate-100 text-xs text-slate-400">
            {companies.length} {companies.length === 1 ? 'company' : 'companies'}
          </div>
        </div>
      )}
    </div>
  )
}
