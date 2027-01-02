import type { APIRoute } from 'astro'
import { BACKEND_URL } from '../../../lib/api-client'
import { ACCESS_COOKIE } from '../../../lib/auth'
import {
  backendProxyUrl,
  proxyRequestHeaders,
  proxyResponseHeaders,
} from '../../../lib/backend-proxy'

const handler: APIRoute = async ({ params, request, cookies }) => {
  const token = cookies.get(ACCESS_COOKIE)?.value
  if (!token) {
    return new Response(JSON.stringify({ message: 'Unauthorized' }), {
      status: 401,
      headers: { 'content-type': 'application/json' },
    })
  }

  const url = new URL(request.url)
  const target = backendProxyUrl(BACKEND_URL, params.path, url.search)
  if (!target) {
    return new Response(JSON.stringify({ message: 'Invalid path' }), {
      status: 400,
      headers: { 'content-type': 'application/json' },
    })
  }

  const method = request.method
  const hasBody = method !== 'GET' && method !== 'HEAD'
  const upstream = await fetch(target, {
    method,
    headers: proxyRequestHeaders(request.headers, token),
    body: hasBody ? await request.arrayBuffer() : undefined,
  })

  return new Response(upstream.body, {
    status: upstream.status,
    headers: proxyResponseHeaders(upstream.headers),
  })
}

export const GET = handler
export const POST = handler
export const PUT = handler
export const DELETE = handler
export const PATCH = handler
