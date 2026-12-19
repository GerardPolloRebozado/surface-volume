import type { AppDefinition } from '../../workflow';
import { GMAIL_MODIFY_SCOPE, addLabelAction } from './actions/add-label.action';
import { GMAIL_SEND_SCOPE, sendEmailAction } from './actions/send-email.action';
import { googleOAuth } from '../google/google.auth';
import { GMAIL_SERVICE, verifyGmail } from './gmail.client';
import { newEmailMatchingSearch } from './triggers/new-email-matching-search.trigger';
import { newStarredEmail } from './triggers/new-starred-email.trigger';

export const gmailApp: AppDefinition = {
  id: 'gmail',
  name: 'Gmail',
  auth: googleOAuth(
    GMAIL_SERVICE,
    [
      'https://www.googleapis.com/auth/gmail.readonly',
      GMAIL_SEND_SCOPE,
      GMAIL_MODIFY_SCOPE,
    ],
    `Triggers need https://www.googleapis.com/auth/gmail.readonly. Sending needs ${GMAIL_SEND_SCOPE}. Adding a label needs ${GMAIL_MODIFY_SCOPE}.`,
  ),
  verify: verifyGmail,
  triggers: {
    [newEmailMatchingSearch.key]: newEmailMatchingSearch,
    [newStarredEmail.key]: newStarredEmail,
  },
  actions: {
    [sendEmailAction.key]: sendEmailAction,
    [addLabelAction.key]: addLabelAction,
  },
};
