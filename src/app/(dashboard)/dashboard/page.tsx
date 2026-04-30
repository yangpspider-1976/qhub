'use client'

import { useEffect, useState } from 'react'
import PageHeader from '@/components/PageHeader'
import {
  Building2, Briefcase, FileText, CalendarClock,
  TrendingUp, AlertCircle,
} from 'lucide-react'
import {
  fetchDashboardStats,
  fetchRecentCases,
  type Case,
} from '@/lib/supabase/client'

type Stats = {
  companies: number
  activeCases: number
  documents: number
  upcomingDeadlines: number
  deadlinesDue48h: number
}

const statusColors: Record<string, string> = {
  open:           'bg-blue-100 text-blue-700',
  in_progress:    'bg-amber-100 text-amber-700',
  waiting_client: 'bg-purple-100 text-purple-700',
  completed:      'bg-emerald-100 text-emerald-700',
}

export default function DashboardPage() {
  const [stats, setStats] = useState<Stats | null>(null)
  const [recentCases, setRecentCases] = useState<Case[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    async function loadData() {
      setLoading(true)
      setError(null)

      const [statsResult, casesResult] = await Promise.all([
        fetchDashboardStats(),
        fetchRecentCases(5),
      ])

      if (statsResult.error) setError(statsResult.error)
      else setStats(statsResult.data)

      if (casesResult.error) setError(casesResult.error)
      else setRecentCases(casesResult.data ?? [])

      setLoading(false)
    }
    loadData()
  }, [])

  // Build stat cards from live data
  const statCards = stats
    ? [
        {
          label: 'Total Companies',
          value: stats.companies,
          icon: Building2,
          color: 'bg-blue-50 text-blue-600',
          delta: 'All time',
        },
        {
          label: 'Active Cases',
          value: stats.activeCases,
          icon: Briefcase,
          color: 'bg-violet-50 text-violet-600',
          delta: 'Not completed',
        },
        {
          label: 'Documents',
          value: stats.documents,
          icon: FileText,
          color: 'bg-emerald-50 text-emerald-600',
          delta: 'All uploads',
        },
        {
          label: 'Upcoming Deadlines',
          value: stats.upcomingDeadlines,
          icon: CalendarClock,
          color: 'bg-amber-50 text-amber-600',
          delta: 'Next 7 days',
        },
      ]
    : []

  return (
    <div>
      <PageHeader
        title="Dashboard"
        description="Welcome back. Here's what's happening today."
      />

      {loading && (
        <div className="rounded-xl bg-white border border-slate-200 shadow-xs px-6 py-12 text-center text-sm text-slate-400">
          Loading dashboard…
        </div>
      )}

      {!loading && error && (
        <div className="rounded-xl bg-red-50 border border-red-200 px-6 py-12 text-center text-sm text-red-600">
          Something went wrong: {error}
        </div>
      )}

      {!loading && !error && stats && (
        <>
          {/* Stats grid */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 mb-8">
            {statCards.map((stat) => (
              <div
                key={stat.label}
                className="rounded-xl bg-white p-5 shadow-xs border border-slate-200"
              >
                <div className="flex items-center justify-between mb-3">
                  <p className="text-sm font-medium text-slate-500">{stat.label}</p>
                  <span className={`flex h-9 w-9 items-center justify-center rounded-lg ${stat.color}`}>
                    <stat.icon size={18} />
                  </span>
                </div>
                <p className="text-3xl font-bold text-slate-900">{stat.value}</p>
                <p className="mt-1 text-xs text-slate-400 flex items-center gap-1">
                  <TrendingUp size={11} />
                  {stat.delta}
                </p>
              </div>
            ))}
          </div>

          {/* Recent cases */}
          <div className="rounded-xl bg-white border border-slate-200 shadow-xs mb-4">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
              <h2 className="text-base font-semibold text-slate-900">Recent Cases</h2>
              <a href="/cases" className="text-sm text-indigo-600 hover:text-indigo-700 font-medium">
                View all →
              </a>
            </div>

            {recentCases.length === 0 ? (
              <p className="px-6 py-8 text-sm text-slate-400">No cases yet.</p>
            ) : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-100">
                    <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Title</th>
                    <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Company</th>
                    <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Type</th>
                    <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Status</th>
                    <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Due date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-50">
                  {recentCases.map((c) => (
                    <tr key={c.id} className="hover:bg-slate-50 transition-colors">
                      <td className="px-6 py-3.5 font-medium text-slate-800">{c.title}</td>
                      <td className="px-6 py-3.5 text-slate-500">{c.companies?.name ?? '—'}</td>
                      <td className="px-6 py-3.5 text-slate-500 capitalize">{c.case_type}</td>
                      <td className="px-6 py-3.5">
                        <span
                          className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${
                            statusColors[c.status] ?? 'bg-slate-100 text-slate-500'
                          }`}
                        >
                          {c.status.replace(/_/g, ' ')}
                        </span>
                      </td>
                      <td className="px-6 py-3.5 text-slate-500">{c.due_date ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          {/* 48h deadline alert — only shown when there are urgent deadlines */}
          {stats.deadlinesDue48h > 0 && (
            <div className="flex items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 px-5 py-3.5 text-sm text-amber-800">
              <AlertCircle size={16} className="shrink-0 text-amber-500" />
              <span>
                <strong>
                  {stats.deadlinesDue48h}{' '}
                  {stats.deadlinesDue48h === 1 ? 'deadline' : 'deadlines'}
                </strong>{' '}
                {stats.deadlinesDue48h === 1 ? 'is' : 'are'} approaching within the next 48 hours.{' '}
                <a href="/deadlines" className="font-semibold underline hover:text-amber-900">
                  Review Deadlines →
                </a>
              </span>
            </div>
          )}
        </>
      )}
    </div>
  )
}
