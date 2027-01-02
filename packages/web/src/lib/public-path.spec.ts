import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { isPublicPath } from './public-path.ts'

describe('isPublicPath', () => {
  it('lets deploy smoke hit /api/health without a session', () => {
    assert.equal(isPublicPath('/api/health'), true)
  })

  it('lets the android APK download stay public', () => {
    assert.equal(isPublicPath('/client.apk'), true)
  })

  it('still sends app routes through auth', () => {
    assert.equal(isPublicPath('/workflows'), false)
    assert.equal(isPublicPath('/runs'), false)
    assert.equal(isPublicPath('/api/backend/connections'), false)
  })
})
