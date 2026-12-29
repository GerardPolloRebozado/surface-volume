import type { ErrorResponse, ReasonErrorResponse } from '@/data/contract'

export function apiErrorMessage(body: unknown, status: number): string {
  if (typeof body === 'object' && body !== null) {
    const { message } = body as Partial<ErrorResponse>
    if (typeof message === 'string' && message) return message
    if (Array.isArray(message) && message.length > 0) return message.join(', ')
    const { reason } = body as Partial<ReasonErrorResponse>
    if (typeof reason === 'string' && reason) return reason
  }
  return `Request failed (${status})`
}

export async function apiError(response: Response): Promise<Error> {
  const body: unknown = await response.json().catch(() => null)
  return new Error(apiErrorMessage(body, response.status))
}
