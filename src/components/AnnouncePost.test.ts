import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Show } from '../types';
import { AnnouncePost } from './AnnouncePost';

function show(over: Partial<Show> = {}): Show {
  return {
    id: 's1', name: 'Basement Hour', date: '2026-03-12', time: '8:00 PM', location: '14 Wharf St', venueName: 'The Cellar',
    status: 'upcoming', performers: [], artists: [], schedule: [], hosts: [], djSongs: [], staff: [], expenses: [],
    createdAt: '2026-03-01T00:00:00.000Z', updatedAt: '2026-03-01T00:00:00.000Z', ...over,
  };
}
const render = (over: Partial<Show> = {}) =>
  renderToStaticMarkup(createElement(AnnouncePost, { show: show(over), onClose: () => undefined }))
    .replace(/<!-- -->/g, '')
    .replace(/&#x27;/g, "'");
/** The untagged note's words, or null when the post screen has nothing to say. */
const note = (html: string) => /<p class="announce__missing">.*?<span>(.*?)<\/span><\/p>/s.exec(html)?.[1] ?? null;

describe('what the post screen says is not tagged', () => {
  it('says a named venue with no Instagram saved will not be tagged, and where to add one', () => {
    expect(note(render())).toBe(
      "No Instagram saved for the venue, The Cellar — it won't be tagged until you add one beside the venue name in Basic Info.",
    );
  });

  it('says nothing once the venue has one, and puts it in the caption and the tag count', () => {
    const html = render({ venueSocial: '@thecellarroom' });
    expect(note(html)).toBeNull();
    expect(html).toContain('The Cellar @thecellarroom, 14 Wharf St');
    expect(html).toContain('Copy tags (1)');
  });

  it('keeps people and the venue apart in one note', () => {
    const html = render({ performers: [{ id: 'p1', name: 'Dev Okonjo' }] });
    const text = note(html);
    expect(text).toContain("No handle saved for Dev Okonjo — they won't be tagged until you add one to their profile, or beside a host's name.");
    expect(text).toContain('No Instagram saved for the venue, The Cellar');
    // One note, so there is one place to look.
    expect(html.match(/announce__missing/g)).toHaveLength(1);
  });

  it('still names only the people when the venue is tagged, or no venue is named', () => {
    const people = [{ id: 'p1', name: 'Dev Okonjo' }];
    expect(note(render({ venueSocial: '@thecellarroom', performers: people }))).not.toContain('venue');
    expect(note(render({ venueName: '', performers: people }))).not.toContain('venue');
    expect(note(render({ venueName: '' }))).toBeNull();
  });

  it('says a saved Instagram can’t be read, not that none is saved', () => {
    for (const typed of ['https://www.instagram.com/p/abc123/', 'Instagram: @thecellarroom', 'thecellar.com']) {
      const text = note(render({ venueSocial: typed }));
      expect(text).toBe(
        `The venue's Instagram, “${typed}”, doesn't read as a handle or a profile link — it is left out until you fix it beside the venue name in Basic Info.`,
      );
      expect(text).not.toContain('No Instagram saved');
    }
    // With no venue named either: it was typed, so it is still said.
    expect(note(render({ venueName: '', venueSocial: '@the cellar' }))).toContain("“@the cellar”, doesn't read as a handle");
  });

  it('says nothing about a venue whose handle is in its name', () => {
    const html = render({ venueName: 'The Cellar @thecellarroom' });
    expect(note(html)).toBeNull();
    expect(html).toContain('Copy tags (1)');
  });
});

describe('what the post screen says about a host who is also a surprise guest', () => {
  const withheldNote = (html: string) => /<p class="announce__withheld">.*?<span>(.*?)<\/span><\/p>/s.exec(html)?.[1] ?? null;
  const secret = { id: 'g1', name: 'Secret', surpriseGuest: true };

  it('names them as host without saying they were left off or have no handle', () => {
    const html = render({ venueSocial: '@thecellarroom', host: 'Secret', performers: [secret] });
    expect(html).toContain('Hosted by Secret');
    expect(withheldNote(html)).toBeNull();
    expect(note(html)).toBeNull();
  });

  it('says the same for someone marked hosting on the older hosts list', () => {
    const html = render({ venueSocial: '@thecellarroom', hosts: [{ id: 'h1', name: ' secret ', isHosting: true }], performers: [secret] });
    expect(html).toContain('Hosted by secret');
    expect(withheldNote(html)).toBeNull();
    expect(note(html)).toBeNull();
  });

  it('still says who else was left off', () => {
    const html = render({
      venueSocial: '@thecellarroom', host: 'Secret',
      performers: [secret, { id: 'g2', name: 'Rae Sun', surpriseGuest: true }],
    });
    expect(withheldNote(html)).toBe('Left off as a surprise guest: Rae Sun.');
    expect(note(html)).toBeNull();
  });
});
