import { Injectable } from '@nestjs/common';
import { HealthIndicatorService } from '@nestjs/terminus';
import { OidcProviderService } from '../auth/oidc/oidc-provider.service';

const TIMEOUT_MS = 800;

@Injectable()
export class AuthProvidersHealthIndicator {
  constructor(
    private readonly indicators: HealthIndicatorService,
    private readonly oidcProviders: OidcProviderService,
  ) {}

  pingCheck() {
    return this.indicators.check('auth_providers').attempt(async () => {
      try {
        const configured = await withTimeout(this.loadProviders(), TIMEOUT_MS);
        const providers = configured.map((provider) => ({
          id: provider.id,
          name: provider.name,
          issuerHost: safeHost(provider.issuer),
        }));
        return {
          configured: providers.length,
          providers,
          googleOAuthConfigured: hasGoogleOAuthConfig(),
        };
      } catch {
        throw new Error('unreachable');
      }
    });
  }

  private async loadProviders() {
    try {
      return await this.oidcProviders.findAll();
    } catch {
      try {
        return await this.oidcProviders.findAllIncludingDisabled();
      } catch {
        return [];
      }
    }
  }
}

function hasGoogleOAuthConfig(): boolean {
  return Boolean(
    process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET,
  );
}

function safeHost(value: string): string | undefined {
  try {
    return new URL(value).host;
  } catch {
    return undefined;
  }
}

async function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('timeout')), ms);
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}
