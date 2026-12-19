import type { AppDefinition } from '../../workflow';
import { googleOAuth } from '../google/google.auth';
import { createFolderAction } from './actions/create-folder.action';
import { uploadFileAction } from './actions/upload-file.action';
import { DRIVE_SERVICE, verifyDrive } from './drive.client';
import { fileUpdated } from './triggers/file-updated.trigger';
import { newFileInFolder } from './triggers/new-file-in-folder.trigger';

export const DRIVE_READONLY_SCOPE =
  'https://www.googleapis.com/auth/drive.readonly';
export const DRIVE_FILE_SCOPE = 'https://www.googleapis.com/auth/drive.file';

export const driveApp: AppDefinition = {
  id: 'drive',
  name: 'Google Drive',
  auth: googleOAuth(
    DRIVE_SERVICE,
    [DRIVE_READONLY_SCOPE, DRIVE_FILE_SCOPE],
    `Triggers need ${DRIVE_READONLY_SCOPE}. Uploading a file and creating a folder need ${DRIVE_FILE_SCOPE}.`,
  ),
  verify: verifyDrive,
  triggers: {
    [newFileInFolder.key]: newFileInFolder,
    [fileUpdated.key]: fileUpdated,
  },
  actions: {
    [uploadFileAction.key]: uploadFileAction,
    [createFolderAction.key]: createFolderAction,
  },
};
