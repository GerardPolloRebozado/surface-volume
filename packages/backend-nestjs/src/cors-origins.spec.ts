import { corsOrigins } from './cors-origins';

describe('corsOrigins', () => {
  it('keeps the local web origin when WEB_URL is unset', () => {
    expect(corsOrigins(undefined)).toContain('http://localhost:4321');
  });

  it('allows the hosted web origin', () => {
    const origins = corsOrigins('https://surface-web-1.europe-west1.run.app/');
    expect(origins).toContain('https://surface-web-1.europe-west1.run.app');
    expect(origins).toContain('http://localhost:4321');
  });
});
