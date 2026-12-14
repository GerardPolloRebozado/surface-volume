import type { TemplateEntry, TemplateFile } from '@/data/contract'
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

export function listTemplates(): Promise<TemplateEntry[]> {
  return request<TemplateEntry[]>('/templates')
}

export function exportTemplate(workflowId: string): Promise<TemplateFile> {
  return request<TemplateFile>('/templates/export', {
    method: 'POST',
    body: JSON.stringify({ workflowId }),
  })
}

export async function downloadTemplate(workflowId: string): Promise<void> {
  const file = await exportTemplate(workflowId)
  const blob = new Blob([JSON.stringify(file, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `${file.title.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'template'}.json`
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 0)
}

export function importTemplate(file: TemplateFile): Promise<TemplateEntry> {
  return request<TemplateEntry>('/templates/import', {
    method: 'POST',
    body: JSON.stringify({ file }),
  })
}

export function useTemplate(id: string): Promise<unknown> {
  return request('/templates/' + encodeURIComponent(id) + '/use', { method: 'POST', body: '{}' })
}
