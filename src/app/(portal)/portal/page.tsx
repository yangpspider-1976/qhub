'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { LogOut } from 'lucide-react'
import {
  fetchUserProfile,
  fetchCompanyById,
  fetchCasesByCompany,
  fetchDocumentsByCompany,
  getFileUrl,
  signOut,
  type Profile,
  type Company,
  type Case,
  type CaseDocument,
} from '@/lib/supabase/client'

const statusColors: Record<string, string> = {
  open:           'bg-blue-100 text-blue-700',
  in_progress:    'bg-amber-100 text-amber-700',
  waiting_client: 'bg-purple-100 text-purple-700',
  completed:      'bg-emerald-100 text-emerald-700',
}

const priorityColors: Record<string, string> = {
  low:    'text-slate-400',
  normal: 'text-slate-600',
  high:   'text-amber-600',
  urgent: 'text-red-600',
}

const extColors: Record<string, string> = {
  PDF:  'text-red-500 bg-red-50',
  DOCX: 'text-blue-500 bg-blue-50',
  DOC:  'text-blue-500 bg-blue-50',
  XLSX: 'text-emerald-500 bg-emerald-50',
  XLS:  'text-emerald-500 bg-emerald-50',
  PNG:  'text-violet-500 bg-violet-50',
  JPG:  'text-violet-500 bg-violet-50',
  JPEG: 'text-violet-500 bg-violet-50',
}

function getExt(filename: string): string {
  return filename.split('.').pop()?.toUpperCase() ?? 'FILE'
}

export default function PortalPage() {
  const router = useRouter()
  const [profile, setProfile] = useState<Profile | null>(null)
  const [company, setCompany] = useState<Company | null>(null)
  const [cases, setCases] = useState<Case[]>([])
  const [documents, setDocuments] = useState<CaseDocument[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    async function load() {
      setLoading(true)
      setError(null)

      const { data: profileData, error: profileError } = await fetchUserProfile()
      if (profileError || !profileData) {
        setError('Could not load your profile.')
        setLoading(false)
        return
      }
      setProfile(profileData)

      if (!profileData.company_id) {
        setError('No company is linked to your account. Contact your administrator.')
        setLoading(false)
        return
      }

      const [companyResult, casesResult, docsResult] = await Promise.all([
        fetchCompanyById(profileData.company_id),
        fetchCasesByCompany(profileData.company_id),
        fetchDocumentsByCompany(profileData.company_id),
      ])

      if (companyResult.error) { setError(companyResult.error); setLoading(false); return }
      setCompany(companyResult.data)

      if (casesResult.error) setError(casesResult.error)
      else setCases(casesResult.data ?? [])

      if (docsResult.error) setError(docsResult.error)
      else setDocuments(docsResult.data ?? [])

      setLoading(false)
    }
    load()
  }, [])

  async function handleLogout() {
    await signOut()
    document.cookie = 'qhub-auth=; path=/; max-age=0'
    router.push('/login')
    router.refresh()
  }

  async function handleDownload(filePath: string) {
    const url = await getFileUrl(filePath)
    if (!url) { alert('Could not generate download link.'); return }
    window.open(url, '_blank')
  }

  return (
    <>
      {/* Header */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-10">
        <div className="max-w-5xl mx-auto px-6 h-14 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-500 text-white font-bold text-xs">
              Q
            </div>
            <span className="text-sm font-semibold text-slate-700">QHub</span>
            <span className="text-slate-300 mx-0.5">·</span>
            <span className="text-sm text-slate-500">Client Portal</span>
          </div>
          <div className="flex items-center gap-4">
            {company && (
              <span className="text-sm font-medium text-slate-700">{company.name}</span>
            )}
            <button
              onClick={handleLogout}
              className="flex items-center gap-1.5 text-xs text-slate-500 hover:text-slate-800 transition-colors"
            >
              <LogOut size={14} />
              Sign out
            </button>
          </div>
        </div>
      </header>

      {/* Main content */}
      <main className="max-w-5xl mx-auto px-6 py-8">

        {loading && (
          <div className="text-center text-sm text-slate-400 py-16">Loading…</div>
        )}

        {!loading && error && (
          <div className="rounded-xl bg-red-50 border border-red-200 px-6 py-5 text-sm text-red-700">
            {error}
          </div>
        )}

        {!loading && !error && company && (
          <>
            {/* Company heading */}
            <div className="mb-8">
              <h1 className="text-2xl font-bold text-slate-900">{company.name}</h1>
              {company.industry && (
                <p className="text-sm text-slate-500 mt-1">{company.industry}</p>
              )}
              {profile?.full_name && (
                <p className="text-sm text-slate-400 mt-0.5">Welcome, {profile.full_name}</p>
              )}
            </div>

            {/* Cases */}
            <section className="mb-8">
              <h2 className="text-base font-semibold text-slate-800 mb-3">
                Cases
                <span className="ml-2 text-xs font-normal text-slate-400">({cases.length})</span>
              </h2>

              {cases.length === 0 ? (
                <div className="rounded-xl bg-white border border-slate-200 px-6 py-10 text-center text-sm text-slate-400">
                  No cases yet.
                </div>
              ) : (
                <div className="rounded-xl bg-white border border-slate-200 shadow-xs overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-slate-200">
                        <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Title</th>
                        <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Type</th>
                        <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Status</th>
                        <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Priority</th>
                        <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Due date</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-50">
                      {cases.map((c) => (
                        <tr key={c.id} className="hover:bg-slate-50 transition-colors">
                          <td className="px-4 py-3 font-medium text-slate-800">{c.title}</td>
                          <td className="px-4 py-3 text-slate-500 capitalize">{c.case_type}</td>
                          <td className="px-4 py-3">
                            <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${statusColors[c.status] ?? 'bg-slate-100 text-slate-500'}`}>
                              {c.status.replace(/_/g, ' ')}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <span className={`text-xs font-semibold capitalize ${priorityColors[c.priority] ?? 'text-slate-500'}`}>
                              {c.priority}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-slate-500">{c.due_date ?? '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* Documents */}
            <section>
              <h2 className="text-base font-semibold text-slate-800 mb-3">
                Documents
                <span className="ml-2 text-xs font-normal text-slate-400">({documents.length})</span>
              </h2>

              {documents.length === 0 ? (
                <div className="rounded-xl bg-white border border-slate-200 px-6 py-10 text-center text-sm text-slate-400">
                  No documents yet.
                </div>
              ) : (
                <div className="rounded-xl bg-white border border-slate-200 shadow-xs">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-slate-200">
                        <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">File</th>
                        <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Case</th>
                        <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Size</th>
                        <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Date</th>
                        <th className="px-6 py-3" />
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-50">
                      {documents.map((doc) => {
                        const ext = doc.file_type ?? getExt(doc.name)
                        const color = extColors[ext] ?? 'text-slate-500 bg-slate-50'
                        return (
                          <tr key={doc.id} className="hover:bg-slate-50 transition-colors">
                            <td className="px-6 py-3.5">
                              <div className="flex items-center gap-3">
                                <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-xs font-bold ${color}`}>
                                  {ext.slice(0, 4)}
                                </span>
                                <p className="font-medium text-slate-800 truncate max-w-[200px]">{doc.name}</p>
                              </div>
                            </td>
                            <td className="px-6 py-3.5 text-slate-600 max-w-[160px] truncate">{doc.cases?.title ?? '—'}</td>
                            <td className="px-6 py-3.5 text-slate-500 whitespace-nowrap">{doc.file_size ?? '—'}</td>
                            <td className="px-6 py-3.5 text-slate-500 whitespace-nowrap">
                              {new Date(doc.created_at).toLocaleDateString()}
                            </td>
                            <td className="px-6 py-3.5 text-right">
                              <button
                                onClick={() => handleDownload(doc.file_path)}
                                className="text-xs text-indigo-600 hover:text-indigo-700 font-medium"
                              >
                                Download
                              </button>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                  <div className="px-6 py-3 border-t border-slate-100 text-xs text-slate-400">
                    {documents.length} {documents.length === 1 ? 'document' : 'documents'}
                  </div>
                </div>
              )}
            </section>
          </>
        )}
      </main>
    </>
  )
}
