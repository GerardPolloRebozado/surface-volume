import { stat } from 'node:fs/promises'

export type ClientApk = {
  path: string
  sizeBytes: number
  builtAt: string
}

export const CLIENT_APK_URL = '/client.apk'

const DEFAULT_CLIENT_APK_PATH = '/apk/client.apk'

export function clientApkPath(): string {
  const configured = typeof process !== 'undefined' ? process.env.CLIENT_APK_PATH : undefined
  return configured && configured.length > 0 ? configured : DEFAULT_CLIENT_APK_PATH
}

export async function findClientApk(path: string = clientApkPath()): Promise<ClientApk | null> {
  try {
    const info = await stat(path)
    if (!info.isFile() || info.size === 0) return null
    return { path, sizeBytes: info.size, builtAt: info.mtime.toISOString() }
  } catch {
    return null
  }
}
