import {
  ActionError,
  type ActionDefinition,
  type RunContext,
} from '../../../workflow';
import type { ActionPlan } from '../../../workflow/action-plan';
import { driveJsonHeaders, FOLDER_MIME, getAccessToken } from '../drive.client';
import { folderChoices } from '../drive.choices';

const FILES_URL =
  'https://www.googleapis.com/drive/v3/files?supportsAllDrives=true&fields=id,name,webViewLink';

export const createFolderAction: ActionDefinition = {
  key: 'create_folder',
  name: 'Create a folder',
  description: 'Creates one folder in Google Drive.',
  inputFields: [
    { key: 'name', label: 'Name', type: 'string', required: true },
    {
      key: 'parent_folder_id',
      label: 'Parent folder',
      type: 'select',
      required: false,
      dynamicChoices: folderChoices,
      helpText: 'Empty means My Drive.',
    },
  ],
  outputFields: [
    { key: 'folder_id', label: 'Folder ID', type: 'string' },
    { key: 'name', label: 'Name', type: 'string' },
    { key: 'web_view_link', label: 'Link', type: 'string' },
  ],
  sample: {
    folder_id: 'folder-1',
    name: 'Invoices',
    web_view_link: 'https://drive.google.com/drive/folders/folder-1',
  },

  plan(ctx): ActionPlan {
    const token = getAccessToken(ctx);
    const name = requiredText(ctx.inputs?.name, 'name');
    const parent = parentFolder(ctx.inputs?.parent_folder_id);
    return {
      calls: [
        {
          id: 'create_folder',
          method: 'POST',
          url: FILES_URL,
          headers: driveJsonHeaders(token),
          body: {
            name,
            mimeType: FOLDER_MIME,
            ...(parent ? { parents: [parent] } : {}),
          },
          outputs: {
            folder_id: '$.id',
            name: '$.name',
            web_view_link: '$.webViewLink',
          },
        },
      ],
    };
  },

  async run() {
    throw new Error('The Drive action is executed by the worker');
  },
};

function parentFolder(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const parent = value.trim();
  if (parent.length === 0 || parent === 'root') return undefined;
  return parent;
}

function requiredText(value: unknown, field: string): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new ActionError(`Missing ${field}`, 'fatal');
  }
  return value.trim();
}
