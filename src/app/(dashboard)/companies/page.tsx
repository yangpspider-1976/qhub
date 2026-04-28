import PageHeader from "@/components/PageHeader";
import { Plus, Search } from "lucide-react";

const companies = [
  { id: 1, name: "Acme Corp", industry: "Manufacturing", cases: 5, contact: "alice@acme.com", status: "Active" },
  { id: 2, name: "TechStart Inc", industry: "Technology", cases: 3, contact: "bob@techstart.io", status: "Active" },
  { id: 3, name: "GlobalTrade Ltd", industry: "Trade & Logistics", cases: 2, contact: "carol@globaltrade.com", status: "Active" },
  { id: 4, name: "Nexus Solutions", industry: "Consulting", cases: 4, contact: "dan@nexus.co", status: "Inactive" },
  { id: 5, name: "PeakCo Inc", industry: "Finance", cases: 1, contact: "emma@peakco.com", status: "Active" },
  { id: 6, name: "Horizon Media", industry: "Media & Entertainment", cases: 2, contact: "frank@horizon.tv", status: "Active" },
  { id: 7, name: "BrightPath Health", industry: "Healthcare", cases: 3, contact: "grace@brightpath.com", status: "Inactive" },
  { id: 8, name: "Apex Retail", industry: "Retail", cases: 1, contact: "henry@apexretail.com", status: "Active" },
];

const statusColors: Record<string, string> = {
  Active: "bg-emerald-100 text-emerald-700",
  Inactive: "bg-slate-100 text-slate-500",
};

export default function CompaniesPage() {
  return (
    <div>
      <PageHeader
        title="Companies"
        description="Manage your client companies and their associated cases."
        action={
          <button className="flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 transition-colors">
            <Plus size={16} />
            Add Company
          </button>
        }
      />

      {/* Search */}
      <div className="mb-4 relative max-w-sm">
        <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
        <input
          type="text"
          placeholder="Search companies..."
          className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-4 text-sm text-slate-800 placeholder:text-slate-400 focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-100"
        />
      </div>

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
                <td className="px-6 py-4">
                  <div className="flex items-center gap-3">
                    <div className="h-8 w-8 rounded-full bg-indigo-100 flex items-center justify-center text-xs font-bold text-indigo-600">
                      {co.name.charAt(0)}
                    </div>
                    <span className="font-medium text-slate-800">{co.name}</span>
                  </div>
                </td>
                <td className="px-6 py-4 text-slate-500">{co.industry}</td>
                <td className="px-6 py-4 text-slate-700">{co.cases}</td>
                <td className="px-6 py-4 text-slate-500">{co.contact}</td>
                <td className="px-6 py-4">
                  <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${statusColors[co.status]}`}>
                    {co.status}
                  </span>
                </td>
                <td className="px-6 py-4 text-right">
                  <button className="text-xs text-indigo-600 hover:text-indigo-700 font-medium">View</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="px-6 py-3 border-t border-slate-100 text-xs text-slate-400">
          Showing {companies.length} of {companies.length} companies
        </div>
      </div>
    </div>
  );
}
