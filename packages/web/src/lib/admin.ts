import type {
  AdminApp,
  AdminAuditEntry,
  AdminUser,
  AdminUserInspection,
  AdminUserPage,
  AdminUserRole,
} from '@/data/contract'
import { PUBLIC_BACKEND_URL } from './api-client'

export interface AdminUserQuery {
  q?: string
  status?: string
  role?: string
  offset?: number
  limit?: number
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${PUBLIC_BACKEND_URL}${path}`, {
    ...init,
    headers: { 'content-type': 'application/json', ...(init?.headers ?? {}) },
    credentials: 'include',
  })
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { message?: string | string[] } | null
    const message = Array.isArray(body?.message) ? body?.message.join(', ') : body?.message
    throw new Error(message ?? `Request failed (${response.status})`)
  }
  return (await response.json()) as T
}

async function serverRequest<T>(path: string, token: string, backend: string): Promise<T> {
  const response = await fetch(`${backend}${path}`, {
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
  })
  if (!response.ok) throw new Error(`Request failed (${response.status})`)
  return (await response.json()) as T
}

export function userQueryString(query: AdminUserQuery): string {
  const params = new URLSearchParams()
  const q = query.q?.trim()
  if (q) params.set('q', q)
  if (query.status) params.set('status', query.status)
  if (query.role) params.set('role', query.role)
  if (query.offset) params.set('offset', String(query.offset))
  if (query.limit) params.set('limit', String(query.limit))
  const text = params.toString()
  return text ? `?${text}` : ''
}

export const fetchAdminUsers = (
  token: string,
  backend: string,
  query: AdminUserQuery = {},
): Promise<AdminUserPage> => serverRequest(`/admin/users${userQueryString(query)}`, token, backend)

export const listAdminUsers = (query: AdminUserQuery): Promise<AdminUserPage> =>
  request(`/admin/users${userQueryString(query)}`)

export const fetchAdminApps = (token: string, backend: string): Promise<AdminApp[]> =>
  serverRequest('/admin/apps', token, backend)

export const fetchAdminAudit = (token: string, backend: string): Promise<AdminAuditEntry[]> =>
  serverRequest('/admin/audit?limit=50', token, backend)

export const fetchAuditPage = (before?: string): Promise<AdminAuditEntry[]> =>
  request(`/admin/audit?limit=50${before ? `&before=${encodeURIComponent(before)}` : ''}`)

export const inspectUser = (id: string): Promise<AdminUserInspection> =>
  request(`/admin/users/${encodeURIComponent(id)}`)

export const suspendUser = (id: string, reason: string): Promise<AdminUser & { notified: boolean }> =>
  request(`/admin/users/${encodeURIComponent(id)}/suspend`, {
    method: 'POST',
    body: JSON.stringify({ reason }),
  })

export const reactivateUser = (id: string): Promise<AdminUser> =>
  request(`/admin/users/${encodeURIComponent(id)}/reactivate`, { method: 'POST' })

export const setUserRole = (id: string, role: AdminUserRole): Promise<AdminUser> =>
  request(`/admin/users/${encodeURIComponent(id)}/role`, {
    method: 'POST',
    body: JSON.stringify({ role }),
  })

export const setAppDisabled = (appId: string, disabled: boolean): Promise<AdminApp> =>
  request(`/admin/apps/${encodeURIComponent(appId)}/${disabled ? 'disable' : 'enable'}`, {
    method: 'POST',
  })
