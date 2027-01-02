import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { browserApiUrl, browserRequest } from './browser-api.ts'

describe('browserApiUrl', () => {
  it('keeps browser calls on the web origin', () => {
    assert.equal(browserApiUrl('/connections'), '/api/backend/connections')
    assert.equal(
      browserApiUrl('/connections/oauth/authorize?appId=gmail&client=web'),
      '/api/backend/connections/oauth/authorize?appId=gmail&client=web',
    )
  })
})

describe('browserRequest', () => {
  it('posts a connection to the same-origin proxy', async () => {
    const calls: string[] = []
    const original = globalThis.fetch
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      calls.push(String(input))
      return new Response('{}', { status: 201 })
    }) as typeof fetch
    try {
      await browserRequest('/connections', { method: 'POST' })
      assert.deepEqual(calls, ['/api/backend/connections'])
    } finally {
      globalThis.fetch = original
    }
  })
})
