# Q-Hub Progress Log

## Completed Work

### Foundation
- [x] Next.js 16 project scaffolded (App Router, TypeScript, Tailwind CSS v4)
- [x] Supabase client set up at `src/lib/supabase/client.ts`
- [x] Dashboard layout with sidebar navigation
- [x] Sidebar links: Dashboard, Companies, Cases, Documents, Deadlines
- [x] `PageHeader` component (title, description, optional action button)
- [x] Root `/` redirects to `/dashboard`

### Companies (Step 1 + 2 — COMPLETE)
- [x] `companies` table connected to Supabase
- [x] `fetchCompanies()` helper
- [x] `insertCompany(name)` helper — inserts only `name`, no `id` or `created_at`
- [x] `updateCompany(id, name)` helper
- [x] `deleteCompany(id)` helper
- [x] Companies page: add form, list table, inline edit, delete with confirm
- [x] Loading, empty, and error states

### Cases (Step 3 — COMPLETE)
- [x] `fetchCases()` helper — joins `companies(name)` for company name display
- [x] `insertCase(fields)` helper — inserts `company_id`, `title`, `case_type`, `status`, `priority`, `due_date`
- [x] `updateCase(id, fields)` — updates title, case_type, status, priority, due_date
- [x] `deleteCase(id)` — deletes a case by id
- [x] Cases page: add form with all dropdowns, list table
- [x] Inline edit for title, type, status, priority, due_date (company stays read-only)
- [x] Delete with window.confirm guard
- [x] Company dropdown auto-selects first company
- [x] Loading, empty, and error states

### Documents (Step 4 — COMPLETE)
- [x] `CaseDocument` type — includes nested `cases(title, companies(name))` join
- [x] `fetchDocuments()` — joins cases and companies for display
- [x] `uploadFile(caseId, file)` — uploads to Supabase Storage bucket `documents`, path: `{caseId}/{timestamp}-{filename}`
- [x] `insertDocument(fields)` — inserts `case_id`, `name`, `file_path`, `file_type`, `file_size`
- [x] `deleteDocument(id, filePath)` — removes file from Storage then deletes DB record
- [x] `getFileUrl(filePath)` — creates 1-hour signed URL for private downloads
- [x] Documents page: upload form (case dropdown + file picker), document list
- [x] Download button: generates signed URL and opens in new tab
- [x] Delete with window.confirm guard
- [x] Loading, empty, and error states

### Deadlines (Step 5 — COMPLETE)
- [x] `Deadline` type — includes nested `cases(title, companies(name))` join
- [x] `fetchDeadlines()` — ordered by due_date ascending
- [x] `insertDeadline(fields)` — inserts `case_id`, `title`, `due_date`, `priority` only; `status` defaults to `pending` in DB
- [x] `updateDeadlineStatus(id, status)` — toggles between `pending` and `completed`
- [x] `deleteDeadline(id)` — hard delete
- [x] Deadlines page: add form, summary cards (pending / due soon / completed), upcoming table, completed table
- [x] `TimeLeftBadge` — color-coded: overdue (red), today (red), ≤2d (red), ≤7d (amber), otherwise slate
- [x] `parseLocalDate` — parses YYYY-MM-DD as local midnight to avoid timezone day-shift bugs
- [x] Mark done / Reopen / Delete actions
- [x] Rows with ≤2 days left highlighted in red tint
- [x] Loading and error states

### Dashboard (Step 6 — COMPLETE)
- [x] `fetchDashboardStats()` — 5 parallel Supabase count queries (no data fetched, just counts)
  - Total companies
  - Active cases (status != 'completed')
  - Total documents
  - Pending deadlines due within 7 days
  - Pending deadlines due within 48h (for the alert banner)
- [x] `fetchRecentCases(limit)` — last N cases with companies(name) join
- [x] `localDateStr()` — builds YYYY-MM-DD from local Date to avoid UTC day-shift (important for UTC+8)
- [x] Dashboard page converted from static server component to 'use client'
- [x] 4 stat cards with live counts
- [x] Recent cases table (last 5, real data)
- [x] 48h deadline alert banner — only renders when deadlinesDue48h > 0
- [x] Loading and error states

### Authentication (Step 7 — COMPLETE)
- [x] `signIn(email, password)` — calls `supabase.auth.signInWithPassword`
- [x] `signOut()` — calls `supabase.auth.signOut()`
- [x] `getCurrentUser()` — reads session via `supabase.auth.getSession()`
- [x] `src/proxy.ts` — route protection (replaces deprecated `middleware.ts`); reads `qhub-auth` cookie; redirects unauthenticated users to `/login`; redirects already-logged-in users away from `/login`
- [x] `src/app/(auth)/layout.tsx` — minimal passthrough layout for auth route group
- [x] `src/app/(auth)/login/page.tsx` — email + password form; on success sets `qhub-auth` cookie and redirects to `/dashboard`
- [x] `src/components/Sidebar.tsx` — now loads real user email from Supabase session; shows email initial in avatar; logout button clears cookie and redirects to `/login`

### Role-based Access Control (Step 8 — COMPLETE)
- [x] `Profile` type added to `client.ts` — `id`, `role` (admin/staff/client), `full_name`
- [x] `fetchUserProfile()` — reads profile row for the current session user
- [x] `src/lib/hooks.ts` — `useUserRole()` React hook wrapping `fetchUserProfile`
- [x] All 4 data pages (companies, cases, documents, deadlines) — add/upload forms hidden for `client` role; edit/delete/mark-done/reopen buttons hidden for `client` role
- [x] Sidebar — shows `full_name` from profile (falls back to email); shows role label under the name
- [x] **Supabase SQL required (see below):** `profiles` table + RLS policies must be created manually in the Supabase dashboard

### Client Portal (Step 9 — COMPLETE)
- [x] `Profile.company_id` added — links a client user to their company
- [x] `fetchUserProfile()` updated to include `company_id`
- [x] `fetchCompanyById(id)` — loads a single company row
- [x] `fetchCasesByCompany(companyId)` — cases filtered by company_id
- [x] `fetchDocumentsByCompany(companyId)` — two-step query: case IDs for company, then documents for those cases
- [x] `src/app/(portal)/layout.tsx` — clean layout with no sidebar, slate-50 background
- [x] `src/app/(portal)/portal/page.tsx` — sticky header (logo, company name, sign out); company heading with name/industry/welcome; read-only cases table; documents table with Download only
- [x] Login page updated — clients are redirected to `/portal` on sign-in; admin/staff go to `/dashboard`
- [x] **Supabase SQL required:** `ALTER TABLE profiles ADD COLUMN company_id uuid REFERENCES companies(id);` then set each client's company_id in the Supabase Table Editor

### Vercel Deployment Prep (Step 10 — COMPLETE)
- [x] `package.json` lint script fixed to `next lint`
- [x] `next.config.ts` verified — no extra config needed for Vercel (auto-detected as Next.js)
- [x] `.gitignore` already excludes `.env*`, `.next/`, `.vercel/`
- [x] `package.json` has `build` and `start` scripts Vercel requires
- [x] Final production build passes — 9 routes, 0 errors, 0 warnings

## Known Issues / Gaps (production checklist)
- RLS currently allows all authenticated users to read all data; client data isolation is UI-only until per-company RLS policies are added
- Vercel env vars must be set before first deployment: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`
