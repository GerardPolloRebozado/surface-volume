import type { RunContext } from '../../workflow';
import { getAccessToken, listPublicChannels } from './slack.client';

export async function channelChoices(
  ctx: RunContext,
): Promise<{ value: string; label: string }[]> {
  const channels = await listPublicChannels(getAccessToken(ctx));
  return channels.map((channel) => ({
    value: channel.id,
    label: `#${channel.name ?? channel.id}`,
  }));
}
