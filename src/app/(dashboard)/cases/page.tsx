import PageHeader from "@/components/PageHeader";
import { Plus, Search, Filter } from "lucide-react";

const cases = [
  { id: "C-2024-038", name: "Smith vs. Acme Corp", company: "Acme Corp", assignee: "Sarah Miller", status: "Active", priority: "High", due: "May 15, 2026" },
  { id: "C-2024-037", name: "IP Infringement - TechStart", company: "TechStart Inc", assignee: "Tom Brown", status: "Review", priority: "Medium", due: "May 20, 2026" },
  { id: "C-2024-036", name: "Contract Dispute - GlobalTrade", company: "GlobalTrade Ltd", assignee: "Sarah Miller", status: "Active", priority: "High", due: "Jun 1, 2026" },
  { id: "C-2024-035", name: "Employment Claim - Nexus", company: "Nexus Solutions", assignee: "Jake Lee", status: "Closed", priority: "Low", due: "Apr 30, 2026" },
  { id: "C-2024-034", name: "Merger Review - PeakCo", company: "PeakCo Inc", assignee: "Tom Brown", status: "Active", priority: "High", due: "Jun 15, 2026" },
  { id: "C-2024-033", name: "Media Rights - Horizon", company: "Horizon Media", assignee: "Jake Lee", status: "Review", priority: "Medium", due: "Jun 10, 2026" },
  { id: "C-2024-032", name: "Compliance Audit - BrightPath", company: "BrightPath Health", assignee: "Sarah Miller", status: "Closed", priority: "Low", due: "Mar 31, 2026" },
];

const statusColors: Record<string, string> = {
  Active: "bg-emerald-100 text-emerald-700",
  Review: "bg-amber-100 text-amber-700",
  Closed: "bg-slate-100 text-slate-500",
};

const priorityColors: Record<string, string> = {
  High: "text-red-600",
  Medium: "text-amber-600",
  Low: "text-slate-400",
};

export default function CasesPage() {
  return (
    <div>
      <PageHeader
        title="Cases"
        description="Track and manage all active legal cases."
        action={
          <button className="flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 transition-colors">
            <Plus size={16} />
            New Case
          </button>
        }
      />

      {/* Toolbar */}
      <div className="flex items-center gap-3 mb-4">
        <div className="relative flex-1 max-w-sm">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Search cases..."
            className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-4 text-sm text-slate-800 placeholder:text-slate-400 focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-100"
          />
        </div>
        <button className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-600 hover:bg-slate-50 transition-colors">
          <Filter size={14} />
          Filter
        </button>
      </div>

      {/* Summary pills */}
      <div className="flex gap-2 mb-4">
        {["All", "Active", "Review", "Closed"].map((f) => (
          <button
            key={f}
            className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
              f === "All"
                ? "bg-indigo-600 text-white"
                : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
            }`}
          >
            {f}
          </button>
        ))}
      </div>

      <div className="rounded-xl bg-white border border-slate-200 shadow-xs">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-slate-200">
              <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Case ID</th>
              <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Name</th>
              <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Company</th>
              <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Assignee</th>
              <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Priority</th>
              <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Status</th>
              <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Due Date</th>
              <th className="px-6 py-3" />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-50">
            {cases.map((c) => (
              <tr key={c.id} className="hover:bg-slate-50 transition-colors">
                <td className="px-6 py-3.5 font-mono text-xs text-slate-500">{c.id}</td>
                <td className="px-6 py-3.5 font-medium text-slate-800">{c.name}</td>
                <td className="px-6 py-3.5 text-slate-500">{c.company}</td>
                <td className="px-6 py-3.5 text-slate-500">{c.assignee}</td>
                <td className={`px-6 py-3.5 text-xs font-semibold ${priorityColors[c.priority]}`}>{c.priority}</td>
                <td className="px-6 py-3.5">
                  <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${statusColors[c.status]}`}>
                    {c.status}
                  </span>
                </td>
                <td className="px-6 py-3.5 text-slate-500">{c.due}</td>
                <td className="px-6 py-3.5 text-right">
                  <button className="text-xs text-indigo-600 hover:text-indigo-700 font-medium">Open</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="px-6 py-3 border-t border-slate-100 text-xs text-slate-400">
          Showing {cases.length} of {cases.length} cases
        </div>
      </div>
    </div>
  );
}
