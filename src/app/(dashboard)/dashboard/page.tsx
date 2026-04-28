import PageHeader from "@/components/PageHeader";
import { Building2, Briefcase, FileText, CalendarClock, TrendingUp, AlertCircle } from "lucide-react";

const stats = [
  { label: "Total Companies", value: "24", icon: Building2, color: "bg-blue-50 text-blue-600", delta: "+3 this month" },
  { label: "Active Cases", value: "38", icon: Briefcase, color: "bg-violet-50 text-violet-600", delta: "+7 this month" },
  { label: "Documents", value: "142", icon: FileText, color: "bg-emerald-50 text-emerald-600", delta: "+12 this week" },
  { label: "Upcoming Deadlines", value: "6", icon: CalendarClock, color: "bg-amber-50 text-amber-600", delta: "Next 7 days" },
];

const recentCases = [
  { id: "C-2024-038", name: "Smith vs. Acme Corp", company: "Acme Corp", status: "Active", due: "May 15, 2026" },
  { id: "C-2024-037", name: "IP Infringement - TechStart", company: "TechStart Inc", status: "Review", due: "May 20, 2026" },
  { id: "C-2024-036", name: "Contract Dispute - GlobalTrade", company: "GlobalTrade Ltd", status: "Active", due: "Jun 1, 2026" },
  { id: "C-2024-035", name: "Employment Claim - Nexus", company: "Nexus Solutions", status: "Closed", due: "Apr 30, 2026" },
  { id: "C-2024-034", name: "Merger Review - PeakCo", company: "PeakCo Inc", status: "Active", due: "Jun 15, 2026" },
];

const statusColors: Record<string, string> = {
  Active: "bg-emerald-100 text-emerald-700",
  Review: "bg-amber-100 text-amber-700",
  Closed: "bg-slate-100 text-slate-600",
};

export default function DashboardPage() {
  return (
    <div>
      <PageHeader
        title="Dashboard"
        description="Welcome back, John. Here's what's happening today."
      />

      {/* Stats grid */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 mb-8">
        {stats.map((stat) => (
          <div key={stat.label} className="rounded-xl bg-white p-5 shadow-xs border border-slate-200">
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

      {/* Recent cases table */}
      <div className="rounded-xl bg-white border border-slate-200 shadow-xs">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <h2 className="text-base font-semibold text-slate-900">Recent Cases</h2>
          <a href="/cases" className="text-sm text-indigo-600 hover:text-indigo-700 font-medium">
            View all →
          </a>
        </div>
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-slate-100">
              <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Case ID</th>
              <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Name</th>
              <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Company</th>
              <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Status</th>
              <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Due Date</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-50">
            {recentCases.map((c) => (
              <tr key={c.id} className="hover:bg-slate-50 transition-colors">
                <td className="px-6 py-3.5 font-mono text-xs text-slate-500">{c.id}</td>
                <td className="px-6 py-3.5 font-medium text-slate-800">{c.name}</td>
                <td className="px-6 py-3.5 text-slate-500">{c.company}</td>
                <td className="px-6 py-3.5">
                  <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${statusColors[c.status]}`}>
                    {c.status}
                  </span>
                </td>
                <td className="px-6 py-3.5 text-slate-500">{c.due}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Alerts banner */}
      <div className="mt-4 flex items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 px-5 py-3.5 text-sm text-amber-800">
        <AlertCircle size={16} className="shrink-0 text-amber-500" />
        <span><strong>2 deadlines</strong> are approaching within the next 48 hours. Review the Deadlines page.</span>
      </div>
    </div>
  );
}
