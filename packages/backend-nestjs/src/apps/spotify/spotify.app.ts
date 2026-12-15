import type { AppDefinition } from '../../workflow';
import { addTracksToPlaylistAction } from './actions/add-tracks-to-playlist.action';
import { saveToLibraryAction } from './actions/save-to-library.action';
import { newArtistRelease } from './triggers/new-artist-release.trigger';
import { newPodcastEpisode } from './triggers/new-podcast-episode.trigger';
import {
  SPOTIFY_ACCOUNT_SCOPES,
  refreshSpotify,
  verifySpotify,
} from './spotify.client';

export const spotifyApp: AppDefinition = {
  id: 'spotify',
  name: 'Spotify',
  auth: {
    type: 'oauth2',
    provider: 'spotify',
    authorizeUrl: 'https://accounts.spotify.com/authorize',
    tokenUrl: 'https://accounts.spotify.com/api/token',
    scopes: [...SPOTIFY_ACCOUNT_SCOPES],
    pkce: true,
    refresh: refreshSpotify,
    fields: [
      {
        key: 'accessToken',
        label: 'Access token',
        type: 'string',
        required: true,
        secret: true,
        helpText:
          'Spotify OAuth access token. Triggers need user-follow-read and user-library-read. Saving tracks needs user-library-modify. Adding tracks to a playlist needs playlist-modify-public or playlist-modify-private.',
      },
      {
        key: 'refreshToken',
        label: 'Refresh token',
        type: 'string',
        required: false,
        secret: true,
        helpText:
          'Spotify OAuth refresh token. Without it the connection stops working when the access token expires.',
      },
    ],
  },
  verify: verifySpotify,
  triggers: {
    [newArtistRelease.key]: newArtistRelease,
    [newPodcastEpisode.key]: newPodcastEpisode,
  },
  actions: {
    [addTracksToPlaylistAction.key]: addTracksToPlaylistAction,
    [saveToLibraryAction.key]: saveToLibraryAction,
  },
};
