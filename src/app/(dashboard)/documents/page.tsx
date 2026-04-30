'use client'

import { useEffect, useRef, useState } from 'react'
import PageHeader from '@/components/PageHeader'
import { Upload } from 'lucide-react'
import {
  fetchDocuments,
  fetchCases,
  uploadFile,
  insertDocument,
  deleteDocument,
  getFileUrl,
  type CaseDocument,
  type Case,
} from '@/lib/supabase/client'
import { useUserRole } from '@/lib/hooks'

// Color coding by file extension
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

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

export default function DocumentsPage() {
  const role = useUserRole()
  const canEdit = role === 'admin' || role === 'staff'

  const [documents, setDocuments] = useState<CaseDocument[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // Cases dropdown for upload form
  const [cases, setCases] = useState<Case[]>([])
  const [caseId, setCaseId] = useState('')

  // Upload form
  const [file, setFile] = useState<File | null>(null)
  const [uploading, setUploading] = useState(false)
  const [uploadError, setUploadError] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  // Auto-select the first case once loaded
  useEffect(() => {
    if (cases.length > 0 && !caseId) setCaseId(cases[0].id)
  }, [cases, caseId])

  async function loadData() {
    setLoading(true)
    setError(null)

    const [casesResult, docsResult] = await Promise.all([
      fetchCases(),
      fetchDocuments(),
    ])

    if (casesResult.error) setError(casesResult.error)
    else setCases(casesResult.data ?? [])

    if (docsResult.error) setError(docsResult.error)
    else setDocuments(docsResult.data ?? [])

    setLoading(false)
  }

  useEffect(() => { loadData() }, [])

  // --- Upload ---
  async function handleUpload(e: React.FormEvent) {
    e.preventDefault()
    if (!file || !caseId) return

    setUploadError(null)
    setUploading(true)

    // Step 1: upload the file to Supabase Storage
    const { path, error: uploadErr } = await uploadFile(caseId, file)
    if (uploadErr || !path) {
      setUploadError(uploadErr ?? 'Upload failed')
      setUploading(false)
      return
    }

    // Step 2: save the document record to the DB
    const { error: insertErr } = await insertDocument({
      case_id: caseId,
      name: file.name,
      file_path: path,
      file_type: getExt(file.name),
      file_size: formatSize(file.size),
    })

    if (insertErr) {
      setUploadError(insertErr)
    } else {
      setFile(null)
      if (fileInputRef.current) fileInputRef.current.value = ''
      await loadData()
    }

    setUploading(false)
  }

  // --- Download (signed URL, valid 1 hour) ---
  async function handleDownload(filePath: string) {
    const url = await getFileUrl(filePath)
    if (!url) { alert('Could not generate download link.'); return }
    window.open(url, '_blank')
  }

  // --- Delete ---
  async function handleDelete(id: string, filePath: string, name: string) {
    if (!window.confirm(`Delete "${name}"? This cannot be undone.`)) return
    const { error } = await deleteDocument(id, filePath)
    if (error) alert('Failed to delete: ' + error)
    else await loadData()
  }

  return (
    <div>
      <PageHeader
        title="Documents"
        description="Upload and manage case documents."
      />

      {/* Upload Form — admin/staff only */}
      {canEdit && <form
        onSubmit={handleUpload}
        className="mb-6 rounded-xl bg-white border border-slate-200 shadow-xs p-4 flex flex-col gap-3 sm:flex-row sm:items-end"
      >
        <div className="sm:w-64">
          <label className="block text-xs font-medium text-slate-600 mb-1">Case</label>
          <select
            value={caseId}
            onChange={(e) => setCaseId(e.target.value)}
            required
            className="w-full rounded-lg border border-slate-200 bg-white py-2 px-3 text-sm text-slate-800 focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-100"
          >
            {cases.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}{c.companies?.name ? ` (${c.companies.name})` : ''}
              </option>
            ))}
          </select>
        </div>

        <div className="flex-1">
          <label className="block text-xs font-medium text-slate-600 mb-1">File</label>
          <input
            ref={fileInputRef}
            type="file"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            required
            className="w-full rounded-lg border border-slate-200 bg-white py-1.5 px-3 text-sm text-slate-800
              file:mr-3 file:rounded file:border-0 file:bg-indigo-50 file:px-3 file:py-1
              file:text-xs file:font-medium file:text-indigo-600 hover:file:bg-indigo-100"
          />
        </div>

        <button
          type="submit"
          disabled={uploading || !file || !caseId}
          className="flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <Upload size={15} />
          {uploading ? 'Uploading…' : 'Upload'}
        </button>
      </form>}

      {canEdit && uploadError && (
        <div className="mb-4 rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-600">
          Upload failed: {uploadError}
        </div>
      )}

      {loading && (
        <div className="rounded-xl bg-white border border-slate-200 shadow-xs px-6 py-12 text-center text-sm text-slate-400">
          Loading documents…
        </div>
      )}

      {!loading && error && (
        <div className="rounded-xl bg-red-50 border border-red-200 px-6 py-12 text-center text-sm text-red-600">
          Something went wrong: {error}
        </div>
      )}

      {!loading && !error && documents.length === 0 && (
        <div className="rounded-xl bg-white border border-slate-200 shadow-xs px-6 py-12 text-center text-sm text-slate-400">
          No documents yet — upload the first one above.
        </div>
      )}

      {!loading && !error && documents.length > 0 && (
        <div className="rounded-xl bg-white border border-slate-200 shadow-xs">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200">
                <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">File</th>
                <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Size</th>
                <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Case</th>
                <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Company</th>
                <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Uploaded</th>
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
                        <div className="min-w-0">
                          <p className="font-medium text-slate-800 truncate max-w-[220px]">{doc.name}</p>
                          <p className="text-xs text-slate-400">{ext}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-6 py-3.5 text-slate-500 whitespace-nowrap">{doc.file_size ?? '—'}</td>
                    <td className="px-6 py-3.5 text-slate-600 max-w-[160px] truncate">{doc.cases?.title ?? '—'}</td>
                    <td className="px-6 py-3.5 text-slate-500">{doc.cases?.companies?.name ?? '—'}</td>
                    <td className="px-6 py-3.5 text-slate-500 whitespace-nowrap">
                      {new Date(doc.created_at).toLocaleDateString()}
                    </td>
                    <td className="px-6 py-3.5">
                      <div className="flex items-center justify-end gap-3">
                        <button
                          onClick={() => handleDownload(doc.file_path)}
                          className="text-xs text-indigo-600 hover:text-indigo-700 font-medium"
                        >
                          Download
                        </button>
                        {canEdit && (
                          <button
                            onClick={() => handleDelete(doc.id, doc.file_path, doc.name)}
                            className="text-xs text-red-400 hover:text-red-600 font-medium"
                          >
                            Delete
                          </button>
                        )}
                      </div>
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
    </div>
  )
}
