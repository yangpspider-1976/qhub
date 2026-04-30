import { createClient } from '@supabase/supabase-js'

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!

// The single shared Supabase client instance
export const supabase = createClient(supabaseUrl, supabaseAnonKey)

// Helper — call this anywhere you need the client
export function getSupabaseClient() {
  return supabase
}

// --- Types ---

export type Company = {
  id: string
  name: string
  industry: string | null
  cases: number | null
  contact: string | null
  status: string | null
}

export type Case = {
  id: string
  title: string
  company_id: string
  case_type: string
  status: string
  priority: string
  due_date: string | null
  created_at: string
  companies: { name: string } | null
}

export type Deadline = {
  id: string
  case_id: string
  title: string
  due_date: string       // YYYY-MM-DD
  priority: string       // low / normal / high / urgent
  status: string         // pending / completed
  created_at: string
  cases: {
    title: string
    companies: { name: string } | null
  } | null
}

// "Document" conflicts with the DOM global, so we use CaseDocument
export type CaseDocument = {
  id: string
  case_id: string
  name: string
  file_path: string
  file_type: string | null
  file_size: string | null
  created_at: string
  cases: {
    title: string
    companies: { name: string } | null
  } | null
}

// --- Queries ---

export async function fetchCompanies(): Promise<{
  data: Company[] | null
  error: string | null
}> {
  const { data, error } = await supabase.from('companies').select('*')

  if (error) {
    return { data: null, error: error.message }
  }

  return { data, error: null }
}

export async function insertCompany(name: string): Promise<{ error: string | null }> {
  const { error } = await supabase.from('companies').insert({ name })
  if (error) return { error: error.message }
  return { error: null }
}

export async function updateCompany(id: string, name: string): Promise<{ error: string | null }> {
  const { error } = await supabase
    .from('companies')
    .update({ name })
    .eq('id', id)
  if (error) return { error: error.message }
  return { error: null }
}

export async function deleteCompany(id: string): Promise<{ error: string | null }> {
  const { error } = await supabase
    .from('companies')
    .delete()
    .eq('id', id)
  if (error) return { error: error.message }
  return { error: null }
}

export async function fetchCases(): Promise<{
  data: Case[] | null
  error: string | null
}> {
  const { data, error } = await supabase
    .from('cases')
    .select('*, companies(name)')
    .order('created_at', { ascending: false })

  if (error) {
    return { data: null, error: error.message }
  }

  return { data, error: null }
}

export async function insertCase(fields: {
  company_id: string
  title: string
  case_type: string
  status: string
  priority: string
  due_date?: string
}): Promise<{ error: string | null }> {
  const { error } = await supabase.from('cases').insert(fields)
  if (error) return { error: error.message }
  return { error: null }
}

export async function updateCase(
  id: string,
  fields: {
    title: string
    case_type: string
    status: string
    priority: string
    due_date: string | null
  }
): Promise<{ error: string | null }> {
  const { error } = await supabase
    .from('cases')
    .update(fields)
    .eq('id', id)
  if (error) return { error: error.message }
  return { error: null }
}

export async function deleteCase(id: string): Promise<{ error: string | null }> {
  const { error } = await supabase
    .from('cases')
    .delete()
    .eq('id', id)
  if (error) return { error: error.message }
  return { error: null }
}

// --- Documents ---

export async function fetchDocuments(): Promise<{
  data: CaseDocument[] | null
  error: string | null
}> {
  const { data, error } = await supabase
    .from('documents')
    .select('*, cases(title, companies(name))')
    .order('created_at', { ascending: false })
  if (error) return { data: null, error: error.message }
  return { data: data as CaseDocument[], error: null }
}

export async function uploadFile(
  caseId: string,
  file: File
): Promise<{ path: string | null; error: string | null }> {
  const path = `${caseId}/${Date.now()}-${file.name}`
  const { data, error } = await supabase.storage
    .from('documents')
    .upload(path, file, { cacheControl: '3600', upsert: false })
  if (error) return { path: null, error: error.message }
  return { path: data.path, error: null }
}

export async function insertDocument(fields: {
  case_id: string
  name: string
  file_path: string
  file_type: string
  file_size: string
}): Promise<{ error: string | null }> {
  const { error } = await supabase.from('documents').insert(fields)
  if (error) return { error: error.message }
  return { error: null }
}

export async function deleteDocument(
  id: string,
  filePath: string
): Promise<{ error: string | null }> {
  const { error: storageError } = await supabase.storage
    .from('documents')
    .remove([filePath])
  if (storageError) return { error: storageError.message }

  const { error } = await supabase.from('documents').delete().eq('id', id)
  if (error) return { error: error.message }
  return { error: null }
}

export async function getFileUrl(filePath: string): Promise<string | null> {
  const { data, error } = await supabase.storage
    .from('documents')
    .createSignedUrl(filePath, 60 * 60) // valid for 1 hour
  if (error || !data) return null
  return data.signedUrl
}

// --- Profiles ---

export type Profile = {
  id: string
  role: 'admin' | 'staff' | 'client'
  full_name: string | null
  company_id: string | null
}

export async function fetchUserProfile(): Promise<{
  data: Profile | null
  error: string | null
}> {
  const { data: sessionData } = await supabase.auth.getSession()
  const userId = sessionData.session?.user?.id
  if (!userId) return { data: null, error: 'Not authenticated' }

  const { data, error } = await supabase
    .from('profiles')
    .select('id, role, full_name, company_id')
    .eq('id', userId)
    .single()

  if (error) return { data: null, error: error.message }
  return { data: data as Profile, error: null }
}

export async function fetchCompanyById(id: string): Promise<{
  data: Company | null
  error: string | null
}> {
  const { data, error } = await supabase
    .from('companies')
    .select('*')
    .eq('id', id)
    .single()
  if (error) return { data: null, error: error.message }
  return { data, error: null }
}

export async function fetchCasesByCompany(companyId: string): Promise<{
  data: Case[] | null
  error: string | null
}> {
  const { data, error } = await supabase
    .from('cases')
    .select('*, companies(name)')
    .eq('company_id', companyId)
    .order('created_at', { ascending: false })
  if (error) return { data: null, error: error.message }
  return { data, error: null }
}

export async function fetchDocumentsByCompany(companyId: string): Promise<{
  data: CaseDocument[] | null
  error: string | null
}> {
  // Two-step: get case IDs for this company, then fetch matching documents
  const { data: casesData, error: casesError } = await supabase
    .from('cases')
    .select('id')
    .eq('company_id', companyId)
  if (casesError) return { data: null, error: casesError.message }

  const caseIds = casesData?.map((c) => c.id) ?? []
  if (caseIds.length === 0) return { data: [], error: null }

  const { data, error } = await supabase
    .from('documents')
    .select('*, cases(title, companies(name))')
    .in('case_id', caseIds)
    .order('created_at', { ascending: false })
  if (error) return { data: null, error: error.message }
  return { data: data as CaseDocument[], error: null }
}

// --- Auth ---

export async function signIn(
  email: string,
  password: string
): Promise<{ error: string | null }> {
  const { error } = await supabase.auth.signInWithPassword({ email, password })
  if (error) return { error: error.message }
  return { error: null }
}

export async function signOut(): Promise<void> {
  await supabase.auth.signOut()
}

export async function getCurrentUser(): Promise<{
  id: string | null
  email: string | null
}> {
  const { data } = await supabase.auth.getSession()
  const user = data.session?.user
  return { id: user?.id ?? null, email: user?.email ?? null }
}

// --- Dashboard ---

// Build a YYYY-MM-DD string from a local Date (avoids UTC/local day-shift)
function localDateStr(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export async function fetchDashboardStats(): Promise<{
  data: {
    companies: number
    activeCases: number
    documents: number
    upcomingDeadlines: number
    deadlinesDue48h: number
  } | null
  error: string | null
}> {
  const today = new Date()
  const in2Days = new Date(today); in2Days.setDate(today.getDate() + 2)
  const in7Days = new Date(today); in7Days.setDate(today.getDate() + 7)

  const [companiesRes, casesRes, docsRes, deadlines7Res, deadlines2Res] = await Promise.all([
    supabase.from('companies').select('*', { count: 'exact', head: true }),
    supabase.from('cases').select('*', { count: 'exact', head: true }).neq('status', 'completed'),
    supabase.from('documents').select('*', { count: 'exact', head: true }),
    supabase.from('deadlines').select('*', { count: 'exact', head: true })
      .eq('status', 'pending').lte('due_date', localDateStr(in7Days)),
    supabase.from('deadlines').select('*', { count: 'exact', head: true })
      .eq('status', 'pending').lte('due_date', localDateStr(in2Days)),
  ])

  const firstError = [
    companiesRes.error, casesRes.error, docsRes.error,
    deadlines7Res.error, deadlines2Res.error,
  ].find(Boolean)
  if (firstError) return { data: null, error: firstError.message }

  return {
    data: {
      companies:          companiesRes.count  ?? 0,
      activeCases:        casesRes.count      ?? 0,
      documents:          docsRes.count       ?? 0,
      upcomingDeadlines:  deadlines7Res.count ?? 0,
      deadlinesDue48h:    deadlines2Res.count ?? 0,
    },
    error: null,
  }
}

export async function fetchRecentCases(limit = 5): Promise<{
  data: Case[] | null
  error: string | null
}> {
  const { data, error } = await supabase
    .from('cases')
    .select('*, companies(name)')
    .order('created_at', { ascending: false })
    .limit(limit)
  if (error) return { data: null, error: error.message }
  return { data, error: null }
}

// --- Deadlines ---

export async function fetchDeadlines(): Promise<{
  data: Deadline[] | null
  error: string | null
}> {
  const { data, error } = await supabase
    .from('deadlines')
    .select('*, cases(title, companies(name))')
    .order('due_date', { ascending: true })
  if (error) return { data: null, error: error.message }
  return { data: data as Deadline[], error: null }
}

export async function insertDeadline(fields: {
  case_id: string
  title: string
  due_date: string
  priority: string
}): Promise<{ error: string | null }> {
  // status defaults to 'pending' in the database — do not send it here
  const { error } = await supabase.from('deadlines').insert(fields)
  if (error) return { error: error.message }
  return { error: null }
}

export async function updateDeadlineStatus(
  id: string,
  status: 'pending' | 'completed'
): Promise<{ error: string | null }> {
  const { error } = await supabase
    .from('deadlines')
    .update({ status })
    .eq('id', id)
  if (error) return { error: error.message }
  return { error: null }
}

export async function deleteDeadline(id: string): Promise<{ error: string | null }> {
  const { error } = await supabase.from('deadlines').delete().eq('id', id)
  if (error) return { error: error.message }
  return { error: null }
}
