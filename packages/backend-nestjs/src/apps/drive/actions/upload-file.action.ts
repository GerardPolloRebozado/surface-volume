import {
  ActionError,
  type ActionDefinition,
  type RunContext,
} from '../../../workflow';
import {
  downloadPublicFile,
  getAccessToken,
  uploadDriveFile,
} from '../drive.client';
import { folderChoices } from '../drive.choices';

export const uploadFileAction: ActionDefinition = {
  key: 'upload_file',
  name: 'Upload a file',
  description: 'Stores one file from a URL in a chosen Drive folder.',
  inputFields: [
    { key: 'name', label: 'Name', type: 'string', required: true },
    {
      key: 'folder_id',
      label: 'Folder',
      type: 'select',
      required: true,
      dynamicChoices: folderChoices,
    },
    {
      key: 'file_url',
      label: 'File URL',
      type: 'string',
      required: true,
      helpText: 'A URL published by an earlier step, such as an attachment.',
    },
  ],
  outputFields: [
    { key: 'file_id', label: 'File ID', type: 'string' },
    { key: 'name', label: 'Name', type: 'string' },
    { key: 'web_view_link', label: 'Link', type: 'string' },
  ],
  sample: {
    file_id: 'file-1',
    name: 'invoice.pdf',
    web_view_link: 'https://drive.google.com/file/d/file-1/view',
  },

  async run(ctx) {
    const token = getAccessToken(ctx);
    const name = requiredText(ctx.inputs?.name, 'name');
    const folderId = requiredText(ctx.inputs?.folder_id, 'folder_id');
    const fileUrl = requiredText(ctx.inputs?.file_url, 'file_url');
    const file = await downloadPublicFile(fileUrl);
    const created = await uploadDriveFile(
      token,
      { name, parents: [folderId] },
      file.bytes,
      file.mimeType,
    );
    return {
      file_id: created.id,
      name: created.name ?? name,
      web_view_link: created.webViewLink ?? '',
    };
  },
};

function requiredText(value: unknown, field: string): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new ActionError(`Missing ${field}`, 'fatal');
  }
  return value.trim();
}
