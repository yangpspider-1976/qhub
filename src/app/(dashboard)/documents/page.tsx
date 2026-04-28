import PageHeader from "@/components/PageHeader";
import { Upload, Search, FileText, FileImage, File } from "lucide-react";

const documents = [
  { id: 1, name: "Smith_vs_Acme_Complaint.pdf", type: "PDF", size: "1.2 MB", case: "C-2024-038", uploadedBy: "Sarah Miller", date: "Apr 25, 2026" },
  { id: 2, name: "TechStart_IP_Evidence.pdf", type: "PDF", size: "3.8 MB", case: "C-2024-037", uploadedBy: "Tom Brown", date: "Apr 22, 2026" },
  { id: 3, name: "GlobalTrade_Contract_v2.docx", type: "DOCX", size: "542 KB", case: "C-2024-036", uploadedBy: "Sarah Miller", date: "Apr 20, 2026" },
  { id: 4, name: "Nexus_Employment_Records.xlsx", type: "XLSX", size: "890 KB", case: "C-2024-035", uploadedBy: "Jake Lee", date: "Apr 18, 2026" },
  { id: 5, name: "PeakCo_Merger_Agreement.pdf", type: "PDF", size: "5.1 MB", case: "C-2024-034", uploadedBy: "Tom Brown", date: "Apr 15, 2026" },
  { id: 6, name: "Horizon_Rights_Exhibit_A.png", type: "PNG", size: "2.3 MB", case: "C-2024-033", uploadedBy: "Jake Lee", date: "Apr 12, 2026" },
  { id: 7, name: "BrightPath_Audit_Report.pdf", type: "PDF", size: "4.7 MB", case: "C-2024-032", uploadedBy: "Sarah Miller", date: "Apr 10, 2026" },
  { id: 8, name: "Smith_vs_Acme_Motion.docx", type: "DOCX", size: "210 KB", case: "C-2024-038", uploadedBy: "Tom Brown", date: "Apr 8, 2026" },
];

const typeConfig: Record<string, { icon: React.ElementType; color: string }> = {
  PDF: { icon: FileText, color: "text-red-500 bg-red-50" },
  DOCX: { icon: File, color: "text-blue-500 bg-blue-50" },
  XLSX: { icon: File, color: "text-emerald-500 bg-emerald-50" },
  PNG: { icon: FileImage, color: "text-violet-500 bg-violet-50" },
};

export default function DocumentsPage() {
  return (
    <div>
      <PageHeader
        title="Documents"
        description="All case documents and files in one place."
        action={
          <button className="flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 transition-colors">
            <Upload size={16} />
            Upload
          </button>
        }
      />

      {/* Search */}
      <div className="mb-4 relative max-w-sm">
        <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
        <input
          type="text"
          placeholder="Search documents..."
          className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-4 text-sm text-slate-800 placeholder:text-slate-400 focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-100"
        />
      </div>

      {/* Type filter pills */}
      <div className="flex gap-2 mb-4">
        {["All", "PDF", "DOCX", "XLSX", "PNG"].map((f) => (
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
              <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">File</th>
              <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Size</th>
              <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Case</th>
              <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Uploaded By</th>
              <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Date</th>
              <th className="px-6 py-3" />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-50">
            {documents.map((doc) => {
              const cfg = typeConfig[doc.type] ?? { icon: File, color: "text-slate-500 bg-slate-50" };
              const Icon = cfg.icon;
              return (
                <tr key={doc.id} className="hover:bg-slate-50 transition-colors">
                  <td className="px-6 py-3.5">
                    <div className="flex items-center gap-3">
                      <span className={`flex h-8 w-8 items-center justify-center rounded-lg text-xs font-bold ${cfg.color}`}>
                        <Icon size={16} />
                      </span>
                      <div>
                        <p className="font-medium text-slate-800 truncate max-w-xs">{doc.name}</p>
                        <p className="text-xs text-slate-400">{doc.type}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-6 py-3.5 text-slate-500">{doc.size}</td>
                  <td className="px-6 py-3.5 font-mono text-xs text-slate-500">{doc.case}</td>
                  <td className="px-6 py-3.5 text-slate-500">{doc.uploadedBy}</td>
                  <td className="px-6 py-3.5 text-slate-500">{doc.date}</td>
                  <td className="px-6 py-3.5 text-right">
                    <button className="text-xs text-indigo-600 hover:text-indigo-700 font-medium">Download</button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <div className="px-6 py-3 border-t border-slate-100 text-xs text-slate-400">
          {documents.length} documents · {documents.filter((d) => d.type === "PDF").length} PDFs
        </div>
      </div>
    </div>
  );
}
