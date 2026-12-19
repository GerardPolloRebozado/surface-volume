import type { AppDefinition } from '../../workflow';
import { createDatabaseItemAction } from './actions/create-database-item.action';
import { updatePagePropertyAction } from './actions/update-page-property.action';
import { verifyNotion } from './notion.client';
import { databaseItemPropertyChanged } from './triggers/database-item-property-changed.trigger';
import { newDatabaseItem } from './triggers/new-database-item.trigger';

export const notionApp: AppDefinition = {
  id: 'notion',
  name: 'Notion',
  auth: {
    type: 'oauth2',
    provider: 'notion',
    authorizeUrl: 'https://api.notion.com/v1/oauth/authorize',
    tokenUrl: 'https://api.notion.com/v1/oauth/token',
    scopes: [],
  },
  verify: verifyNotion,
  triggers: {
    [newDatabaseItem.key]: newDatabaseItem,
    [databaseItemPropertyChanged.key]: databaseItemPropertyChanged,
  },
  actions: {
    [createDatabaseItemAction.key]: createDatabaseItemAction,
    [updatePagePropertyAction.key]: updatePagePropertyAction,
  },
};
