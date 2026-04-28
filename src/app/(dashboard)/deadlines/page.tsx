import PageHeader from "@/components/PageHeader";
import { Plus, CalendarClock, AlertTriangle, Clock, CheckCircle2 } from "lucide-react";

const deadlines = [
  { id: 1, title: "File Motion to Dismiss", case: "C-2024-038", caseLabel: "Smith vs. Acme Corp", due: "Apr 30, 2026", daysLeft: 2, priority: "High", status: "Pending" },
  { id: 2, title: "Submit Expert Witness List", case: "C-2024-037", caseLabel: "IP Infringement - TechStart", due: "May 3, 2026", daysLeft: 5, priority: "High", status: "Pending" },
  { id: 3, title: "Discovery Response Deadline", case: "C-2024-036", caseLabel: "Contract Dispute - GlobalTrade", due: "May 10, 2026", daysLeft: 12, priority: "Medium", status: "Pending" },
  { id: 4, title: "Mediation Session", case: "C-2024-034", caseLabel: "Merger Review - PeakCo", due: "May 15, 2026", daysLeft: 17, priority: "Medium", status: "Pending" },
  { id: 5, title: "Trial Prep Submission", case: "C-2024-038", caseLabel: "Smith vs. Acme Corp", due: "May 20, 2026", daysLeft: 22, priority: "High", status: "Pending" },
  { id: 6, title: "Compliance Report - BrightPath", case: "C-2024-032", caseLabel: "Compliance Audit - BrightPath", due: "Mar 31, 2026", daysLeft: -28, priority: "Low", status: "Completed" },
  { id: 7, title: "Settlement Offer Response", case: "C-2024-035", caseLabel: "Employment Claim - Nexus", due: "Apr 10, 2026", daysLeft: -18, priority: "Medium", status: "Completed" },
];

const priorityColors: Record<string, string> = {
  High: "bg-red-100 text-red-700",
  Medium: "bg-amber-100 text-amber-700",
  Low: "bg-slate-100 text-slate-500",
};

function DaysLeftBadge({ daysLeft, status }: { daysLeft: number; status: string }) {
  if (status === "Completed") {
    return (
      <span className="flex items-center gap-1 text-emerald-600 text-xs font-medium">
        <CheckCircle2 size={14} /> Done
      </span>
    );
  }
  if (daysLeft <= 0) {
    return (
      <span className="flex items-center gap-1 text-red-600 text-xs font-semibold">
        <AlertTriangle size={14} /> Overdue
      </span>
    );
  }
  if (daysLeft <= 3) {
    return (
      <span className="flex items-center gap-1 text-red-500 text-xs font-semibold">
        <Clock size={14} /> {daysLeft}d left
      </span>
    );
  }
  return (
    <span className="text-slate-500 text-xs">{daysLeft}d left</span>
  );
}

export default function DeadlinesPage() {
  const upcoming = deadlines.filter((d) => d.status === "Pending");
  const completed = deadlines.filter((d) => d.status === "Completed");

  return (
    <div>
      <PageHeader
        title="Deadlines"
        description="Track all case deadlines and court dates."
        action={
          <button className="flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 transition-colors">
            <Plus size={16} />
            Add Deadline
          </button>
        }
      />

      {/* Summary cards */}
      <div className="grid grid-cols-3 gap-4 mb-6">
        <div className="rounded-xl bg-white border border-slate-200 p-4 shadow-xs">
          <p className="text-xs text-slate-500 font-medium">Total Pending</p>
          <p className="text-2xl font-bold text-slate-900 mt-1">{upcoming.length}</p>
        </div>
        <div className="rounded-xl bg-red-50 border border-red-200 p-4 shadow-xs">
          <p className="text-xs text-red-600 font-medium">Due in 48h</p>
          <p className="text-2xl font-bold text-red-700 mt-1">{upcoming.filter((d) => d.daysLeft <= 2).length}</p>
        </div>
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-4 shadow-xs">
          <p className="text-xs text-emerald-600 font-medium">Completed</p>
          <p className="text-2xl font-bold text-emerald-700 mt-1">{completed.length}</p>
        </div>
      </div>

      {/* Upcoming deadlines */}
      <div className="rounded-xl bg-white border border-slate-200 shadow-xs mb-4">
        <div className="flex items-center gap-2 px-6 py-4 border-b border-slate-200">
          <CalendarClock size={16} className="text-slate-400" />
          <h2 className="text-base font-semibold text-slate-900">Upcoming</h2>
        </div>
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-slate-100">
              <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Deadline</th>
              <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Case</th>
              <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Due Date</th>
              <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Time Left</th>
              <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Priority</th>
              <th className="px-6 py-3" />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-50">
            {upcoming.sort((a, b) => a.daysLeft - b.daysLeft).map((d) => (
              <tr key={d.id} className={`hover:bg-slate-50 transition-colors ${d.daysLeft <= 2 ? "bg-red-50/40" : ""}`}>
                <td className="px-6 py-3.5 font-medium text-slate-800">{d.title}</td>
                <td className="px-6 py-3.5">
                  <div>
                    <p className="font-mono text-xs text-slate-500">{d.case}</p>
                    <p className="text-xs text-slate-400 truncate max-w-[160px]">{d.caseLabel}</p>
                  </div>
                </td>
                <td className="px-6 py-3.5 text-slate-600">{d.due}</td>
                <td className="px-6 py-3.5">
                  <DaysLeftBadge daysLeft={d.daysLeft} status={d.status} />
                </td>
                <td className="px-6 py-3.5">
                  <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${priorityColors[d.priority]}`}>
                    {d.priority}
                  </span>
                </td>
                <td className="px-6 py-3.5 text-right">
                  <button className="text-xs text-indigo-600 hover:text-indigo-700 font-medium">Mark done</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Completed */}
      <div className="rounded-xl bg-white border border-slate-200 shadow-xs">
        <div className="flex items-center gap-2 px-6 py-4 border-b border-slate-200">
          <CheckCircle2 size={16} className="text-slate-400" />
          <h2 className="text-base font-semibold text-slate-900">Completed</h2>
        </div>
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-slate-100">
              <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Deadline</th>
              <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Case</th>
              <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Was Due</th>
              <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-50">
            {completed.map((d) => (
              <tr key={d.id} className="hover:bg-slate-50 transition-colors opacity-70">
                <td className="px-6 py-3.5 text-slate-600 line-through">{d.title}</td>
                <td className="px-6 py-3.5 font-mono text-xs text-slate-400">{d.case}</td>
                <td className="px-6 py-3.5 text-slate-400">{d.due}</td>
                <td className="px-6 py-3.5">
                  <DaysLeftBadge daysLeft={d.daysLeft} status={d.status} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
