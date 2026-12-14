import type {
  DeadLetterDetail,
  DeadLetterEntry,
  ReplayResult,
} from '@/data/contract'

function authHeaders(token: string): Record<string, string> {
  return token ? { authorization: `Bearer ${token}` } : {}
}

export async function fetchDeadLetters(
  token: string,
  backend: string,
  workflowId?: string,
): Promise<DeadLetterEntry[]> {
  try {
    const query = workflowId ? `?workflowId=${encodeURIComponent(workflowId)}` : ''
    const response = await fetch(`${backend}/dead-letters${query}`, {
      headers: authHeaders(token),
      credentials: 'include',
    })
    if (!response.ok) return []
    return (await response.json()) as DeadLetterEntry[]
  } catch {
    return []
  }
}

export async function fetchDeadLetter(
  token: string,
  backend: string,
  id: string,
): Promise<DeadLetterDetail | null> {
  try {
    const response = await fetch(`${backend}/dead-letters/${encodeURIComponent(id)}`, {
      headers: authHeaders(token),
      credentials: 'include',
    })
    if (!response.ok) return null
    return (await response.json()) as DeadLetterDetail
  } catch {
    return null
  }
}

export interface ReplayPayload {
  versionId?: string
}

export async function replayDeadLetter(
  token: string,
  backend: string,
  id: string,
  payload: ReplayPayload = {},
): Promise<ReplayResult | null> {
  try {
    const response = await fetch(
      `${backend}/dead-letters/${encodeURIComponent(id)}/replay`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...authHeaders(token) },
        credentials: 'include',
        body: JSON.stringify(payload),
      },
    )
    if (!response.ok) return null
    return (await response.json()) as ReplayResult
  } catch {
    return null
  }
}
