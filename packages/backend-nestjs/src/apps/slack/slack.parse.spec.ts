import { asMessageEvent, matchesInputs, toMessageEvent } from './slack.parse';

function envelope(event: Record<string, unknown>) {
  return {
    type: 'event_callback',
    team_id: 'T1',
    event: {
      type: 'message',
      channel_type: 'channel',
      channel: 'C123',
      user: 'U1',
      text: 'Urgent: the build is red',
      ts: '1700000000.000100',
      ...event,
    },
  };
}

describe('asMessageEvent', () => {
  it('maps a plain channel message', () => {
    const message = asMessageEvent(envelope({}))!;
    expect(
      toMessageEvent(message, { userName: 'ana', permalink: 'https://p' }),
    ).toEqual({
      id: 'C123:1700000000.000100',
      occurredAt: '2023-11-14T22:13:20.000Z',
      data: {
        message_ts: '1700000000.000100',
        channel_id: 'C123',
        user_id: 'U1',
        user_name: 'ana',
        text: 'Urgent: the build is red',
        permalink: 'https://p',
        thread_ts: '',
      },
    });
  });

  it.each(['message_changed', 'message_deleted', 'channel_join'])(
    'ignores the %s subtype',
    (subtype) => {
      expect(asMessageEvent(envelope({ subtype }))).toBeNull();
    },
  );

  it('ignores non-channel conversations and other event types', () => {
    expect(asMessageEvent(envelope({ channel_type: 'im' }))).toBeNull();
    expect(asMessageEvent(envelope({ type: 'reaction_added' }))).toBeNull();
    expect(
      asMessageEvent({ type: 'url_verification', challenge: 'x' }),
    ).toBeNull();
  });

  it('does not throw on malformed bodies', () => {
    for (const body of [
      null,
      undefined,
      'x',
      42,
      [],
      {},
      { type: 'event_callback' },
      { type: 'event_callback', event: 'x' },
    ]) {
      expect(asMessageEvent(body)).toBeNull();
    }
    expect(asMessageEvent(envelope({ ts: 12 }))).toBeNull();
  });

  it('keeps the thread timestamp of a reply', () => {
    expect(
      asMessageEvent(envelope({ thread_ts: '1699999999.000001' }))?.threadTs,
    ).toBe('1699999999.000001');
  });
});

describe('matchesInputs', () => {
  const human = asMessageEvent(envelope({}))!;
  const bot = asMessageEvent(envelope({ bot_id: 'B1' }))!;
  const botSubtype = asMessageEvent(
    envelope({ subtype: 'bot_message', user: undefined }),
  )!;

  it('drops a message from another channel', () => {
    expect(matchesInputs(human, { channel_id: 'C999' })).toBe(false);
    expect(matchesInputs(human, { channel_id: 'C123' })).toBe(true);
  });

  it('drops bot messages by default and keeps them when ignore_bots is false', () => {
    expect(matchesInputs(bot, { channel_id: 'C123' })).toBe(false);
    expect(
      matchesInputs(botSubtype, { channel_id: 'C123', ignore_bots: true }),
    ).toBe(false);
    expect(matchesInputs(bot, { channel_id: 'C123', ignore_bots: false })).toBe(
      true,
    );
    expect(
      matchesInputs(botSubtype, { channel_id: 'C123', ignore_bots: false }),
    ).toBe(true);
  });

  it('matches the keyword case-insensitively', () => {
    expect(
      matchesInputs(human, { channel_id: 'C123', contains: 'URGENT' }),
    ).toBe(true);
    expect(
      matchesInputs(human, { channel_id: 'C123', contains: 'deploy' }),
    ).toBe(false);
    expect(matchesInputs(human, { channel_id: 'C123', contains: '  ' })).toBe(
      true,
    );
  });
});
