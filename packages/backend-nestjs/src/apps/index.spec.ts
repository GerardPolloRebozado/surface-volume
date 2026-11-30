import { findAction, findApp, findTrigger } from './index';

describe('app catalogue', () => {
  it('finds the gmail app and its triggers', () => {
    expect(findApp('gmail')?.id).toBe('gmail');
    expect(findTrigger('gmail', 'new_starred_email')?.key).toBe(
      'new_starred_email',
    );
    expect(findAction('gmail', 'send_email')?.key).toBe('send_email');
  });

  it('finds the discord app and its components', () => {
    expect(findApp('discord')?.id).toBe('discord');
    expect(findTrigger('discord', 'new_message_in_channel')?.key).toBe(
      'new_message_in_channel',
    );
    expect(findAction('discord', 'send_message')?.key).toBe('send_message');
  });

  it('returns undefined for unknown apps and keys', () => {
    expect(findApp('unknown')).toBeUndefined();
    expect(findTrigger('gmail', 'unknown')).toBeUndefined();
    expect(findAction('gmail', 'unknown')).toBeUndefined();
  });
});
