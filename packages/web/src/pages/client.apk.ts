import type { APIRoute } from 'astro'
import { createReadStream } from 'node:fs'
import { Readable } from 'node:stream'
import { findClientApk } from '../lib/android'

export const GET: APIRoute = async () => {
  const apk = await findClientApk()
  if (!apk) {
    return new Response('The Android APK has not been built yet.\n', {
      status: 404,
      headers: { 'content-type': 'text/plain; charset=utf-8' },
    })
  }

  const body = Readable.toWeb(createReadStream(apk.path)) as ReadableStream<Uint8Array>
  return new Response(body, {
    status: 200,
    headers: {
      'content-type': 'application/vnd.android.package-archive',
      'content-length': String(apk.sizeBytes),
      'content-disposition': 'attachment; filename="client.apk"',
      'cache-control': 'no-cache',
    },
  })
}
