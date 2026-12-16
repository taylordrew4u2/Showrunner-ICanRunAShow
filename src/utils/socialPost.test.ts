import { describe, expect, it } from 'vitest';
import { buildSocialPost, hostLine, postTags, toHandle, unreadVenueSocial, untaggedNames, untaggedVenue, venueHandle } from './socialPost';
import type { Show } from '../types';

function show(overrides: Partial<Show> = {}): Show {
  return {
    id: 's1',
    name: 'Basement Hour',
    date: '2026-03-12',
    time: '20:00',
    location: '14 Wharf St',
    venueName: 'The Cellar',
    status: 'upcoming',
    performers: [],
    artists: [],
    schedule: [],
    hosts: [],
    djSongs: [],
    staff: [],
    expenses: [],
    createdAt: '2026-03-01T00:00:00.000Z',
    ...overrides,
  } as Show;
}

describe('toHandle', () => {
  it('takes the handle however the producer typed it', () => {
    expect(toHandle('@monasable')).toBe('@monasable');
    expect(toHandle('monasable')).toBe('@monasable');
    expect(toHandle('  @monasable  ')).toBe('@monasable');
  });

  it('pulls the handle out of a pasted profile link', () => {
    expect(toHandle('https://instagram.com/monasable')).toBe('@monasable');
    expect(toHandle('https://www.tiktok.com/@mona.sable')).toBe('@mona.sable');
    expect(toHandle('instagram.com/monasable/')).toBe('@monasable');
    expect(toHandle('https://www.instagram.com/monasable/?hl=en')).toBe('@monasable');
    expect(toHandle('https://x.com/monasable')).toBe('@monasable');
    expect(toHandle('https://twitter.com/monasable')).toBe('@monasable');
    expect(toHandle('https://www.threads.net/@monasable')).toBe('@monasable');
    expect(toHandle('https://youtube.com/@monasable')).toBe('@monasable');
  });

  it('does not take a profile link apart where its first part is not a handle', () => {
    // These were tagged "@channel", "@c", "@user", "@profile.php" and "@p".
    expect(toHandle('https://youtube.com/channel/UC123')).toBeNull();
    expect(toHandle('https://www.youtube.com/c/janecomedy')).toBeNull();
    expect(toHandle('youtube.com/user/janecomedy')).toBeNull();
    expect(toHandle('https://www.facebook.com/profile.php?id=1000')).toBeNull();
    expect(toHandle('https://instagram.com/p/abc')).toBeNull();
    expect(toHandle('https://www.instagram.com/reel/abc/')).toBeNull();
    // TikTok's own Share button copies a link like this one. It was "@t".
    expect(toHandle('https://www.tiktok.com/t/ZT8abc/')).toBeNull();
    expect(toHandle('https://www.tiktok.com/@mona.sable/video/7301')).toBe('@mona.sable');
  });

  it('does not make a handle out of a link to anywhere else', () => {
    // Was "@https://my-site.com/jane", tag and all.
    expect(toHandle('https://my-site.com/jane')).toBeNull();
    expect(toHandle('janecomedy.com/about')).toBeNull();
  });

  it('still reads a handle with a dot in it as a handle, not a web address', () => {
    expect(toHandle('mona.sable')).toBe('@mona.sable');
    expect(toHandle('@mona.sable')).toBe('@mona.sable');
  });

  it('treats a blank or a sentence as no handle at all', () => {
    expect(toHandle(undefined)).toBeNull();
    expect(toHandle('   ')).toBeNull();
    expect(toHandle('ask her for it')).toBeNull();
  });
});

describe('postTags', () => {
  it('collects the bill in billing order', () => {
    const tags = postTags(
      show({
        performers: [
          { id: 'p1', name: 'Renata Cruz', socialMedia: '@renatadoesbits' },
          { id: 'p2', name: 'Mona Sable', socialMedia: 'monasable' },
        ],
      }),
    );

    expect(tags).toEqual(['@renatadoesbits', '@monasable']);
  });

  it('does not tag the same account twice when someone is on twice', () => {
    const tags = postTags(
      show({
        performers: [
          { id: 'p1', name: 'Renata Cruz', socialMedia: '@renatadoesbits' },
          { id: 'p2', name: 'Renata Cruz (closing)', socialMedia: '@RenataDoesBits' },
        ],
      }),
    );

    expect(tags).toEqual(['@renatadoesbits']);
  });

  it('includes artists, who are on the bill too', () => {
    const tags = postTags(
      show({
        performers: [{ id: 'p1', name: 'Mona Sable', socialMedia: '@monasable' }],
        artists: [{ id: 'a1', name: 'Odile Marchand', socialMedia: '@odilemarchand' }],
      }),
    );

    expect(tags).toEqual(['@monasable', '@odilemarchand']);
  });
});

describe('untaggedNames', () => {
  it('names anyone with no handle, so the gap is visible before posting', () => {
    const missing = untaggedNames(
      show({
        performers: [
          { id: 'p1', name: 'Mona Sable', socialMedia: '@monasable' },
          { id: 'p2', name: 'Dev Okonjo' },
        ],
      }),
    );

    expect(missing).toEqual(['Dev Okonjo']);
  });
});

describe('buildSocialPost', () => {
  it('writes the whole caption from the booking', () => {
    const post = buildSocialPost(
      show({
        ticketLink: 'https://icanrunashow.com/live/cellar-thu',
        performers: [
          { id: 'p1', name: 'Renata Cruz', socialMedia: '@renatadoesbits' },
          { id: 'p2', name: 'Dev Okonjo' },
        ],
      }),
    );

    expect(post.text).toBe(
      [
        'BASEMENT HOUR',
        // In words, as the cards print it — never the stored "2026-03-12 · 20:00".
        `${new Date(2026, 2, 12).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })} · ${new Date(2000, 0, 1, 20, 0).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`,
        'The Cellar, 14 Wharf St',
        '',
        'Renata Cruz @renatadoesbits',
        'Dev Okonjo',
        '',
        'Tickets: https://icanrunashow.com/live/cellar-thu',
        '',
        '@renatadoesbits',
      ].join('\n'),
    );
    expect(post.tags).toEqual(['@renatadoesbits']);
    expect(post.untagged).toEqual(['Dev Okonjo']);
  });

  it('always names the host, who is on the bill but not in the performer list', () => {
    const post = buildSocialPost(show({
      host: 'Jo Park',
      performers: [{ id: 'p1', name: 'Renata Cruz', socialMedia: '@renatadoesbits' }],
    }));
    const lines = post.text.split('\n');
    expect(lines[3]).toBe('Hosted by Jo Park');
    // Before the bill, so the host reads as the host and not as the last act on.
    expect(lines.indexOf('Hosted by Jo Park')).toBeLessThan(lines.indexOf('Renata Cruz @renatadoesbits'));
  });

  it('takes the host from the hosts list when the host field is empty, with their handle if they perform too', () => {
    const post = buildSocialPost(show({
      hosts: [
        { id: 'h1', name: 'Dev Okonjo', isHosting: true },
        { id: 'h2', name: 'Someone Else', isHosting: false },
      ],
      performers: [{ id: 'p1', name: 'Dev Okonjo', socialMedia: '@devokonjo' }],
    }));
    expect(post.text).toContain('Hosted by Dev Okonjo @devokonjo');
    expect(post.text).not.toContain('Someone Else');
  });

  it('leaves out the ticket line when there is no link to give', () => {
    const post = buildSocialPost(show());

    expect(post.text).not.toContain('Tickets:');
    expect(post.tags).toEqual([]);
    expect(post.withheld).toEqual([]);
  });
});

describe('a post with a surprise guest on the bill', () => {
  const booked = show({
    performers: [
      { id: 'p1', name: 'Renata Cruz', socialMedia: '@renatadoesbits' },
      { id: 'g1', name: 'Miles Trent', socialMedia: '@milestrent', surpriseGuest: true },
      { id: 'g2', name: 'Rae Sun', surpriseGuest: true },
    ],
  });

  it('names and tags nobody kept for a surprise, anywhere in the caption', () => {
    const post = buildSocialPost(booked);
    expect(post.text).toContain('Renata Cruz @renatadoesbits');
    expect(post.text).not.toMatch(/Miles Trent|milestrent|Rae Sun/);
    expect(post.tags).toEqual(['@renatadoesbits']);
    expect(postTags(booked)).toEqual(['@renatadoesbits']);
  });

  it('does not list a guest with no handle as someone to chase for one', () => {
    expect(untaggedNames(booked)).toEqual([]);
    expect(buildSocialPost(booked).untagged).toEqual([]);
  });

  it('tells the producer who it left off, so a missing name reads as kept back, not forgotten', () => {
    expect(buildSocialPost(booked).withheld).toEqual(['Miles Trent', 'Rae Sun']);
  });

  it('does not name a guest as the host either', () => {
    const post = buildSocialPost({ ...booked, host: 'Miles Trent' });
    expect(post.text).not.toMatch(/Hosted by|Miles Trent|milestrent/);
    expect(post.withheld).toEqual(['Miles Trent', 'Rae Sun']);
  });
});

describe('a post has to tag the venue', () => {
  it('says the venue is tagged from its Instagram, or from a handle in its name', () => {
    expect(buildSocialPost(show({ venueSocial: '@thecellarroom' })).venueTagged).toBe(true);
    expect(buildSocialPost(show({ venueSocial: 'https://www.instagram.com/thecellarroom/' })).venueTagged).toBe(true);
    expect(buildSocialPost(show({ venueName: 'The Cellar @thecellarroom' })).venueTagged).toBe(true);
    // No venue named, and still tagged by its handle alone.
    expect(buildSocialPost(show({ venueName: '', venueSocial: '@thecellarroom' })).venueTagged).toBe(true);
  });

  it('says it is not when none is saved, when what is saved cannot be read, and when no venue is named', () => {
    expect(buildSocialPost(show()).venueTagged).toBe(false);
    expect(buildSocialPost(show({ venueSocial: 'thecellar.com' })).venueTagged).toBe(false);
    expect(buildSocialPost(show({ venueSocial: 'https://www.instagram.com/p/abc123/' })).venueTagged).toBe(false);
    expect(buildSocialPost(show({ venueName: '' })).venueTagged).toBe(false);
  });
});

describe('a post whose host is also flagged as a surprise guest', () => {
  // "Hosted by" them is the same spoiler as a line on the bill, so the post
  // keeps them off the host line too and says once that it left them off.
  const guests = [
    { id: 'p1', name: 'Renata Cruz', socialMedia: '@renatadoesbits' },
    { id: 'g1', name: ' secret ', socialMedia: '@secretact', surpriseGuest: true },
    { id: 'g2', name: 'Rae Sun', surpriseGuest: true },
  ];

  it('leaves them off the host line, the tags and the list of people to chase', () => {
    const hosted = show({ host: 'Secret', hostSocial: '@secrethost', performers: guests });
    const post = buildSocialPost(hosted);
    expect(post.text).not.toMatch(/Hosted by|secret/i);
    expect(post.tags).toEqual(['@renatadoesbits']);
    expect(postTags(hosted)).toEqual(['@renatadoesbits']);
    expect(hostLine(hosted)).toBeNull();
    expect(post.untagged).toEqual([]);
    expect(untaggedNames(hosted)).toEqual([]);
    expect(post.withheld).toEqual(['secret', 'Rae Sun']);
  });

  it('does the same for someone marked hosting on the older hosts list', () => {
    const post = buildSocialPost(show({ hosts: [{ id: 'h1', name: 'SECRET', isHosting: true }], performers: guests }));
    expect(post.text).not.toMatch(/Hosted by|secret/i);
    expect(post.untagged).toEqual([]);
    expect(post.withheld).toEqual(['secret', 'Rae Sun']);
  });

  it('still names the other host, and catches a surprise guest among the artists', () => {
    const post = buildSocialPost(show({
      host: 'Jo Park', hostSocial: '@jopark', coHost: 'Secret', coHostSocial: '@secrethost',
      artists: [{ id: 'a1', name: 'Secret', surpriseGuest: true }] as Show['artists'],
    }));
    expect(post.text).toContain('Hosted by Jo Park @jopark\n');
    expect(post.text).not.toMatch(/secret/i);
    expect(post.tags).toEqual(['@jopark']);
    expect(post.untagged).toEqual([]);
    expect(post.withheld).toEqual(['Secret']);
  });

  it('knows the host by their Rolodex entry when the two names are spelled apart', () => {
    const post = buildSocialPost(show({
      host: 'Mister Secret', hostSocial: '@secrethost', hostComicId: 'c9',
      performers: [{ id: 'g1', name: 'Secret', comicId: 'c9', surpriseGuest: true }],
    }));
    expect(post.text).not.toMatch(/Hosted by|secret/i);
    expect(post.tags).toEqual([]);
    expect(post.withheld).toEqual(['Secret']);
  });

  it('knows them when only the spacing of the name differs', () => {
    const post = buildSocialPost(show({ host: 'Rae  Sun', performers: guests }));
    expect(post.text).not.toMatch(/Hosted by|Rae/);
    expect(post.untagged).toEqual([]);
    expect(post.withheld).toEqual(['secret', 'Rae Sun']);
  });

  it('still says a host was left off when their booking has no name to say', () => {
    const post = buildSocialPost(show({
      host: 'Jo Park', hostComicId: 'c9',
      performers: [{ id: 'g1', name: '  ', comicId: 'c9', surpriseGuest: true }],
    }));
    expect(post.text).not.toContain('Hosted by');
    expect(post.withheld).toEqual(['Jo Park']);
  });

  it('says a guest booked twice only once', () => {
    const post = buildSocialPost(show({
      performers: [{ id: 'g1', name: 'Secret', surpriseGuest: true }],
      artists: [{ id: 'a1', name: 'secret', surpriseGuest: true }] as Show['artists'],
    }));
    expect(post.withheld).toEqual(['Secret']);
  });

  it('still chases a host with no handle who is nobody\'s surprise', () => {
    const post = buildSocialPost(show({ host: 'Jo Park', performers: guests }));
    expect(post.text).toContain('Hosted by Jo Park');
    expect(post.untagged).toEqual(['Jo Park']);
    expect(post.withheld).toEqual(['secret', 'Rae Sun']);
  });
});

describe('a post for a night with hosts and their handles', () => {
  const bill = [
    { id: 'p1', name: 'Renata Cruz', socialMedia: '@renatadoesbits' },
    { id: 'p2', name: 'Dev Okonjo' },
  ];

  it('names two hosts on one line, each with their own handle', () => {
    const post = buildSocialPost(show({
      host: 'Jo Park', hostSocial: '@jopark',
      coHost: 'Mona Sable', coHostSocial: 'https://www.instagram.com/monasable/',
      performers: bill,
    }));
    const lines = post.text.split('\n');
    expect(lines[3]).toBe('Hosted by Jo Park @jopark and Mona Sable @monasable');
    expect(lines.indexOf(lines[3])).toBeLessThan(lines.indexOf('Renata Cruz @renatadoesbits'));
  });

  it('tags the hosts alongside the bill, hosts first and nobody twice', () => {
    const hosted = show({
      host: 'Jo Park', hostSocial: '@jopark',
      // Hosting and performing: one person, one tag.
      coHost: 'Renata Cruz', coHostSocial: '@RenataDoesBits',
      performers: bill,
    });
    expect(postTags(hosted)).toEqual(['@jopark', '@RenataDoesBits']);
    expect(buildSocialPost(hosted).text.split('\n').at(-1)).toBe('@jopark @RenataDoesBits');
  });

  it('gives a host with no handle of their own the one they carry on the bill', () => {
    const post = buildSocialPost(show({ host: 'Renata Cruz', performers: bill }));
    expect(post.text).toContain('Hosted by Renata Cruz @renatadoesbits');
  });

  it('prefers the handle saved beside the host to the one on their booking', () => {
    const post = buildSocialPost(show({ host: 'Renata Cruz', hostSocial: '@renatahosts', performers: bill }));
    expect(post.text).toContain('Hosted by Renata Cruz @renatahosts');
  });

  it('names a host with no handle as someone to chase, once', () => {
    const hosted = show({ host: 'Jo Park', coHost: 'Dev Okonjo', performers: bill });
    expect(buildSocialPost(hosted).text).toContain('Hosted by Jo Park and Dev Okonjo');
    // Dev is on the bill, and is listed there.
    expect(untaggedNames(hosted)).toEqual(['Jo Park', 'Dev Okonjo']);
    expect(untaggedNames(show({ host: 'Jo Park', hostSocial: '@jopark', performers: bill }))).toEqual(['Dev Okonjo']);
  });

  it('leaves a host’s social that is not a handle out of the tags', () => {
    const hosted = show({ host: 'Jo Park', hostSocial: 'https://youtube.com/channel/UC123' });
    expect(buildSocialPost(hosted).text).toContain('Hosted by Jo Park');
    expect(postTags(hosted)).toEqual([]);
    expect(untaggedNames(hosted)).toEqual(['Jo Park']);
  });
});

describe('a post that tags the venue', () => {
  const bill = [
    { id: 'p1', name: 'Renata Cruz', socialMedia: '@renatadoesbits' },
    { id: 'p2', name: 'Dev Okonjo' },
  ];

  it('puts the venue’s handle beside its name on the where-line', () => {
    const post = buildSocialPost(show({ venueSocial: '@thecellarroom', performers: bill }));
    expect(post.text.split('\n')[2]).toBe('The Cellar @thecellarroom, 14 Wharf St');
    expect(post.untaggedVenue).toBeNull();
  });

  it('reads the handle out of a pasted profile link, or a handle typed without its @', () => {
    expect(buildSocialPost(show({ venueSocial: 'https://www.instagram.com/thecellarroom/?hl=en' })).text)
      .toContain('The Cellar @thecellarroom, 14 Wharf St');
    expect(buildSocialPost(show({ venueSocial: '  thecellarroom ' })).text).toContain('The Cellar @thecellarroom');
    expect(venueHandle({ venueSocial: 'instagram.com/thecellarroom' })).toBe('@thecellarroom');
  });

  it('still gives the handle when no venue is named', () => {
    const post = buildSocialPost(show({ venueName: '', venueSocial: '@thecellarroom' }));
    expect(post.text.split('\n')[2]).toBe('@thecellarroom, 14 Wharf St');
    expect(post.tags).toEqual(['@thecellarroom']);
    expect(post.untaggedVenue).toBeNull();
    // And alone on the line with no location either.
    expect(buildSocialPost(show({ venueName: '', location: '', venueSocial: '@thecellarroom' })).text.split('\n')[2])
      .toBe('@thecellarroom');
  });

  it('tags the venue first, then the hosts, then the bill, as the caption names them', () => {
    const hosted = show({
      venueSocial: '@thecellarroom',
      host: 'Jo Park', hostSocial: '@jopark',
      performers: bill,
    });
    expect(postTags(hosted)).toEqual(['@thecellarroom', '@jopark', '@renatadoesbits']);
    const post = buildSocialPost(hosted);
    expect(post.tags).toEqual(['@thecellarroom', '@jopark', '@renatadoesbits']);
    expect(post.text.split('\n').at(-1)).toBe('@thecellarroom @jopark @renatadoesbits');
  });

  it('does not tag one account twice when the venue’s handle is also on the bill', () => {
    const post = buildSocialPost(show({
      venueSocial: '@RenataDoesBits',
      host: 'Jo Park', hostSocial: '@jopark',
      performers: bill,
    }));
    expect(post.tags).toEqual(['@RenataDoesBits', '@jopark']);
  });

  it('says a named venue with no handle is untagged, apart from the people', () => {
    const post = buildSocialPost(show({ performers: bill }));
    expect(post.untaggedVenue).toBe('The Cellar');
    // The list of people is still only people.
    expect(post.untagged).toEqual(['Dev Okonjo']);
    expect(post.text.split('\n')[2]).toBe('The Cellar, 14 Wharf St');
    expect(post.tags).toEqual(['@renatadoesbits']);
  });

  it('counts a venue Instagram that is not a handle as none, and never tags it', () => {
    const linked = show({ venueSocial: 'https://www.instagram.com/p/abc123/' });
    expect(untaggedVenue(linked)).toBe('The Cellar');
    expect(postTags(linked)).toEqual([]);
    expect(buildSocialPost(linked).text.split('\n')[2]).toBe('The Cellar, 14 Wharf St');
  });

  it('has nothing to say about a show with no venue at all', () => {
    const post = buildSocialPost(show({ venueName: '  ', location: '' }));
    expect(post.untaggedVenue).toBeNull();
    expect(post.tags).toEqual([]);
  });

  it('leaves a show saved before venues had a handle exactly as it was', () => {
    const before = show({ ticketLink: 'https://example.com/t', host: 'Jo Park', hostSocial: '@jopark', performers: bill });
    const text = buildSocialPost(before).text;
    expect(text.split('\n')[2]).toBe('The Cellar, 14 Wharf St');
    expect(text.split('\n').at(-1)).toBe('@jopark @renatadoesbits');
    expect(buildSocialPost({ ...before, venueSocial: undefined }).text).toBe(text);
    expect(buildSocialPost({ ...before, venueSocial: '' }).text).toBe(text);
  });
});

describe('the host’s handle, however the host was set', () => {
  const bill = [{ id: 'p1', name: 'Renata Cruz', socialMedia: '@renatadoesbits' }];
  const captionAndTags = (s: Show) => {
    const post = buildSocialPost(s);
    return { hostLine: post.text.split('\n').find((line) => line.startsWith('Hosted by')), tags: post.tags, untagged: post.untagged };
  };

  it('a host picked from the Rolodex is named and tagged with the handle that came with them', () => {
    expect(captionAndTags(show({ host: 'Jo Park', hostSocial: '@jopark', hostComicId: 'c-jo', performers: bill }))).toEqual({
      hostLine: 'Hosted by Jo Park @jopark', tags: ['@jopark', '@renatadoesbits'], untagged: [],
    });
  });

  it('a host typed by hand is tagged with the handle typed beside the name, as a handle or a link', () => {
    expect(captionAndTags(show({ host: 'Jo Park', hostSocial: 'jopark', performers: bill })).tags).toEqual(['@jopark', '@renatadoesbits']);
    expect(captionAndTags(show({ host: 'Jo Park', hostSocial: 'https://instagram.com/jopark', performers: bill }))).toEqual({
      hostLine: 'Hosted by Jo Park @jopark', tags: ['@jopark', '@renatadoesbits'], untagged: [],
    });
  });

  it('a second host is named and tagged after the first', () => {
    expect(captionAndTags(show({
      host: 'Jo Park', hostSocial: '@jopark', coHost: 'Mona Sable', coHostSocial: '@monasable', coHostComicId: 'c-mona', performers: bill,
    }))).toEqual({
      hostLine: 'Hosted by Jo Park @jopark and Mona Sable @monasable', tags: ['@jopark', '@monasable', '@renatadoesbits'], untagged: [],
    });
  });

  it('a second host with nobody in the first place is still the host in the post', () => {
    expect(captionAndTags(show({ coHost: 'Mona Sable', coHostSocial: '@monasable', performers: bill }))).toEqual({
      hostLine: 'Hosted by Mona Sable @monasable', tags: ['@monasable', '@renatadoesbits'], untagged: [],
    });
  });

  it('a host only on the older hosts list, and on the bill, is tagged by the handle on their booking', () => {
    expect(captionAndTags(show({
      hosts: [{ id: 'h1', name: 'Renata Cruz', isHosting: true }],
      performers: [...bill, { id: 'p2', name: 'Mona Sable', socialMedia: '@monasable' }],
    }))).toEqual({
      hostLine: 'Hosted by Renata Cruz @renatadoesbits', tags: ['@renatadoesbits', '@monasable'], untagged: [],
    });
  });

  it('a host only on the older hosts list, and an artist on the bill, is tagged too', () => {
    expect(captionAndTags(show({
      hosts: [{ id: 'h1', name: 'Odile Marchand', isHosting: true }],
      artists: [{ id: 'a1', name: 'Odile Marchand', socialMedia: '@odilemarchand' }],
    })).hostLine).toBe('Hosted by Odile Marchand @odilemarchand');
  });

  it('a host only on the older hosts list, with no handle anywhere, is named and listed to chase', () => {
    expect(captionAndTags(show({ hosts: [{ id: 'h1', name: 'Jo Park', isHosting: true }], performers: bill }))).toEqual({
      hostLine: 'Hosted by Jo Park', tags: ['@renatadoesbits'], untagged: ['Jo Park'],
    });
  });
});

describe('a venue Instagram that is really the venue’s website', () => {
  it.each(['theroom.com', 'www.theroom.com', 'WWW.TheRoom.NYC', 'theroom.co.uk', 'www.theroom'])('does not tag %s as a handle', (typed) => {
    const post = buildSocialPost(show({ venueSocial: typed }));
    expect(venueHandle({ venueSocial: typed })).toBeNull();
    expect(post.text.split('\n')[2]).toBe('The Cellar, 14 Wharf St');
    expect(post.tags).toEqual([]);
    expect(post.untaggedVenue).toBe('The Cellar');
    expect(post.unreadVenueSocial).toBe(typed);
  });

  it('still reads a handle with a dot in it, a handle that starts with @, and a profile link', () => {
    expect(venueHandle({ venueSocial: 'the.cellar.room' })).toBe('@the.cellar.room');
    expect(venueHandle({ venueSocial: 'upstairs.example' })).toBe('@upstairs.example');
    // Starting it with @ says it is a handle, whatever it ends in.
    expect(venueHandle({ venueSocial: '@theroom.com' })).toBe('@theroom.com');
    expect(venueHandle({ venueSocial: 'instagram.com/theroom.com' })).toBe('@theroom.com');
    expect(venueHandle({ venueSocial: 'www.instagram.com/thecellarroom' })).toBe('@thecellarroom');
  });

  it('leaves a performer’s dotted handle read as a handle, as it always was', () => {
    expect(toHandle('mona.com')).toBe('@mona.com');
  });
});

describe('a venue Instagram that is saved but cannot be read', () => {
  it.each([
    'Instagram: @theroom', '@the room', '@theroom, @other', 'https://www.instagram.com/p/Cabc/', 'https://facebook.com/theroom',
  ])('reports %s as unread, and tags nothing', (typed) => {
    const post = buildSocialPost(show({ venueSocial: typed }));
    expect(post.unreadVenueSocial).toBe(typed);
    expect(post.untaggedVenue).toBe('The Cellar');
    expect(post.tags).toEqual([]);
  });

  it('is reported with no venue named too, and trimmed', () => {
    expect(unreadVenueSocial({ venueSocial: '  @the room ' })).toBe('@the room');
    const post = buildSocialPost(show({ venueName: '', venueSocial: '@the room' }));
    expect(post.unreadVenueSocial).toBe('@the room');
    expect(post.untaggedVenue).toBeNull();
  });

  it('has nothing to report when it reads, or when nothing is saved', () => {
    expect(buildSocialPost(show({ venueSocial: '@thecellarroom' })).unreadVenueSocial).toBeNull();
    expect(buildSocialPost(show()).unreadVenueSocial).toBeNull();
    expect(unreadVenueSocial({ venueSocial: '   ' })).toBeNull();
  });
});

describe('a venue tagged inside its own name, as it was before the field', () => {
  it('is not called untagged, and its handle is in the tags, first', () => {
    const post = buildSocialPost(show({
      venueName: 'The Room @theroom', host: 'Jo Park', hostSocial: '@jopark',
      performers: [{ id: 'p1', name: 'Renata Cruz', socialMedia: '@renatadoesbits' }],
    }));
    expect(post.text.split('\n')[2]).toBe('The Room @theroom, 14 Wharf St');
    expect(post.untaggedVenue).toBeNull();
    expect(post.tags).toEqual(['@theroom', '@jopark', '@renatadoesbits']);
  });

  it('reads the handle out of brackets and before a full stop', () => {
    expect(postTags(show({ venueName: 'The Room (@the.room).' }))).toEqual(['@the.room']);
  });

  it('is not given the same handle twice once the field has it too', () => {
    const post = buildSocialPost(show({ venueName: 'The Room @theroom', venueSocial: '@TheRoom' }));
    expect(post.text.split('\n')[2]).toBe('The Room @theroom, 14 Wharf St');
    expect(post.tags).toEqual(['@TheRoom']);
    // A different one in the field is added beside the name, and both are tagged.
    const both = buildSocialPost(show({ venueName: 'The Room @theroom', venueSocial: '@roomevents' }));
    expect(both.text.split('\n')[2]).toBe('The Room @theroom @roomevents, 14 Wharf St');
    expect(both.tags).toEqual(['@roomevents', '@theroom']);
  });

  it('does not take an email address in the name for a handle', () => {
    const emailed = show({ venueName: 'The Room, ask info@theroom.example' });
    expect(postTags(emailed)).toEqual([]);
    expect(untaggedVenue(emailed)).toBe('The Room, ask info@theroom.example');
  });
});
