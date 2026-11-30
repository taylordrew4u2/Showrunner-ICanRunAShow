import { describe, it, expect } from 'vitest';
import { healShow } from './showHealing';
import { buildOverview } from './showsOverview';

describe('healShow', () => {
  it('keeps a show whose list fields were never written', () => {
    // What the shows page does to every row, unguarded, on every render.
    const healed = healShow({ id: 'a', name: 'Late Night' });
    expect(healed).not.toBeNull();
    expect(healed!.performers).toEqual([]);
    expect(healed!.artists).toEqual([]);
    expect(healed!.schedule).toEqual([]);
    expect(healed!.hosts).toEqual([]);
    expect(healed!.djSongs).toEqual([]);
    expect(healed!.staff).toEqual([]);
    expect(healed!.expenses).toEqual([]);
  });

  it('lets a partial show through the dashboard that used to throw on it', () => {
    const healed = healShow({ id: 'a', name: 'Late Night', date: '2026-08-20' });
    expect(() => buildOverview([healed!], new Date(2026, 7, 14))).not.toThrow();
    expect(buildOverview([healed!], new Date(2026, 7, 14)).upcomingCount).toBe(1);
  });

  it('preserves everything it does not have to repair', () => {
    const performers = [{ id: 'p', name: 'Ada Cole' }];
    const healed = healShow({
      id: 'a',
      name: 'Late Night',
      date: '2026-08-20',
      time: '20:00',
      venueName: 'The Cellar',
      status: 'in-progress',
      performers,
    });
    expect(healed!.name).toBe('Late Night');
    expect(healed!.date).toBe('2026-08-20');
    expect(healed!.time).toBe('20:00');
    expect(healed!.venueName).toBe('The Cellar');
    expect(healed!.status).toBe('in-progress');
    expect(healed!.performers).toBe(performers);
  });

  it('leaves a surprise guest flagged on the way in from storage', () => {
    // Nothing to migrate: the flag is optional, and a show from before it
    // existed reads as a bill with no surprises.
    const healed = healShow({ id: 'a', performers: [{ id: 'g', name: 'Miles Trent', surpriseGuest: true }] });
    expect(healed!.performers[0].surpriseGuest).toBe(true);
  });

  it('leaves a recap’s ticket sales and other costs as they were stored', () => {
    // Both optional: a recap from before them reads as nothing sold at the
    // door and nothing spent beyond the vendors.
    const recap = { attendance: 60, ticketSales: 400, merchSales: 50, otherCosts: 75, profitLoss: 125 };
    expect(healShow({ id: 'a', recap })!.recap).toEqual(recap);
    expect(healShow({ id: 'b', recap: { merchSales: 50 } })!.recap).toEqual({ merchSales: 50 });
  });

  it('replaces a status it cannot render with one it can', () => {
    expect(healShow({ id: 'a', status: 'archived' })!.status).toBe('upcoming');
  });

  it('names an unnamed show rather than listing a blank row', () => {
    expect(healShow({ id: 'a' })!.name).toBe('Untitled show');
    expect(healShow({ id: 'a', name: '   ' })!.name).toBe('Untitled show');
    expect(healShow({ id: 'a', name: 42 })!.name).toBe('Untitled show');
  });

  it('drops a list field that came back as something other than a list', () => {
    const healed = healShow({ id: 'a', vendors: 'none', scenes: 3 });
    expect(healed!.vendors).toBeUndefined();
    expect(healed!.scenes).toBeUndefined();
  });

  it('rejects a blob with nothing to identify it by', () => {
    // No id means it can't be opened, edited, or saved back — the row has to
    // stay ciphertext rather than become a card that breaks on touch.
    expect(healShow({ name: 'Late Night' })).toBeNull();
    expect(healShow({ id: '' })).toBeNull();
    expect(healShow(null)).toBeNull();
    expect(healShow('a show')).toBeNull();
    expect(healShow([{ id: 'a' }])).toBeNull();
  });
});

describe('healShow and the hosts', () => {
  it('leaves a show saved with its one host exactly as it was', () => {
    const healed = healShow({ id: 'a', name: 'Late Night', host: 'Jo Park' })!;
    expect(healed.host).toBe('Jo Park');
    for (const field of ['hostSocial', 'hostComicId', 'coHost', 'coHostSocial', 'coHostComicId']) {
      expect(healed).not.toHaveProperty(field);
    }
  });

  it('keeps two hosts, their handles and their Rolodex links', () => {
    const saved = {
      id: 'a', name: 'Late Night',
      host: 'Jo Park', hostSocial: '@jopark', hostComicId: 'c-jo',
      coHost: 'Dev Okonjo', coHostSocial: '@devokonjo', coHostComicId: 'c-dev',
    };
    expect(healShow({ ...saved })).toMatchObject(saved);
  });

  it('drops a host field that is not text rather than printing it', () => {
    const healed = healShow({ id: 'a', name: 'Late Night', host: { name: 'Jo' }, hostSocial: 7, coHost: ['Dev'], coHostSocial: null })!;
    for (const field of ['host', 'hostSocial', 'coHost', 'coHostSocial']) expect(healed).not.toHaveProperty(field);
  });

  it('makes a lone second host the host, where everything older looks for one', () => {
    const healed = healShow({ id: 'a', name: 'Late Night', coHost: 'Dev Okonjo', coHostSocial: '@devokonjo', coHostComicId: 'c-dev' })!;
    expect(healed).toMatchObject({ host: 'Dev Okonjo', hostSocial: '@devokonjo', hostComicId: 'c-dev' });
    expect(healed.coHost).toBeUndefined();
    expect(healed.coHostSocial).toBeUndefined();
    expect(healed.coHostComicId).toBeUndefined();
  });
});

describe('healShow and the venue’s Instagram', () => {
  it('keeps one as it was typed, and adds none to a show saved without', () => {
    expect(healShow({ id: 'a', venueName: 'The Cellar', venueSocial: '@thecellarroom' })!.venueSocial).toBe('@thecellarroom');
    expect('venueSocial' in healShow({ id: 'a', venueName: 'The Cellar' })!).toBe(false);
  });

  it('drops one that is not text rather than printing it', () => {
    const healed = healShow({ id: 'a', venueName: 'The Cellar', venueSocial: { handle: '@x' } });
    expect('venueSocial' in healed!).toBe(false);
    expect(healed!.venueName).toBe('The Cellar');
  });
});
