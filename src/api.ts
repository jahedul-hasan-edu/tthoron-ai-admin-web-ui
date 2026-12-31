// Admin API client (/admin/v1). Sessions end after 30 min idle or 8 h; a 401 signs the console out.

const BASE = ((import.meta.env.VITE_ADMIN_API_URL as string | undefined) ?? '').replace(/\/$/, '')

export class ApiError extends Error {
  code: string
  status: number
  data: Record<string, unknown>
  constructor(status: number, data: Record<string, unknown>) {
    super(String(data.title ?? 'Request failed'))
    this.status = status
    this.code = String(data.code ?? 'unknown')
    this.data = data
  }
}

/** Credits with up to one decimal (1 credit = 1000 mc). */
export const credits = (mc: number) => {
  const c = mc / 1000
  return c >= 100 ? Math.floor(c).toLocaleString('en-IN') : c.toLocaleString('en-IN', { maximumFractionDigits: 1 })
}
/** BDT with lakh grouping (৳1,00,000). */
export const taka = (poisha: number) => '৳' + (poisha / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })

const KEY = 'tthoron.admin'

let token: string | null = sessionStorage.getItem(KEY)
const listeners = new Set<() => void>()

/** The session as the server sees it: it ends idleS seconds after `active`, the last request that wasn't background. */
export const session: { idleS: number; active: number; ended: 'idle' | 'ended' | null } = { idleS: 1800, active: Date.now(), ended: null }

/** ended says why the session is over, for the sign-in page; leave it out when the admin signs out. */
export function setAdminToken(t: string | null, ended: 'idle' | 'ended' | null = null) {
  token = t
  session.ended = ended
  if (t) session.active = Date.now()
  if (t) sessionStorage.setItem(KEY, t)
  else sessionStorage.removeItem(KEY)
  listeners.forEach((l) => l())
}
export const adminToken = () => token
export function onAdminAuth(fn: () => void) {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}

/** background: the console asks by itself (polling), so it doesn't count as the admin being active. */
export async function aapi<T>(path: string, { background, ...init }: RequestInit & { background?: boolean } = {}): Promise<T> {
  const headers = new Headers(init.headers)
  const sent = token
  const at = Date.now()
  if (background) headers.set('X-Background', '1')
  if (init.body) headers.set('Content-Type', 'application/json')
  if (sent) headers.set('Authorization', `Bearer ${sent}`)
  const r = await fetch(`${BASE}/admin/v1${path}`, { ...init, headers })
  const data = await r.json().catch(() => ({ title: r.statusText }))
  if (sent && sent === token) {
    if (r.status === 401) setAdminToken(null, at - session.active > (session.idleS - 5) * 1000 ? 'idle' : 'ended')
    else if (!background) session.active = Math.max(session.active, at)
  }
  if (!r.ok) throw new ApiError(r.status, data)
  return data as T
}

export const apost = <T>(path: string, body: unknown = {}) => aapi<T>(path, { method: 'POST', body: JSON.stringify(body) })
export const aput = <T>(path: string, body: unknown) => aapi<T>(path, { method: 'PUT', body: JSON.stringify(body) })
export const apatch = <T>(path: string, body: unknown) => aapi<T>(path, { method: 'PATCH', body: JSON.stringify(body) })
export const adelete = <T>(path: string, body: unknown = {}) => aapi<T>(path, { method: 'DELETE', body: JSON.stringify(body) })

/** Result of every mutation: done now, or queued for a second admin. */
export type Mutation = { status: 'executed' | 'pending_approval' | 'failed' | 'rejected'; approval_id?: string; result?: unknown; error?: string }

export type Me = { id: string; email: string; roles: string[]; permissions: string[]; env: string; idle_timeout_s: number; idle_left_s: number }

/** Result of inviting an admin. setup_url is empty when the API doesn't know the console's address. */
export type Invitation = { admin_id: string; email_sent: boolean; setup_url: string }

/** One page of a server-side table (see backend admin/listing.go). total comes with the first page only. */
export type Page<T> = { items: T[]; next_cursor?: string; total?: number; sort?: string; order?: 'asc' | 'desc' }

export type FilterOp = 'eq' | 'ne' | 'contains' | 'starts' | 'ends' | 'in' | 'nin' | 'gt' | 'gte' | 'lt' | 'lte' | 'between' | 'null' | 'notnull'
export type Filter = { field: string; op: FilterOp; value?: unknown }

export const qs = (o: Record<string, string | number | undefined>) => {
  const p = new URLSearchParams()
  for (const [k, v] of Object.entries(o)) if (v !== undefined && v !== '') p.set(k, String(v))
  const s = p.toString()
  return s ? '?' + s : ''
}

export const when = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—'
export const short = (id?: string | null) => (id ? id.slice(0, 8) + '…' + id.slice(-4) : '—')
