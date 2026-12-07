import 'reflect-metadata';

jest.mock('../generated/prisma/client.js', () => ({
  UserRole: { user: 'user', admin: 'admin' },
}));

import { isBootstrapAdminEmail, roleForVerifiedEmail } from './bootstrap-admin';

describe('bootstrap admin email', () => {
  const original = process.env.ADMIN_EMAIL;

  afterEach(() => {
    process.env.ADMIN_EMAIL = original;
  });

  it('matches the configured address case-insensitively', () => {
    process.env.ADMIN_EMAIL = ' Admin@Example.com ';
    expect(isBootstrapAdminEmail('admin@example.COM')).toBe(true);
    expect(roleForVerifiedEmail('admin@example.com')).toBe('admin');
  });

  it('gives every other address the user role', () => {
    process.env.ADMIN_EMAIL = 'admin@example.com';
    expect(roleForVerifiedEmail('someone@example.com')).toBe('user');
  });

  it('promotes nobody when ADMIN_EMAIL is unset', () => {
    delete process.env.ADMIN_EMAIL;
    expect(isBootstrapAdminEmail('admin@example.com')).toBe(false);
  });
});
