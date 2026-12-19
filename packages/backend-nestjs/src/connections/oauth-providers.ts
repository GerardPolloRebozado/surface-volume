import type { OAuthProviderId } from '../workflow';

export interface OAuthProviderConfig {
  label: string;
  clientIdEnv: string;
  clientSecretEnv: string;
  authorizeParams: Record<string, string>;
  tokenAuth: 'body' | 'basic' | 'pkce';
  tokenBody: 'form' | 'json';
}

export const OAUTH_PROVIDERS: Record<OAuthProviderId, OAuthProviderConfig> = {
  google: {
    label: 'Google',
    clientIdEnv: 'GOOGLE_CLIENT_ID',
    clientSecretEnv: 'GOOGLE_CLIENT_SECRET',
    authorizeParams: { access_type: 'offline', prompt: 'consent' },
    tokenAuth: 'body',
    tokenBody: 'form',
  },
  spotify: {
    label: 'Spotify',
    clientIdEnv: 'SPOTIFY_CLIENT_ID',
    clientSecretEnv: 'SPOTIFY_CLIENT_SECRET',
    authorizeParams: {},
    tokenAuth: 'pkce',
    tokenBody: 'form',
  },
  twitch: {
    label: 'Twitch',
    clientIdEnv: 'TWITCH_CLIENT_ID',
    clientSecretEnv: 'TWITCH_CLIENT_SECRET',
    authorizeParams: {},
    tokenAuth: 'body',
    tokenBody: 'form',
  },
  notion: {
    label: 'Notion',
    clientIdEnv: 'NOTION_CLIENT_ID',
    clientSecretEnv: 'NOTION_CLIENT_SECRET',
    authorizeParams: { owner: 'user' },
    tokenAuth: 'basic',
    tokenBody: 'json',
  },
};

export function oauthCallbackUrl(env: NodeJS.ProcessEnv = process.env): string {
  const base = (env.APP_URL ?? 'http://localhost:8080').replace(/\/$/, '');
  return `${base}/connections/oauth/callback`;
}
