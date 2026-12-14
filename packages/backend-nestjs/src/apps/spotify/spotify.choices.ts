import type { RunContext } from '../../workflow';
import {
  getAccessToken,
  listFollowedArtists,
  listSavedShows,
} from './spotify.client';

type Choice = { value: string; label: string };

export async function artistChoices(ctx: RunContext): Promise<Choice[]> {
  const { items } = await listFollowedArtists(getAccessToken(ctx));
  return items
    .map((artist) => ({ value: artist.id, label: artist.name ?? artist.id }))
    .sort((a, b) => a.label.localeCompare(b.label));
}

export async function showChoices(ctx: RunContext): Promise<Choice[]> {
  const { items } = await listSavedShows(getAccessToken(ctx));
  return items
    .map((show) => ({ value: show.id, label: show.name ?? show.id }))
    .sort((a, b) => a.label.localeCompare(b.label));
}
