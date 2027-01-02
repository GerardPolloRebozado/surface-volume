import { apiErrorMessage } from './api-error'

export interface ReviewTask {
  id: string
  status: string
  proposedOutput: unknown
  finalOutput: unknown
  comment: string | null
  createdAt: string
  decidedAt: string | null
  expiresAt: string
  runId: string
  workflowId: string
  runStatus: string
  nodeId: string
}

export interface ReviewDecision {
  action: 'approve' | 'reject' | 'edit'
  value?: unknown
  comment?: string
}

export async function fetchReviews(
  token: string,
  backend: string,
  status = 'pending',
): Promise<ReviewTask[]> {
  try {
    const response = await fetch(`${backend}/reviews?status=${status}`, {
      headers: token ? { authorization: `Bearer ${token}` } : {},
      credentials: 'include',
    })
    if (!response.ok) return []
    return (await response.json()) as ReviewTask[]
  } catch {
    return []
  }
}

export async function decideReview(
  token: string,
  backend: string,
  id: string,
  decision: ReviewDecision,
): Promise<ReviewTask> {
  const response = await fetch(`${backend}/reviews/${id}/decide`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    credentials: 'include',
    body: JSON.stringify(decision),
  })
  const body = await response.json().catch(() => null)
  if (!response.ok) {
    throw new Error(apiErrorMessage(body, response.status))
  }
  return body as ReviewTask
}
