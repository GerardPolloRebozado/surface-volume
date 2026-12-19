import type { RunContext } from '../../../workflow';
import type { ActionPlan } from '../../../workflow/action-plan';
import { findAction } from '../../index';
import { DRIVE_FILE_SCOPE, driveApp } from '../drive.app';
import { createFolderAction } from './create-folder.action';
import { uploadFileAction } from './upload-file.action';

const context: RunContext = {
  inputs: {
    name: 'Invoices',
    parent_folder_id: 'folder-parent',
    folder_id: 'folder-parent',
    file_url: 'https://example.com/invoice.pdf',
  },
  credential: {
    id: 'conn',
    userId: 'user',
    appId: 'drive',
    displayName: 'Ada',
    status: 'active',
    credentials: { accessToken: 'secret-token' },
  },
  store: {
    get: async () => undefined,
    set: async () => undefined,
    delete: async () => undefined,
  },
};

function json(
  body: unknown,
  status = 200,
  headers: Record<string, string> = {},
): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (name: string) => headers[name.toLowerCase()] ?? null },
    json: async () => body,
    text: async () => JSON.stringify(body),
    arrayBuffer: async () => Buffer.from('pdf-bytes'),
  } as unknown as Response;
}

describe('drive actions', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('registers both actions and asks connect for drive.file', () => {
    expect(findAction('drive', 'create_folder')?.key).toBe('create_folder');
    expect(findAction('drive', 'upload_file')?.key).toBe('upload_file');
    expect(driveApp.auth.type).toBe('oauth2');
    if (driveApp.auth.type === 'oauth2') {
      expect(driveApp.auth.scopes).toContain(DRIVE_FILE_SCOPE);
    }
  });

  it('plans a folder create under the chosen parent', () => {
    const plan = createFolderAction.plan!(context) as ActionPlan;
    expect(plan.calls[0].method).toBe('POST');
    expect(plan.calls[0].url).toContain('/drive/v3/files');
    expect(plan.calls[0].headers?.Authorization).toBe('Bearer secret-token');
    expect(plan.calls[0].body).toMatchObject({
      name: 'Invoices',
      mimeType: 'application/vnd.google-apps.folder',
      parents: ['folder-parent'],
    });
    expect(JSON.stringify(plan.calls[0].body)).not.toContain('secret-token');
  });

  it('omits parents when the folder is My Drive', () => {
    const plan = createFolderAction.plan!({
      ...context,
      inputs: { name: 'Invoices', parent_folder_id: 'root' },
    }) as ActionPlan;
    expect(plan.calls[0].body).not.toHaveProperty('parents');
  });

  it('downloads the file without the Drive token and uploads it', async () => {
    const seen: { url: string; authorization?: string }[] = [];
    global.fetch = jest.fn(async (input: string | URL, init?: RequestInit) => {
      const url = String(input);
      const headers = new Headers(init?.headers);
      seen.push({
        url,
        authorization: headers.get('authorization') ?? undefined,
      });
      if (url.startsWith('https://example.com/')) return json('pdf-bytes');
      return json({
        id: 'file-1',
        name: 'invoice.pdf',
        webViewLink: 'https://drive.google.com/file/d/file-1/view',
      });
    }) as typeof fetch;

    const outputs = await uploadFileAction.run({
      ...context,
      inputs: {
        name: 'invoice.pdf',
        folder_id: 'folder-parent',
        file_url: 'https://example.com/invoice.pdf',
      },
    });

    expect(seen[0].url).toBe('https://example.com/invoice.pdf');
    expect(seen[0].authorization).toBeUndefined();
    expect(seen[1].url).toContain('uploadType=multipart');
    expect(seen[1].authorization).toBe('Bearer secret-token');
    expect(outputs).toEqual({
      file_id: 'file-1',
      name: 'invoice.pdf',
      web_view_link: 'https://drive.google.com/file/d/file-1/view',
    });
  });

  it('refuses a private file URL before downloading', async () => {
    const fetchMock = jest.fn();
    global.fetch = fetchMock as typeof fetch;
    await expect(
      uploadFileAction.run({
        ...context,
        inputs: {
          name: 'invoice.pdf',
          folder_id: 'folder-parent',
          file_url: 'https://127.0.0.1/invoice.pdf',
        },
      }),
    ).rejects.toMatchObject({ kind: 'fatal' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('refuses to plan a folder when the connection has no token', () => {
    expect(() =>
      createFolderAction.plan!({ ...context, credential: undefined }),
    ).toThrow(expect.objectContaining({ kind: 'auth_expired' }));
  });
});
