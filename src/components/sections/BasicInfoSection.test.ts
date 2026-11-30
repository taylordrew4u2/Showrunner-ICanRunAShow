import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Show } from '../../types';
import { BasicInfoSection } from './BasicInfoSection';

function show(over: Partial<Show> = {}): Show {
  return {
    id: 's1', name: 'Basement Hour', date: '2026-03-12', time: '8:00 PM', location: '14 Wharf St', venueName: 'The Cellar',
    status: 'upcoming', performers: [], artists: [], schedule: [], hosts: [], djSongs: [], staff: [], expenses: [],
    createdAt: '2026-03-01T00:00:00.000Z', updatedAt: '2026-03-01T00:00:00.000Z', ...over,
  };
}
const render = (over: Partial<Show> = {}) =>
  renderToStaticMarkup(createElement(BasicInfoSection, { show: show(over), onChange: () => undefined }));

describe('the venue’s Instagram in Basic Info', () => {
  it('has its own field straight after the venue name, empty on a show saved without one', () => {
    const html = render();
    expect(html.indexOf('Venue Name')).toBeLessThan(html.indexOf('Venue Instagram'));
    expect(html.indexOf('Venue Instagram')).toBeLessThan(html.indexOf('Ticket Link'));
    expect(html).not.toContain('section-field__note');
    expect(html).not.toMatch(/Open @/);
  });

  it('shows the handle it will be tagged by, linked to the profile', () => {
    const html = render({ venueSocial: 'https://www.instagram.com/thecellarroom/' });
    expect(html).toContain('value="https://www.instagram.com/thecellarroom/"');
    expect(html).toContain('href="https://www.instagram.com/thecellarroom/"');
    expect(html).toMatch(/Open (?:<!-- -->)?@thecellarroom/);
    expect(render({ venueSocial: 'thecellarroom' })).toContain('href="https://instagram.com/thecellarroom"');
  });

  it('says so when what was typed cannot be read as a handle', () => {
    const html = render({ venueSocial: 'https://www.instagram.com/p/abc123/' });
    expect(html).toContain('the venue won&#x27;t be tagged in Post copy');
    expect(html).not.toMatch(/Open @/);
  });

  it('counts a website typed there as not a handle, and offers no profile to open', () => {
    for (const typed of ['thecellar.com', 'www.thecellar.com']) {
      const html = render({ venueSocial: typed });
      expect(html).toContain('section-field__note');
      expect(html).not.toMatch(/Open (?:<!-- -->)?@/);
    }
  });

  it('keeps the link and the note out of the field’s name', () => {
    const label = (html: string) => /<label[^>]*>(?:(?!<\/label>).)*Venue Instagram(?:(?!<\/label>).)*<\/label>/s.exec(html)?.[0] ?? '';
    const unread = label(render({ venueSocial: 'https://www.instagram.com/p/abc123/' }));
    expect(unread).toContain('<input');
    expect(unread).not.toContain('read as a handle');
    const read = label(render({ venueSocial: '@thecellarroom' }));
    expect(read).toContain('<input');
    expect(read).not.toContain('Open');
  });

  it('gives the note as the field’s description, from a place that reads it out when it appears', () => {
    const html = render({ venueSocial: '@the cellar' });
    expect(html).toContain('aria-describedby="venue-social-note"');
    expect(html).toMatch(/<div role="status" id="venue-social-note"><span class="section-field__note">/);
    // There before there is anything to say, so its arrival is announced.
    expect(render({ venueSocial: '@thecellarroom' })).toContain('<div role="status" id="venue-social-note"></div>');
    expect(render()).toContain('<div role="status" id="venue-social-note"></div>');
  });
});
