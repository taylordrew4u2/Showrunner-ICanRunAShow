import type { DeletedItem, Show } from '../types';

/**
 * Trash lives inside the settings blob, and the whole settings blob is saved
 * to the backend in a single request with a hard ~4.5 MB ceiling. A deleted
 * show can still carry embedded base64 audio (legacy walk-on tracks and cue
 * music saved before audio moved to the media store) — copying that into
 * trash verbatim can make settings permanently unsavable, which silently
 * breaks every settings write (and the deletion record itself). So trash
 * keeps the show's *content* but drops the embedded binaries: names, links,
 * and metadata survive; data: URLs don't.
 */

/** How many deleted shows the trash retains (newest first). */
export const MAX_TRASH_ITEMS = 20;

const isEmbedded = (value?: string): boolean => !!value && value.startsWith('data:');
/** Drop embedded data: URLs but keep plain links/URIs untouched. */
const drop = (value?: string): string | undefined => (isEmbedded(value) ? undefined : value);

/**
 * Return a copy of the show with all embedded base64 media removed, safe to
 * store in trash. Uploads live in the media store and are kept by reference,
 * so a restored show comes back whole; only legacy embedded base64 is lost.
 */
export function stripShowMediaForTrash(show: Show): Show {
  return {
    ...show,
    performers: (show.performers || []).map((p) => ({
      ...p,
      photo: drop(p.photo),
      walkOnMusic: drop(p.walkOnMusic),
    })),
    artists: (show.artists || []).map((a) => ({
      ...a,
      photo: drop(a.photo),
      walkOnMusic: drop(a.walkOnMusic),
    })),
    schedule: (show.schedule || []).map((s) => ({ ...s, music: drop(s.music) })),
  };
}

/** The trash entry for a show, remembering where in the list it sat. */
export function makeTrashItem(show: Show, shows: Show[], id: string, deletedAt: string): DeletedItem {
  const at = shows.findIndex((s) => s.id === show.id);
  const item: DeletedItem = { id, type: 'show', data: stripShowMediaForTrash(show), deletedAt };
  const prevId = at > 0 ? shows[at - 1]?.id : undefined;
  const nextId = at >= 0 ? shows[at + 1]?.id : undefined;
  if (prevId) item.prevId = prevId;
  if (nextId) item.nextId = nextId;
  return item;
}

/**
 * Put a trashed show back where it was: above the show it sat above, else
 * below the show it sat below, else on top (both neighbours are gone, or the
 * entry predates recording them). A show already in the list is left alone.
 */
export function restoreIntoList(item: DeletedItem, shows: Show[]): Show[] {
  if (shows.some((s) => s.id === item.data.id)) return shows;
  const next = item.nextId ? shows.findIndex((s) => s.id === item.nextId) : -1;
  const prev = item.prevId ? shows.findIndex((s) => s.id === item.prevId) : -1;
  const at = next >= 0 ? next : prev >= 0 ? prev + 1 : 0;
  return [...shows.slice(0, at), item.data, ...shows.slice(at)];
}
