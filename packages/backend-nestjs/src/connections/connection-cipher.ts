import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

function encryptRaw(key: Buffer, plain: Buffer): Buffer {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const payload = Buffer.concat([cipher.update(plain), cipher.final()]);

  return Buffer.concat([iv, cipher.getAuthTag(), payload]);
}

function decryptRaw(key: Buffer, blob: Uint8Array): Buffer {
  const data = Buffer.from(blob);
  const decipher = createDecipheriv('aes-256-gcm', key, data.subarray(0, 12));
  decipher.setAuthTag(data.subarray(12, 28));

  return Buffer.concat([decipher.update(data.subarray(28)), decipher.final()]);
}

export function encryptJson(key: Buffer, value: unknown): Buffer {
  return encryptRaw(key, Buffer.from(JSON.stringify(value), 'utf8'));
}

export function decryptJson(
  key: Buffer,
  blob: Uint8Array,
): Record<string, unknown> {
  return JSON.parse(decryptRaw(key, blob).toString('utf8')) as Record<
    string,
    unknown
  >;
}

export function encryptText(key: Buffer, value: string): Buffer {
  return encryptRaw(key, Buffer.from(value, 'utf8'));
}

export function decryptText(key: Buffer, blob: Uint8Array): string {
  return decryptRaw(key, blob).toString('utf8');
}
