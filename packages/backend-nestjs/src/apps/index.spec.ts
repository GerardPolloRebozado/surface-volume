import { findAction, findApp, findTrigger } from './index';

import { toAppCatalogueDto } from './apps.catalogue';

describe('app catalogue', () => {
  it('finds the AI app with declared-shape actions', () => {
    const ai = findApp('ai');
    expect(Object.keys(ai?.actions ?? {})).toEqual([
      'classify',
      'extract',
      'multimodal',
    ]);
    expect(ai?.auth.type).toBe('api_key');
    const dto = toAppCatalogueDto(ai!);
    expect(dto.actionInstanceOutputs).toEqual({ extract: 'fields' });
    expect(dto.actionPreview).toEqual({ classify: true, extract: true });
    expect(dto.actionOutputs.classify.map((field) => field.key)).toEqual([
      'category',
      'confidence',
      'reason',
      'meta',
    ]);
    expect(toAppCatalogueDto(findApp('gmail')!).actionPreview).toEqual({});
  });

  it('finds the gmail app and its triggers', () => {
    expect(findApp('gmail')?.id).toBe('gmail');
    expect(findTrigger('gmail', 'new_starred_email')?.key).toBe(
      'new_starred_email',
    );
    expect(findAction('gmail', 'send_email')?.key).toBe('send_email');
  });

  it('finds the discord app and its components', () => {
    expect(findApp('discord')?.id).toBe('discord');
    expect(Object.keys(findApp('discord')?.actions ?? {})).toEqual([
      'send_message',
      'send_embed',
      'delete_message',
      'create_invite',
    ]);
    expect(Object.keys(findApp('discord')?.triggers ?? {})).toEqual([
      'new_message_in_channel',
      'new_member',
      'new_thread',
    ]);
  });

  it('finds the drive app and its triggers', () => {
    expect(findApp('drive')?.id).toBe('drive');
    expect(Object.keys(findApp('drive')?.triggers ?? {})).toEqual([
      'new_file_in_folder',
      'file_updated',
    ]);
  });

  it('finds the calendar app and its triggers', () => {
    expect(findApp('calendar')?.name).toBe('Google Calendar');
    expect(Object.keys(findApp('calendar')?.triggers ?? {})).toEqual([
      'event_starting_soon',
      'new_event',
    ]);
  });

  it('finds the spotify add_tracks_to_playlist action', () => {
    expect(findApp('spotify')?.id).toBe('spotify');
    expect(findAction('spotify', 'add_tracks_to_playlist')?.key).toBe(
      'add_tracks_to_playlist',
    );
  });

  it('finds the twitch app with its oauth2 scopes', () => {
    const twitch = findApp('twitch');
    expect(twitch?.id).toBe('twitch');
    expect(twitch?.auth.type).toBe('oauth2');
    expect(twitch?.auth.type === 'oauth2' && twitch.auth.scopes).toEqual([
      'user:write:chat',
      'channel:manage:broadcast',
      'moderator:read:followers',
    ]);
  });

  it('finds the twitch webhook triggers', () => {
    expect(Object.keys(findApp('twitch')?.triggers ?? {})).toEqual([
      'stream_online',
      'new_follower',
    ]);
  });

  it('returns undefined for unknown apps and keys', () => {
    expect(findApp('unknown')).toBeUndefined();
    expect(findTrigger('gmail', 'unknown')).toBeUndefined();
    expect(findAction('gmail', 'unknown')).toBeUndefined();
  });
});
