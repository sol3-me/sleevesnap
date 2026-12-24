/** Who we are and where to reach us. MusicBrainz and ListenBrainz block apps that don't say. */
export const userAgent = (appName = process.env.MUSICBRAINZ_APP_NAME ?? 'sleevesnap') =>
  `${appName}/1.0 ( https://github.com/sol3-me/sleevesnap )`;
