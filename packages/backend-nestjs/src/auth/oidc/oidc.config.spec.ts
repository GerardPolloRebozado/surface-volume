import { assertAllowedRedirectUri, loadOidcConfig } from './oidc.config.loader';

const base = {
  JWT_SECRET: 'jwt-secret',
  OIDC_ISSUER: 'https://idp.example.com/',
  OIDC_CLIENT_ID: 'client-1',
  OIDC_CLIENT_SECRET: 'secret',
  OIDC_REDIRECT_URI: 'http://localhost:8080/auth/oidc/callback',
};

describe('loadOidcConfig', () => {
  it('is disabled without an issuer and client id', () => {
    expect(loadOidcConfig({}).provider).toBeNull();
    expect(
      loadOidcConfig({ OIDC_ISSUER: 'https://idp.example.com' }).provider,
    ).toBeNull();
  });

  it('loads the provider, normalises the issuer and always allows its callback', () => {
    const { provider } = loadOidcConfig(base);
    expect(provider).toMatchObject({
      id: 'oidc',
      name: 'OpenID Connect',
      issuer: 'https://idp.example.com',
      scopes: 'openid profile email',
    });
    expect(provider?.allowedRedirectUris).toEqual([
      'http://localhost:8080/auth/oidc/callback',
    ]);
  });

  it('adds explicitly registered client callbacks', () => {
    const { provider } = loadOidcConfig({
      ...base,
      OIDC_ALLOWED_REDIRECT_URIS:
        'surfacevolume://auth/callback, http://localhost:4321/cb',
    });
    expect(provider?.allowedRedirectUris).toEqual([
      'http://localhost:8080/auth/oidc/callback',
      'surfacevolume://auth/callback',
      'http://localhost:4321/cb',
    ]);
    expect(() =>
      assertAllowedRedirectUri(provider!, 'https://evil.example.com/cb'),
    ).toThrow('Redirect URI is not allowed');
    expect(() =>
      assertAllowedRedirectUri(provider!, 'surfacevolume://auth/callback'),
    ).not.toThrow();
  });

  it('rejects a non-https issuer outside local development', () => {
    expect(() =>
      loadOidcConfig({ ...base, OIDC_ISSUER: 'http://idp.example.com' }),
    ).toThrow('https');
  });

  it('allows a local http issuer only with the SSRF escape hatch', () => {
    expect(
      loadOidcConfig({
        ...base,
        OIDC_ISSUER: 'http://localhost:4010',
        ALLOW_PRIVATE_EGRESS: '1',
      }).provider?.issuer,
    ).toBe('http://localhost:4010');
  });

  it('loads multiple providers from OIDC_PROVIDERS JSON', () => {
    const config = loadOidcConfig({
      OIDC_PROVIDERS: JSON.stringify([
        {
          id: 'github',
          name: 'GitHub',
          issuer: 'https://github.example.com',
          clientId: 'gh-id',
          clientSecret: 'gh-secret',
        },
        {
          id: 'epitech',
          name: 'Epitech',
          issuer: 'https://epi.example.com/',
          clientId: 'epi-id',
        },
      ]),
    });

    expect(config.providers).toHaveLength(2);
    expect(config.providers[0]).toMatchObject({
      id: 'github',
      name: 'GitHub',
      issuer: 'https://github.example.com',
      clientId: 'gh-id',
      clientSecret: 'gh-secret',
    });
    expect(config.providers[1]).toMatchObject({
      id: 'epitech',
      name: 'Epitech',
      issuer: 'https://epi.example.com',
      clientId: 'epi-id',
      clientSecret: null,
    });
  });
});
