import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ShowForm, storedShowTime } from './ShowForm';
import { clockLabel } from '../utils/elapsed';

describe('the time typed on the New Show form', () => {
  it('is saved as the clock time the show page and timeline read', () => {
    expect(storedShowTime('Doors 8:30 Show 9')).toBe(clockLabel(21 * 60));
    expect(storedShowTime('8pm')).toBe(clockLabel(20 * 60));
  });

  it('is kept as typed, minus stray spaces, when no clock time can be read from it', () => {
    expect(storedShowTime('  after the football  ')).toBe('after the football');
    expect(storedShowTime('')).toBe('');
  });
});

describe('the New Show dialog', () => {
  it('is named by the form heading', () => {
    // The dialog App opens the form in points at this heading. With no id
    // to point at, a screen reader announced it as an unnamed "dialog".
    const html = renderToStaticMarkup(
      createElement(ShowForm, { onSave: () => undefined, onCancel: () => undefined }),
    );
    const heading = /<h2\b[^>]*\bid="([^"]+)"[^>]*>New Show<\/h2>/.exec(html);
    expect(heading).not.toBeNull();
    const app = readFileSync(new URL('../App.tsx', import.meta.url), 'utf8');
    const modal = /<Modal\b(?:=>|[^>])*>\s*<ShowForm\b/.exec(app);
    expect(modal?.[0]).toContain(`labelledBy="${heading?.[1]}"`);
  });
});

describe('the venue’s Instagram on the New Show form', () => {
  const render = (initial?: Parameters<typeof ShowForm>[0]['initial']) => renderToStaticMarkup(
    createElement(ShowForm, { initial, onSave: () => undefined, onCancel: () => undefined }),
  );

  it('is asked for straight after the venue name', () => {
    const html = render();
    expect(html).toContain('Venue Instagram');
    expect(html.indexOf('Venue Name')).toBeLessThan(html.indexOf('Venue Instagram'));
    expect(html.indexOf('Venue Instagram')).toBeLessThan(html.indexOf('>Location'));
  });

  it('opens on the one the show already has', () => {
    expect(render({ venueName: 'The Cellar', venueSocial: '@thecellarroom' })).toContain('value="@thecellarroom"');
  });

  it('says under the field when what is there can’t be read, and nothing when it can', () => {
    const unread = render({ venueName: 'The Cellar', venueSocial: 'https://www.instagram.com/p/abc123/' });
    expect(unread).toMatch(/<div role="status" id="show-form-venue-social-note"><p class="show-form__note">This doesn(?:'|&#x27;)t read as a handle or a profile link, so the venue won(?:'|&#x27;)t be tagged in Post copy\./);
    expect(render({ venueSocial: 'thecellar.com' })).toContain('show-form__note');
    const read = render({ venueName: 'The Cellar', venueSocial: '@thecellarroom' });
    expect(read).not.toContain('show-form__note');
    // The place it is read out from is there before there is anything to say.
    expect(read).toContain('<div role="status" id="show-form-venue-social-note"></div>');
    expect(render()).not.toContain('show-form__note');
  });

  it('keeps the note out of the field’s name, and gives it as the field’s description', () => {
    const html = render({ venueSocial: '@the cellar' });
    const label = /<label[^>]*>Venue Instagram<input[^>]*><\/label>/.exec(html)?.[0];
    expect(label).toBeDefined();
    expect(label).toContain('aria-describedby="show-form-venue-social-note"');
  });
});
