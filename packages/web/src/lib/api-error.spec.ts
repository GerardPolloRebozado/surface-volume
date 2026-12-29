import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { apiErrorMessage } from './api-error.ts'

describe('apiErrorMessage', () => {
  it('reads the message of an error response', () => {
    assert.equal(
      apiErrorMessage({ statusCode: 404, message: 'Template not found', error: 'Not Found' }, 404),
      'Template not found',
    )
  })

  it('joins the messages of a validation error', () => {
    assert.equal(
      apiErrorMessage(
        { statusCode: 400, message: ['name must be a string', 'definition must be an object'] },
        400,
      ),
      'name must be a string, definition must be an object',
    )
  })

  it('reads the reason of a reason error', () => {
    assert.equal(apiErrorMessage({ reason: 'already_replaying' }, 409), 'already_replaying')
  })

  it('falls back to the status when the body is not an error response', () => {
    assert.equal(apiErrorMessage(null, 502), 'Request failed (502)')
    assert.equal(apiErrorMessage({ message: [] }, 400), 'Request failed (400)')
  })
})
