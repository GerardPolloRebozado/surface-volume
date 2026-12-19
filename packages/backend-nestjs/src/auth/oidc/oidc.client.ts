import { Inject, Injectable } from '@nestjs/common';
import type { OidcProviderConfig } from './oidc.config';
import { type IdTokenClaims, type Jwk, verifyIdToken } from './oidc-crypto';

export const OIDC_FETCH = Symbol('OIDC_FETCH');

export interface OidcDiscovery {
  issuer: string;
  authorization_endpoint: string;
  token_endpoint: string;
  jwks_uri: string;
  userinfo_endpoint?: string;
  id_token_signing_alg_values_supported?: string[];
}

export interface OidcTokenSet {
  accessToken: string;
  idToken: string;
  refreshToken: string | null;
}

export interface OidcUserClaims {
  sub?: string;
  email?: string;
  email_verified?: boolean;
  name?: string;
  preferred_username?: string;
}

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const CACHE_TTL_MS = 60 * 60 * 1000;

@Injectable()
export class OidcClient {
  private readonly discoveryCache = new Map<
    string,
    CacheEntry<OidcDiscovery>
  >();
  private readonly jwksCache = new Map<string, CacheEntry<Jwk[]>>();

  constructor(@Inject(OIDC_FETCH) private readonly fetchImpl: typeof fetch) {}

  async discovery(provider: OidcProviderConfig): Promise<OidcDiscovery> {
    const cached = this.discoveryCache.get(provider.issuer);
    if (cached && cached.expiresAt > Date.now()) return cached.value;

    const url = `${provider.issuer}/.well-known/openid-configuration`;
    const document = await this.fetchJson<OidcDiscovery>(url, provider);
    if (
      document.issuer.replace(/\/$/, '') !== provider.issuer ||
      !document.authorization_endpoint ||
      !document.token_endpoint ||
      !document.jwks_uri
    ) {
      throw new Error('Invalid OIDC discovery document');
    }
    this.assertEndpoint(document.authorization_endpoint, provider);
    this.assertEndpoint(document.token_endpoint, provider);
    this.assertEndpoint(document.jwks_uri, provider);
    if (document.userinfo_endpoint) {
      this.assertEndpoint(document.userinfo_endpoint, provider);
    }
    this.discoveryCache.set(provider.issuer, {
      value: document,
      expiresAt: Date.now() + CACHE_TTL_MS,
    });
    return document;
  }

  async exchangeCode(
    provider: OidcProviderConfig,
    discovery: OidcDiscovery,
    code: string,
    verifier: string,
    redirectUri: string,
  ): Promise<OidcTokenSet> {
    const body = new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirectUri,
      client_id: provider.clientId,
      code_verifier: verifier,
    });
    if (provider.clientSecret) body.set('client_secret', provider.clientSecret);

    const response = await this.fetchImpl(discovery.token_endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
      signal: AbortSignal.timeout(provider.timeoutMs),
    });
    if (!response.ok) throw new Error('OIDC token exchange failed');
    const payload = (await response.json()) as Record<string, unknown>;
    if (
      typeof payload.access_token !== 'string' ||
      typeof payload.id_token !== 'string'
    ) {
      throw new Error('OIDC token response is incomplete');
    }
    return {
      accessToken: payload.access_token,
      idToken: payload.id_token,
      refreshToken:
        typeof payload.refresh_token === 'string'
          ? payload.refresh_token
          : null,
    };
  }

  async userinfo(
    provider: OidcProviderConfig,
    discovery: OidcDiscovery,
    accessToken: string,
  ): Promise<OidcUserClaims> {
    if (!discovery.userinfo_endpoint) return {};
    const response = await this.fetchImpl(discovery.userinfo_endpoint, {
      headers: { authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(provider.timeoutMs),
    });
    if (!response.ok) return {};
    const payload = (await response.json()) as Record<string, unknown>;
    return {
      ...(typeof payload.sub === 'string' ? { sub: payload.sub } : {}),
      ...(typeof payload.email === 'string' ? { email: payload.email } : {}),
      ...(typeof payload.email_verified === 'boolean'
        ? { email_verified: payload.email_verified }
        : {}),
      ...(typeof payload.name === 'string' ? { name: payload.name } : {}),
      ...(typeof payload.preferred_username === 'string'
        ? { preferred_username: payload.preferred_username }
        : {}),
    };
  }

  async verifyIdToken(
    provider: OidcProviderConfig,
    discovery: OidcDiscovery,
    idToken: string,
    nonce: string,
  ): Promise<IdTokenClaims> {
    const cached = this.jwksCache.get(discovery.jwks_uri);
    let jwks = cached && cached.expiresAt > Date.now() ? cached.value : null;
    if (!jwks) {
      const document = await this.fetchJson<{ keys: Jwk[] }>(
        discovery.jwks_uri,
        provider,
      );
      if (!Array.isArray(document.keys)) {
        throw new Error('Invalid OIDC JWKS document');
      }
      jwks = document.keys;
      this.jwksCache.set(discovery.jwks_uri, {
        value: jwks,
        expiresAt: Date.now() + CACHE_TTL_MS,
      });
    }

    return verifyIdToken(idToken, {
      jwks,
      issuer: provider.issuer,
      audience: provider.clientId,
      nonce,
      now: Date.now(),
      supportedAlgorithms: discovery.id_token_signing_alg_values_supported,
    });
  }

  private assertEndpoint(url: string, provider: OidcProviderConfig): void {
    const parsed = new URL(url);
    if (
      parsed.protocol !== 'https:' &&
      !(provider.allowHttp && parsed.hostname === 'localhost')
    ) {
      throw new Error('OIDC endpoint must use https');
    }
    if (parsed.username || parsed.password) {
      throw new Error('OIDC endpoint must not contain credentials');
    }
  }

  private async fetchJson<T>(
    url: string,
    provider: OidcProviderConfig,
  ): Promise<T> {
    const response = await this.fetchImpl(url, {
      signal: AbortSignal.timeout(provider.timeoutMs),
    });
    if (!response.ok) throw new Error(`OIDC metadata request failed`);
    return (await response.json()) as T;
  }
}
