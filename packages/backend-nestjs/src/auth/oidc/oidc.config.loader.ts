export interface OidcProviderConfig {
  id: string;
  name: string;
  iconUrl?: string | null;
  issuer: string;
  clientId: string;
  clientSecret: string | null;
  redirectUri: string;
  postLoginUrl: string;
  linkRedirectUrl: string;
  scopes: string;
  allowedRedirectUris: string[];
  timeoutMs: number;
  allowHttp: boolean;
}

export interface OidcConfig {
  provider: OidcProviderConfig | null;
  providers: OidcProviderConfig[];
  jwtSecret: string;
}

interface RawOidcProviderEnv {
  id?: string;
  name?: string;
  iconUrl?: string | null;
  issuer?: string;
  clientId?: string;
  clientSecret?: string | null;
  redirectUri?: string;
  postLoginUrl?: string;
  linkRedirectUrl?: string;
  scopes?: string;
  allowedRedirectUris?: string[];
  timeoutMs?: number;
}

function buildProviderConfig(
  raw: RawOidcProviderEnv,
  env: NodeJS.ProcessEnv,
  webUrl: string,
  allowHttp: boolean,
): OidcProviderConfig {
  const issuer = raw.issuer?.trim();
  const clientId = raw.clientId?.trim();
  if (!issuer || !clientId) {
    throw new Error('OIDC provider requires issuer and clientId');
  }
  const parsedIssuer = new URL(issuer);
  if (
    (parsedIssuer.protocol !== 'https:' ||
      parsedIssuer.username ||
      parsedIssuer.password) &&
    !allowHttp
  ) {
    throw new Error('OIDC_ISSUER must be an https URL without credentials');
  }

  const redirectUri =
    raw.redirectUri?.trim() ??
    env.OIDC_REDIRECT_URI?.trim() ??
    `${env.APP_URL ?? 'http://localhost:8080'}/auth/oidc/callback`;
  const explicitAllowList = (
    raw.allowedRedirectUris ??
    env.OIDC_ALLOWED_REDIRECT_URIS?.split(',')
      .map((value) => value.trim())
      .filter(Boolean) ??
    []
  );
  const allowedRedirectUris = Array.from(
    new Set([redirectUri, ...explicitAllowList]),
  );

  return {
    id: raw.id?.trim() || 'oidc',
    name: raw.name?.trim() || raw.id?.trim() || 'OpenID Connect',
    iconUrl: raw.iconUrl?.trim() || null,
    issuer: parsedIssuer.toString().replace(/\/$/, ''),
    clientId,
    clientSecret: raw.clientSecret?.trim() || null,
    redirectUri,
    postLoginUrl:
      raw.postLoginUrl?.trim() ??
      env.OIDC_POST_LOGIN_URL?.trim() ??
      `${webUrl}/workflows`,
    linkRedirectUrl:
      raw.linkRedirectUrl?.trim() ??
      env.OIDC_LINK_REDIRECT_URL?.trim() ??
      `${webUrl}/signin`,
    scopes: raw.scopes?.trim() || 'openid profile email',
    allowedRedirectUris,
    timeoutMs: raw.timeoutMs ?? Number(env.OIDC_TIMEOUT_MS ?? 10_000),
    allowHttp,
  };
}

export function loadOidcConfig(env: NodeJS.ProcessEnv): OidcConfig {
  const jwtSecret =
    env.JWT_SECRET ??
    'a-very-secret-key-at-least-32-bytes-long-for-jwt-signing!';
  const webUrl = (env.WEB_URL ?? 'http://localhost:4321').replace(/\/$/, '');
  const allowHttp = env.ALLOW_PRIVATE_EGRESS === '1';
  const providers: OidcProviderConfig[] = [];

  const rawList = env.OIDC_PROVIDERS?.trim();
  if (rawList) {
    const parsed = JSON.parse(rawList) as unknown;
    if (!Array.isArray(parsed)) {
      throw new Error('OIDC_PROVIDERS must be a JSON array');
    }
    for (const item of parsed) {
      providers.push(
        buildProviderConfig(item as RawOidcProviderEnv, env, webUrl, allowHttp),
      );
    }
  }

  const issuer = env.OIDC_ISSUER?.trim();
  const clientId = env.OIDC_CLIENT_ID?.trim();
  if (issuer && clientId) {
    const single = buildProviderConfig(
      {
        id: env.OIDC_PROVIDER_ID?.trim() || 'oidc',
        name: env.OIDC_PROVIDER_NAME?.trim() || 'OpenID Connect',
        iconUrl: env.OIDC_PROVIDER_ICON_URL?.trim() || null,
        issuer,
        clientId,
        clientSecret: env.OIDC_CLIENT_SECRET?.trim() || null,
        scopes: env.OIDC_SCOPES?.trim() || 'openid profile email',
      },
      env,
      webUrl,
      allowHttp,
    );
    if (!providers.some((p) => p.id === single.id)) {
      providers.push(single);
    }
  }

  return {
    jwtSecret,
    provider: providers[0] ?? null,
    providers,
  };
}

export function assertAllowedRedirectUri(
  provider: OidcProviderConfig,
  redirectUri: string,
): void {
  if (!provider.allowedRedirectUris.includes(redirectUri)) {
    throw new Error('Redirect URI is not allowed');
  }
}
