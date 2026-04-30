# Q-Hub Task Queue

Tasks are listed in priority order. Complete one at a time, then update this file and progress.md.

---

## 🏁 MVP Complete

All 10 roadmap steps are done. The next phase is production hardening and post-MVP features.

---

## ⬜ Post-MVP (when ready)

### Production hardening
- [ ] Update RLS policies so clients can only read their own company's data (replace permissive SELECT policies with per-company filters)
- [ ] Smoke test all routes on Vercel after deployment
- [ ] Verify Supabase Storage bucket permissions (currently public read?)

### Nice-to-haves
- [ ] Search/filter on Companies, Cases, Deadlines pages (search input is already wired in UI)
- [ ] Deadline edit (currently only add/delete — no inline edit)
- [ ] Email notifications for upcoming deadlines
- [ ] Staff can be assigned to specific companies (multi-tenancy)

---

## ✅ Completed Tasks
- [x] Scaffold Next.js project
- [x] Set up Supabase client
- [x] Build dashboard layout + sidebar
- [x] Companies page — create, read, inline edit, delete
- [x] Cases page — create, read, inline edit, delete (full CRUD)
- [x] Documents page — upload to Storage, list with download + delete
- [x] Deadlines page — full CRUD, mark done/reopen, time-left badges, summary cards
- [x] Dashboard — live stat counts, real recent cases, 48h alert banner
- [x] Authentication — login page, proxy route guard, sidebar logout + real user email
- [x] Role-based access — profiles table, useUserRole hook, UI gating on all 4 data pages
- [x] Client portal — /portal route, read-only cases + documents, role-based login redirect
- [x] Vercel deployment prep — lint script, config verified, final clean build
