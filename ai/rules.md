# Q-Hub Development Rules

These rules apply to every coding session on this project. Never break them.

---

## Supabase Insert Rules
- **Never manually insert `id`** — Supabase generates it via `gen_random_uuid()`
- **Never manually insert `created_at`** — Supabase sets it via `DEFAULT NOW()`
- **Only insert actual form fields** — build the insert object from what the user typed, nothing else
- **Never send `null` for optional fields** — omit the key entirely if the value is empty

## Code Style Rules
- Keep code **beginner-friendly** — clear variable names, no unnecessary abstractions
- **No premature abstraction** — don't create helpers or HOCs unless the same code is used 3+ times
- Prefer `useState` + `useEffect` + direct Supabase calls over complex state libraries
- All data pages must be `'use client'` components for the MVP
- Always show **loading**, **error**, and **empty** states in every data page

## Workflow Rules
- **Work one feature at a time** — finish and build-check before starting the next
- **Run `npm run build` after every change** — fix all TypeScript and build errors before moving on
- **Update `ai/progress.md`** after completing a task (mark it done)
- **Update `ai/tasks.md`** after completing a task (move to completed section)
- **Never expose `.env.local`** — never print or log env var values

## Database Rules
- RLS is **disabled** for MVP speed — this is intentional and temporary
- Every table must have `id uuid DEFAULT gen_random_uuid() PRIMARY KEY`
- Every table must have `created_at timestamptz DEFAULT NOW()`
- Use `uuid` foreign keys to reference other tables

## Security Rules (for post-MVP)
- Enable RLS before going to production
- Add `profiles` table for role management before enabling auth
- Never store secrets in client-side code

## Import / Type Rules
- All Supabase helpers live in `src/lib/supabase/client.ts`
- Export types from `client.ts` alongside their helper functions
- Use TypeScript types for all Supabase query results
