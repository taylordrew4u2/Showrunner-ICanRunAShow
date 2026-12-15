import { describe, it, expect } from 'vitest';
import { stripShowMediaForTrash, makeTrashItem, restoreIntoList, MAX_TRASH_ITEMS } from './trash';
import type { Show } from '../types';

const dataUrl = 'data:audio/mpeg;base64,' + 'A'.repeat(500);

function makeShow(): Show {
  return {
    id: 's1',
    name: 'Comedy Night',
    date: '2026-08-01',
    time: '8:00 PM',
    location: 'Portland',
    venueName: 'The Basement',
    status: 'upcoming',
    performers: [
      {
        id: 'p1',
        name: 'Alice',
        walkOnMusic: dataUrl,
        walkOnMusicName: 'Intro.mp3',
        walkOnMusicLink: 'https://youtube.com/watch?v=x',
        videoLink: 'https://vimeo.com/123',
      },
    ],
    artists: [
      { id: 'a1', name: 'Bea', walkOnMusic: dataUrl, walkOnMusicName: 'Bea.mp3' },
    ],
    schedule: [{ id: 'c1', time: '8:00', description: 'Open', music: dataUrl, musicName: 'Open.mp3' }],
    hosts: [{ id: 'h1', name: 'Cal', isHosting: true }],
    djSongs: [],
    staff: [],
    vendors: [{ id: 'v1', name: 'Tacos' }],
    expenses: [{ id: 'e1', category: 'venue', itemName: 'rent', cost: 100 }],
    createdAt: 'now',
    updatedAt: 'now',
  };
}

describe('stripShowMediaForTrash', () => {
  it('removes every embedded data: URL', () => {
    const stripped = stripShowMediaForTrash(makeShow());
    const json = JSON.stringify(stripped);
    expect(json).not.toContain('data:audio');
    expect(json).not.toContain('base64');
  });

  it('keeps names, links, and non-media fields', () => {
    const stripped = stripShowMediaForTrash(makeShow());
    expect(stripped.name).toBe('Comedy Night');
    expect(stripped.performers[0].name).toBe('Alice');
    expect(stripped.performers[0].walkOnMusicName).toBe('Intro.mp3');
    expect(stripped.performers[0].walkOnMusicLink).toBe('https://youtube.com/watch?v=x');
    expect(stripped.performers[0].videoLink).toBe('https://vimeo.com/123');
    expect(stripped.artists[0].walkOnMusicName).toBe('Bea.mp3');
    expect(stripped.schedule[0].musicName).toBe('Open.mp3');
  });

  it('keeps media-store references (non-data URIs)', () => {
    const show = makeShow();
    show.performers[0].walkOnMusic = 'media:abc123';
    const stripped = stripShowMediaForTrash(show);
    expect(stripped.performers[0].walkOnMusic).toBe('media:abc123');
  });

  it('does not mutate the original show', () => {
    const show = makeShow();
    stripShowMediaForTrash(show);
    expect(show.performers[0].walkOnMusic).toBe(dataUrl);
  });

  it('retains shared headshots while dropping embedded legacy photos from trash', () => {
    const show = makeShow();
    show.performers[0].photo = 'data:image/jpeg;base64,AA';
    show.artists[0].photo = 'media:artist-photo#1';
    const stripped = stripShowMediaForTrash(show);
    expect(stripped.performers[0].photo).toBeUndefined();
    expect(stripped.artists[0].photo).toBe('media:artist-photo#1');
    expect(show.performers[0].photo).toBe('data:image/jpeg;base64,AA');
  });

  it('keeps a surprise guest a surprise guest, so a restored show still keeps the secret', () => {
    const show = makeShow();
    show.performers[0].surpriseGuest = true;
    expect(stripShowMediaForTrash(show).performers[0].surpriseGuest).toBe(true);
  });

  it('exports a sane trash cap', () => {
    expect(MAX_TRASH_ITEMS).toBeGreaterThan(0);
    expect(MAX_TRASH_ITEMS).toBeLessThanOrEqual(50);
  });
});

describe('restoring a show to where it was', () => {
  const list = (...ids: string[]): Show[] => ids.map((id) => ({ ...makeShow(), id }));
  const ids = (shows: Show[]) => shows.map((s) => s.id);
  const without = (shows: Show[], id: string) => shows.filter((s) => s.id !== id);

  it('puts a show back between the shows it sat between', () => {
    const shows = list('a', 'b', 'c');
    const item = makeTrashItem(shows[1], shows, 't1', 'now');
    expect(ids(restoreIntoList(item, without(shows, 'b')))).toEqual(['a', 'b', 'c']);
  });

  it('puts the first and the last show back at the ends', () => {
    const shows = list('a', 'b', 'c');
    const first = makeTrashItem(shows[0], shows, 't1', 'now');
    const last = makeTrashItem(shows[2], shows, 't2', 'now');
    expect(ids(restoreIntoList(first, without(shows, 'a')))).toEqual(['a', 'b', 'c']);
    expect(ids(restoreIntoList(last, without(shows, 'c')))).toEqual(['a', 'b', 'c']);
  });

  it('falls back to the show above when the one below is gone too', () => {
    const shows = list('a', 'b', 'c');
    const item = makeTrashItem(shows[1], shows, 't1', 'now');
    expect(ids(restoreIntoList(item, list('a')))).toEqual(['a', 'b']);
  });

  it('leads the list when neither neighbour is left, or none was recorded', () => {
    const shows = list('a', 'b', 'c');
    const item = makeTrashItem(shows[1], shows, 't1', 'now');
    expect(ids(restoreIntoList(item, list('x', 'y')))).toEqual(['b', 'x', 'y']);
    expect(ids(restoreIntoList({ id: 't', type: 'show', data: shows[1], deletedAt: 'now' }, list('x')))).toEqual(['b', 'x']);
  });

  it('does not duplicate a show that is already back', () => {
    const shows = list('a', 'b');
    const item = makeTrashItem(shows[1], shows, 't1', 'now');
    expect(restoreIntoList(item, shows)).toBe(shows);
  });

  it('gives the show back unchanged', () => {
    const show = makeShow();
    show.performers[0].walkOnMusic = 'media:abc123';
    show.artists[0].walkOnMusic = 'media:bea#1';
    show.schedule[0].music = 'media:cue#1';
    const item = makeTrashItem(show, [show], 't1', 'now');
    expect(restoreIntoList(item, [])).toEqual([show]);
  });
});
