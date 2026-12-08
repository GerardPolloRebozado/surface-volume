import { UserRole } from '../generated/prisma/client.js';

export function bootstrapAdminEmail(): string | undefined {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  return email ? email : undefined;
}

export function isBootstrapAdminEmail(email: string): boolean {
  const configured = bootstrapAdminEmail();
  return configured !== undefined && email.trim().toLowerCase() === configured;
}

export function roleForVerifiedEmail(email: string): UserRole {
  return isBootstrapAdminEmail(email) ? UserRole.admin : UserRole.user;
}
