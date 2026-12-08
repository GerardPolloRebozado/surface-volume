import { Injectable } from '@nestjs/common';
import {
  loadOidcConfig,
  type OidcConfig,
  type OidcProviderConfig,
} from './oidc.config.loader';

export * from './oidc.config.loader';

@Injectable()
export class OidcConfigService {
  readonly config: OidcConfig;

  constructor() {
    this.config = loadOidcConfig(process.env);
  }

  get provider(): OidcProviderConfig | null {
    return this.config.provider;
  }

  requireProvider(id?: string): OidcProviderConfig {
    const provider = this.provider;
    if (!provider) {
      throw new Error('OIDC is not configured');
    }
    if (id && id !== provider.id) {
      throw new Error('Unknown OIDC provider');
    }
    return provider;
  }
}
