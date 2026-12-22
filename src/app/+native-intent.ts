/**
 * Text shared into Buds arrives as a buds://expo-sharing link: send it to the
 * share screen. Every other link (invites, both kinds) goes on unchanged.
 */
export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  return /^[a-z][a-z0-9+.-]*:\/\/expo-sharing(?:[/?#]|$)/i.test(path) ? "/share" : path;
}
