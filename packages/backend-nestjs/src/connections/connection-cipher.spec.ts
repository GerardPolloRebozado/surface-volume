import {
  decryptJson,
  decryptText,
  encryptJson,
  encryptText,
} from './connection-cipher';

const key = Buffer.alloc(32, 7);

describe('connection cipher', () => {
  it('round-trips credentials', () => {
    const value = { accessToken: 'token', refreshToken: 'refresh' };
    expect(decryptJson(key, encryptJson(key, value))).toEqual(value);
  });

  it('uses a fresh IV for every encryption', () => {
    const a = encryptJson(key, { token: 'same' });
    const b = encryptJson(key, { token: 'same' });
    expect(a.equals(b)).toBe(false);
  });

  it('rejects tampered ciphertext', () => {
    const blob = encryptJson(key, { token: 'secret' });
    blob[blob.length - 1] ^= 1;
    expect(() => decryptJson(key, blob)).toThrow();
  });

  it('round-trips plain text secrets', () => {
    const blob = encryptText(key, 'gh-secret');
    expect(blob.includes(Buffer.from('gh-secret'))).toBe(false);
    expect(decryptText(key, blob)).toBe('gh-secret');
  });

  it('binds ciphertext to AAD when one is given', () => {
    const aad = 'user-1\nslack\nteam-1';
    const blob = encryptJson(key, { token: 'secret' }, aad);
    expect(decryptJson(key, blob, aad)).toEqual({ token: 'secret' });
    expect(() => decryptJson(key, blob, 'user-2\nslack\nteam-1')).toThrow();
    expect(() => decryptJson(key, blob)).toThrow();
  });

  it('rejects tampered text ciphertext', () => {
    const blob = encryptText(key, 'gh-secret');
    blob[blob.length - 1] ^= 1;
    expect(() => decryptText(key, blob)).toThrow();
  });
});
