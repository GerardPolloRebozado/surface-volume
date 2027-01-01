import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  backendProxyUrl,
  proxyRequestHeaders,
} from './backend-proxy.ts'

describe('backendProxyUrl', () => {
  it('forwards a nested API path and query to the backend', () => {
    assert.equal(
      backendProxyUrl(
        'https://surface-backend.example.run.app/',
        'connections/oauth/authorize',
        '?appId=gmail&client=web',
      ),
      'https://surface-backend.example.run.app/connections/oauth/authorize?appId=gmail&client=web',
    )
  })

  it('rejects a path that would leave the backend origin', () => {
    assert.equal(
      backendProxyUrl(
        'https://surface-backend.example.run.app',
        '../health',
        '',
      ),
      null,
    )
    assert.equal(
      backendProxyUrl(
        'https://surface-backend.example.run.app',
        'https://evil.example/connections',
        '',
      ),
      null,
    )
  })
})

describe('proxyRequestHeaders', () => {
  it('attaches the session as a bearer token and drops the browser cookie', () => {
    const incoming = new Headers({
      'content-type': 'application/json',
      cookie: 'access_token=secret',
    })
    const headers = proxyRequestHeaders(incoming, 'session-token')
    assert.equal(headers.get('authorization'), 'Bearer session-token')
    assert.equal(headers.get('content-type'), 'application/json')
    assert.equal(headers.get('cookie'), null)
  })
})
