import type { APIRoute } from 'astro'

function stamp(name: string): string {
  const value = process.env[name]?.trim()
  return value ? value : 'unknown'
}

export const GET: APIRoute = () => {
  const body = {
    status: 'ok',
    commit: stamp('GIT_SHA'),
    version: stamp('GIT_VERSION'),
  }
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  })
}
