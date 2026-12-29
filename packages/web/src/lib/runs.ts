import type { WorkflowRun } from '@/data/contract'

export interface RunListItem extends WorkflowRun {
  workflow: { name: string }
}

export async function fetchRuns(token: string, backend: string): Promise<RunListItem[]> {
  try {
    const response = await fetch(`${backend}/runs`, {
      headers: token ? { authorization: `Bearer ${token}` } : {},
      credentials: 'include',
    })
    if (!response.ok) return []
    return (await response.json()) as RunListItem[]
  } catch {
    return []
  }
}
