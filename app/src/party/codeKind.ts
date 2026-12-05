import { ChannelUrlError, decodeJoinUrl } from '@huntclub/mesh';

/** What a scanned code is, read with the mesh package's one join-link parser. */
export type JoinCodeKind = 'club' | 'party' | 'bad';

export function joinCodeKind(url: string | null | undefined): JoinCodeKind {
  if (!url) return 'bad';
  try {
    return decodeJoinUrl(url).target.kind;
  } catch (error) {
    if (error instanceof ChannelUrlError) return 'bad';
    throw error;
  }
}
