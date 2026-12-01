import type { AppDefinition } from '../../workflow';
import { databaseItemPropertyChanged } from './triggers/database-item-property-changed.trigger';
import { newDatabaseItem } from './triggers/new-database-item.trigger';

/**
 * Notion public integration. The user picks the pages/databases to share
 * during OAuth. When the connect flow is built, note that Notion needs
 * `owner=user` on the authorize URL, HTTP Basic (client_id:client_secret)
 * at the token endpoint, and issues tokens that never expire (no refresh).
 */
export const notionApp: AppDefinition = {
  id: 'notion',
  name: 'Notion',
  auth: {
    type: 'oauth2',
    authorizeUrl: 'https://api.notion.com/v1/oauth/authorize',
    tokenUrl: 'https://api.notion.com/v1/oauth/token',
    scopes: [],
  },
  triggers: {
    [newDatabaseItem.key]: newDatabaseItem,
    [databaseItemPropertyChanged.key]: databaseItemPropertyChanged,
  },
  actions: {},
};
