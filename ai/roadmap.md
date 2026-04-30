# Q-Hub MVP Roadmap

## Project
Q-Hub is a SaaS MVP for managing foreign entrepreneur business operations in the Philippines.
It handles companies, legal/visa/incorporation cases, documents, and deadlines.

## Tech Stack
- Next.js 16 (App Router, TypeScript)
- Tailwind CSS v4
- Supabase (Postgres + Storage + Auth)
- Vercel (deployment — later)

## MVP Steps

| # | Feature | Status |
|---|---------|--------|
| 1 | Fix company creation completely | ✅ Done |
| 2 | Add company edit / delete | ✅ Done |
| 3 | Cases table + full case management | ✅ Done |
| 4 | Documents table + document management | ✅ Done |
| 5 | Deadlines table + deadline tracking | ✅ Done |
| 6 | Dashboard summary (live counts) | ✅ Done |
| 7 | Basic authentication (Supabase Auth) | ✅ Done |
| 8 | Role-based access control | ✅ Done |
| 9 | Client portal (read-only, separate route) | ✅ Done |
| 10 | Vercel deployment prep | ✅ Done |

## Notes
- RLS is disabled for MVP speed. Enable before going to production.
- Supabase anon key is safe for MVP as long as RLS is planned.
- Authentication must be done before enabling RLS.
