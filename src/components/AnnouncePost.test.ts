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

  it('does not name them as host, and says they were left off', () => {
    const html = render({ venueSocial: '@thecellarroom', host: 'Secret', performers: [secret] });
    expect(html).not.toContain('Hosted by');
    expect(withheldNote(html)).toBe('Left off as a surprise guest: Secret.');
    expect(note(html)).toBeNull();
  });

  it('says the same for someone marked hosting on the older hosts list', () => {
    const html = render({ venueSocial: '@thecellarroom', hosts: [{ id: 'h1', name: ' secret ', isHosting: true }], performers: [secret] });
    expect(html).not.toContain('Hosted by');
    expect(withheldNote(html)).toBe('Left off as a surprise guest: Secret.');
    expect(note(html)).toBeNull();
  });

  it('says who else was left off with them', () => {
    const html = render({
      venueSocial: '@thecellarroom', host: 'Secret',
      performers: [secret, { id: 'g2', name: 'Rae Sun', surpriseGuest: true }],
    });
    expect(withheldNote(html)).toBe('Left off as surprise guests: Secret, Rae Sun.');
    expect(note(html)).toBeNull();
  });
});

describe('the post cannot be copied until the venue is tagged', () => {
  const people = [{ id: 'p1', name: 'Dev Okonjo', socialMedia: '@devokonjo' }];
  const withField = (over: Partial<Show> = {}) =>
    renderToStaticMarkup(createElement(AnnouncePost, { show: show(over), onClose: () => undefined, onUpdate: () => undefined }))
      .replace(/<!-- -->/g, '')
      .replace(/&#x27;/g, "'");
  /** The copy buttons as rendered: their words, and whether each can be pressed. */
  const copyButtons = (html: string) =>
    [...html.matchAll(/<button class="btn btn--(?:secondary|primary)"([^>]*)>(.*?)<\/button>/g)].map((match) => ({
      says: match[2],
      held: /\sdisabled=""/.test(match[1]),
    }));
  const required = (html: string) => /<div class="announce__required"[^>]*>(.*?)<\/div>/s.exec(html)?.[1] ?? null;

  it('holds both copy buttons and says why when no venue Instagram is saved', () => {
    const html = withField({ performers: people });
    expect(copyButtons(html)).toEqual([
      { says: 'Copy tags (1)', held: true },
      { says: 'Copy everything', held: true },
    ]);
    expect(required(html)).toContain("Add the venue's Instagram to copy this post.");
    // The field is right there, named as it is in Basic Info, and marked required.
    expect(html).toMatch(/<input[^>]*id="announce-venue-social"[^>]*required=""/);
    expect(html).toContain('<label class="announce__required-label" for="announce-venue-social">Venue Instagram</label>');
  });

  it('holds them when what is saved cannot be read, and when no venue is named at all', () => {
    for (const over of [{ venueSocial: 'thecellar.com' }, { venueName: '' }]) {
      const html = withField({ performers: people, ...over });
      expect(copyButtons(html).map((button) => button.held)).toEqual([true, true]);
      expect(required(html)).not.toBeNull();
    }
    expect(withField({ venueSocial: 'thecellar.com' })).toContain(
      "This doesn't read as a handle or a profile link, so the venue won't be tagged in Post copy. A handle starts with @.",
    );
  });

  it('lets the post be copied, and asks for nothing, once the venue is tagged', () => {
    for (const over of [{ venueSocial: '@thecellarroom' }, { venueName: 'The Cellar @thecellarroom' }]) {
      const html = withField({ performers: people, ...over });
      expect(copyButtons(html)).toEqual([
        { says: 'Copy tags (2)', held: false },
        { says: 'Copy everything', held: false },
      ]);
      expect(required(html)).toBeNull();
      expect(html).not.toContain('announce-venue-social');
    }
  });

  it('keeps the caption from being edited until then, so the handle lands in it when added', () => {
    expect(withField()).toMatch(/<textarea[^>]*readOnly=""/);
    expect(withField({ venueSocial: '@thecellarroom' })).not.toMatch(/<textarea[^>]*readOnly=""/);
  });

  it('says where to add it when the screen cannot save it itself', () => {
    const html = render({ performers: people });
    expect(required(html)).toContain('beside the venue name in Basic Info');
    expect(html).not.toContain('announce-venue-social');
    expect(copyButtons(html).map((button) => button.held)).toEqual([true, true]);
  });
});
