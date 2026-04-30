# Q-Hub — Session Start Instructions

Every new Claude Code session working on this project must follow these steps before writing any code.

---

## Step 1 — Read the AI state files

Read all files in the `/ai` folder in this order:

1. `ai/rules.md` — understand what you must never break
2. `ai/roadmap.md` — understand the full MVP plan
3. `ai/progress.md` — understand what is already done
4. `ai/tasks.md` — find the next unfinished task

---

## Step 2 — Inspect the codebase

Read the key files to understand current state:

- `src/lib/supabase/client.ts` — all DB helpers and types
- `src/app/(dashboard)/companies/page.tsx` — companies UI
- `src/app/(dashboard)/cases/page.tsx` — cases UI
- `src/app/(dashboard)/documents/page.tsx` — documents UI
- `src/app/(dashboard)/deadlines/page.tsx` — deadlines UI
- `src/app/(dashboard)/dashboard/page.tsx` — dashboard UI

---

## Step 3 — Continue from the next unfinished task

- Look at `ai/tasks.md` under **🔶 In Progress** first
- If nothing is in progress, take the first item under **⬜ Up Next**
- Do **not** repeat work that is marked done in `ai/progress.md`
- Do **not** skip ahead to a later feature without user approval

---

## Step 4 — Follow the workflow

For every task:

1. Implement the feature (follow `ai/rules.md` strictly)
2. Run `npm run build`
3. Fix any TypeScript or build errors
4. Explain what changed
5. Update `ai/progress.md` — mark completed items with `[x]`
6. Update `ai/tasks.md` — move completed tasks to the ✅ section
7. Suggest the next step and wait for approval before starting it

---

## Key facts to remember

| Thing | Value |
|-------|-------|
| Framework | Next.js 16, App Router |
| Language | TypeScript |
| Styling | Tailwind CSS v4 |
| Database | Supabase (Postgres) |
| DB client | `src/lib/supabase/client.ts` |
| RLS | Disabled for MVP |
| Deployment | Vercel (not yet) |
| Never insert | `id`, `created_at` |

---

## How to run the project

```bash
npm run dev      # start dev server (http://localhost:3000)
npm run build    # production build check (run after every change)
```
