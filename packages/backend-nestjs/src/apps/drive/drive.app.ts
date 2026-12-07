import type { AppDefinition } from '../../workflow';
import { googleOAuth } from '../google/google.auth';
import { DRIVE_SERVICE, verifyDrive } from './drive.client';
import { fileUpdated } from './triggers/file-updated.trigger';
import { newFileInFolder } from './triggers/new-file-in-folder.trigger';

export const DRIVE_READONLY_SCOPE =
  'https://www.googleapis.com/auth/drive.readonly';

export const driveApp: AppDefinition = {
  id: 'drive',
  name: 'Google Drive',
  auth: googleOAuth(
    DRIVE_SERVICE,
    [DRIVE_READONLY_SCOPE],
    `Triggers need ${DRIVE_READONLY_SCOPE}.`,
  ),
  verify: verifyDrive,
  triggers: {
    [newFileInFolder.key]: newFileInFolder,
    [fileUpdated.key]: fileUpdated,
  },
  actions: {},
};
