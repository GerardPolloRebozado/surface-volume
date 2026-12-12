import type { ErasureResult, GdprExport } from '@/data/contract'
import { PUBLIC_BACKEND_URL } from './api-client'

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

export async function downloadGdprExport(): Promise<void> {
  const data = await request<GdprExport>('/gdpr/export')
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `surface-volume-export-${new Date().toISOString().slice(0, 10)}.json`
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 0)
}

export function eraseAccount(): Promise<ErasureResult> {
  return request<ErasureResult>('/gdpr/erasure', { method: 'POST' })
}
