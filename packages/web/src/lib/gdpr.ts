import type { ErasureResult, GdprExport } from '@/data/contract'
import { apiError } from './api-error'
import { browserRequest } from './browser-api'

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await browserRequest(path, {
    ...init,
    headers: { 'content-type': 'application/json', ...(init?.headers ?? {}) },
  })
  if (!response.ok) throw await apiError(response)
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
