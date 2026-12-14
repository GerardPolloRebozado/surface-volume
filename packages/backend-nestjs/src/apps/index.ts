import type {
  ActionDefinition,
  AppDefinition,
  TriggerDefinition,
} from '../workflow';
import { aiApp } from './ai/ai.app';
import { calendarApp } from './calendar/calendar.app';
import { discordApp } from './discord/discord.app';
import { driveApp } from './drive/drive.app';
import { gmailApp } from './gmail/gmail.app';
import { httpApp } from './http/http.app';
import { mastodonApp } from './mastodon/mastodon.app';
import { notionApp } from './notion/notion.app';
import { slackApp } from './slack/slack.app';
import { spotifyApp } from './spotify/spotify.app';
import { twitchApp } from './twitch/twitch.app';
import { timerApp } from './timer/timer.app';

export const apps: AppDefinition[] = [
  aiApp,
  calendarApp,
  discordApp,
  driveApp,
  gmailApp,
  httpApp,
  mastodonApp,
  spotifyApp,
  notionApp,
  slackApp,
  twitchApp,
  timerApp,
];

export interface ConnectorLookup {
  get(appId: string): AppDefinition | undefined;
}

let customLookup: ConnectorLookup | undefined;

export function setCustomConnectorLookup(lookup: ConnectorLookup): void {
  customLookup = lookup;
}

export function findApp(appId: string): AppDefinition | undefined {
  return apps.find((app) => app.id === appId) ?? customLookup?.get(appId);
}

export function findTrigger(
  appId: string,
  triggerKey: string,
): TriggerDefinition | undefined {
  return findApp(appId)?.triggers[triggerKey];
}

export function findAction(
  appId: string,
  actionKey: string,
): ActionDefinition | undefined {
  return findApp(appId)?.actions[actionKey];
}
