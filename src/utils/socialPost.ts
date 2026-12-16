/**
 * Turning a booked show into a post you can paste.
 *
 * Announcing a night means retyping what the app already knows — the date, the
 * room, the bill — and then hunting every performer's handle so nobody is left
 * untagged. Both halves are already in the show record, so the caption is built
 * from the booking itself and cannot drift out of date the way a hand-written
 * post does. Anyone with no handle saved is named rather than silently dropped,
 * because a missing tag is only noticed by the person who was missed. The room
 * is tagged the same way, and a venue with no handle is said to be untagged.
 * The venue's tag is the one the post cannot go without: the post screen will
 * not copy a caption until it has one.
 *
 * Surprise guests are the one deliberate exception: a post is the most public
 * thing the app writes, and naming or tagging them in it is the spoiler the
 * flag exists to prevent. They are left out of the caption, the tags and the
 * untagged list, and reported separately so the producer can see why.
 *
 * A surprise guest who is also a host is kept just as quiet: "Hosted by" them
 * is the same spoiler one line up. They are left off the host line and the
 * tags, are not chased for a handle, and are listed once with everyone else
 * the post left off. A second host who is nobody's surprise is still named.
 */

import type { Artist, Performer, Show } from '../types';
import { formatShowTime, parseShowDate } from './showDate';
import { hostHandle, joinHosts, showHosts } from './showHosts';
import { toHandle } from './social';
import { billedPerformers, surpriseGuests, surpriseHostTest } from './surpriseGuests';

// Where every caller already imports it from.
export { toHandle };

/** Anyone who appears on the bill and can be tagged. */
type Billed = Pick<Performer, 'id' | 'name' | 'socialMedia'>;

export interface SocialPost {
  /** The whole caption, ready for the clipboard. */
  text: string;
  /** Just the handles, for pasting into a first comment. */
  tags: string[];
  /** People on the bill with no handle saved. */
  untagged: string[];
  /**
   * The venue's name when the show names one and has no handle for it, so the
   * post screen can say the room is not tagged. Null when it is tagged, and
   * when no venue is named. Apart from `untagged`, which is a list of people.
   */
  untaggedVenue: string | null;
  /**
   * What is saved as the venue's Instagram when it cannot be read as a handle
   * or a profile link, so the post screen can say that and not "none saved".
   * Null when it reads, and when nothing is saved.
   */
  unreadVenueSocial: string | null;
  /** Surprise guests, left out of all of the above on purpose. */
  withheld: string[];
  /**
   * Whether the post tags the venue: by its Instagram, or by a handle typed
   * into its name. A post has to, so the post screen holds the copy buttons
   * until it does, whether or not a venue is named.
   */
  venueTagged: boolean;
}

/** A host as the post names them: who, and the handle to tag them by. */
interface PostedHost {
  name: string;
  handle: string | null;
}

/**
 * Who is hosting, with the handle each is tagged by.
 *
 * The Host fields win, and each host's own handle with them: picked from the
 * Rolodex or typed beside the name. A host with none saved still gets the
 * handle they carry on the bill, when they are performing too. With nobody in
 * the Host fields, whoever is marked hosting on the older hosts list.
 *
 * Never a host who is also a surprise guest: matched to the guest by the
 * Rolodex entry both were picked from, or by name.
 */
function postedHosts(show: Show): PostedHost[] {
  const billed = billedFrom(show);
  const onBill = (name: string) =>
    toHandle(billed.find((p) => p.name.trim().toLowerCase() === name.toLowerCase())?.socialMedia);
  const secret = surpriseHostTest(show);
  const named = showHosts(show);
  if (named.length > 0) {
    return named
      .filter((host) => !secret(host))
      .map((host) => ({ name: host.name, handle: hostHandle(host) ?? onBill(host.name) }));
  }
  return (show.hosts ?? [])
    .filter((h) => h.isHosting && h.name.trim() && !secret(h))
    .map((h) => ({ name: h.name.trim(), handle: onBill(h.name.trim()) }));
}

/** The hosts the post keeps quiet, as the Host fields have them. */
function hiddenHosts(show: Show): { name: string; comicId?: string }[] {
  const secret = surpriseHostTest(show);
  const named: { name: string; comicId?: string }[] = showHosts(show);
  const hosting = named.length > 0
    ? named
    : (show.hosts ?? []).filter((h) => h.isHosting && h.name.trim()).map((h) => ({ name: h.name.trim() }));
  return hosting.filter((host) => secret(host));
}

/**
 * How a web address ends. Only the endings a room's own site is likely to
 * have: the list decides whether "theroom.com" is a website or a handle with
 * a dot in it, and a wrong guess either way is said on the screen.
 */
const WEB_ENDINGS = new Set([
  'com', 'net', 'org', 'co', 'io', 'info', 'biz', 'us', 'uk', 'ca', 'au', 'nyc', 'bar', 'club', 'live', 'events', 'tickets',
]);

/**
 * A website typed where the Instagram goes: "theroom.com", "www.theroom.com".
 *
 * A performer's field is nearly always a handle, so there a dotted word is
 * read as one. A venue is the one place a website gets pasted, and tagging
 * "@theroom.com" tags nobody. Starting it with @ says it is a handle.
 */
function isWebsite(text: string): boolean {
  if (text.startsWith('@') || /[\s/]/.test(text)) return false;
  if (/^www\./i.test(text)) return true;
  const ending = /\.([a-z]+)$/i.exec(text)?.[1].toLowerCase();
  return ending !== undefined && WEB_ENDINGS.has(ending);
}

/** The venue's handle, read the way a performer's is. Null when there is none to tag. */
export function venueHandle(show: Pick<Show, 'venueSocial'>): string | null {
  const typed = show.venueSocial?.trim();
  if (!typed || isWebsite(typed)) return null;
  return toHandle(typed);
}

/**
 * What is saved as the venue's Instagram when it cannot be read as a handle
 * or a profile link: a link to one post, a website, two handles. Null when it
 * reads, and when nothing is saved. The screens that take it say so, so the
 * producer is not told to add one they have already typed.
 */
export function unreadVenueSocial(show: Pick<Show, 'venueSocial'>): string | null {
  const typed = show.venueSocial?.trim();
  return typed && !venueHandle(show) ? typed : null;
}

/** What the screens say under the field when it cannot be read. */
export const VENUE_SOCIAL_UNREAD =
  "This doesn't read as a handle or a profile link, so the venue won't be tagged in Post copy. A handle starts with @.";

/**
 * Handles typed into the venue's name itself, "The Room @theroom": how a room
 * was tagged before it had a field of its own. Not an email address.
 */
function handlesInVenueName(show: Pick<Show, 'venueName'>): string[] {
  return [...(show.venueName ?? '').matchAll(/(?:^|[^\w.@])(@[\w.]*\w)/g)].map((match) => match[1]);
}

/** Every handle the venue is tagged by: its own first, then any in its name. */
function venueTags(show: Show): string[] {
  const own = venueHandle(show);
  return [...(own ? [own] : []), ...handlesInVenueName(show)];
}

/**
 * "The Room @theroom", the name alone, or the handle alone when no venue is
 * named. A name that already carries the handle is not given it twice.
 */
function venueWithHandle(show: Show): string {
  const handle = venueHandle(show);
  const inName = handlesInVenueName(show).some((typed) => typed.toLowerCase() === handle?.toLowerCase());
  return [show.venueName?.trim(), inName ? null : handle].filter(Boolean).join(' ');
}

/**
 * The venue named on a show that has no handle to tag it by. Null otherwise,
 * and when the handle is in the name, where the caption already tags it.
 */
export function untaggedVenue(show: Show): string | null {
  const name = show.venueName?.trim();
  return name && venueTags(show).length === 0 ? name : null;
}

/** Names as the file matches them everywhere: trimmed, and whatever the case or the spacing. */
const nameKey = (name: string) => name.trim().toLowerCase().replace(/\s+/g, ' ');

/**
 * Who the post leaves off as a surprise, each said once: a guest booked as
 * both a performer and an artist, or who is also the host, is one person.
 * A host kept quiet whose booking carries another name, or none, is said by
 * the name in the Host field, so no host goes missing without a reason.
 */
function withheldNames(show: Show): string[] {
  const guests = surpriseGuests([...show.performers, ...(show.artists ?? [])]).filter((guest) => guest.name.trim());
  const said = new Set(guests.map((guest) => guest.comicId).filter(Boolean));
  const hosts = hiddenHosts(show).filter((host) => !(host.comicId && said.has(host.comicId)));
  const seen = new Set<string>();
  return [...guests, ...hosts]
    .map((person) => person.name.trim())
    .filter((name) => {
      if (seen.has(nameKey(name))) return false;
      seen.add(nameKey(name));
      return true;
    });
}

/** "Hosted by …", one host or two, each with their handle when there is one to tag. */
export function hostLine(show: Show): string | null {
  const hosts = postedHosts(show);
  if (hosts.length === 0) return null;
  return `Hosted by ${joinHosts(hosts.map((host) => (host.handle ? `${host.name} ${host.handle}` : host.name)))}`;
}

/** Everyone the post may name: the bill without its surprise guests. */
function billedFrom(show: Show): Billed[] {
  const performers: Billed[] = billedPerformers(show.performers).map((person) => ({
    id: person.id,
    name: person.name,
    socialMedia: person.socialMedia,
  }));
  const artists: Billed[] = billedPerformers(show.artists ?? []).map((artist: Artist) => ({
    id: artist.id,
    name: artist.name,
    socialMedia: artist.socialMedia,
  }));
  return [...performers, ...artists];
}

/**
 * Every handle in the post, in the order the caption gives them: the venue's,
 * the hosts' and then the bill's in billing order, without repeats.
 */
export function postTags(show: Show): string[] {
  const seen = new Set<string>();
  const tags: string[] = [];
  const handles = [
    ...venueTags(show),
    ...postedHosts(show).map((host) => host.handle),
    ...billedFrom(show).map((person) => toHandle(person.socialMedia)),
  ];
  handles.forEach((handle) => {
    if (handle && !seen.has(handle.toLowerCase())) {
      seen.add(handle.toLowerCase());
      tags.push(handle);
    }
  });
  return tags;
}

/**
 * Who in the post has no handle saved, so you know who to chase: a host
 * first, then the bill. A host who is also performing is on the bill, and
 * is listed there. A host who is also a surprise guest is not a host the
 * post names, so is not listed at all.
 */
export function untaggedNames(show: Show): string[] {
  const billed = billedFrom(show);
  const billedNames = new Set(billed.map((person) => nameKey(person.name)));
  return [
    ...postedHosts(show)
      .filter((host) => !host.handle && !billedNames.has(nameKey(host.name)))
      .map((host) => host.name),
    ...billed.filter((person) => !toHandle(person.socialMedia)).map((person) => person.name),
  ];
}

/**
 * The caption: what the night is, who is on it, where to get in.
 *
 * Kept plain-text and unstyled — every platform mangles formatting differently,
 * and this is going into a box the producer can still edit before posting.
 */
export function buildSocialPost(show: Show): SocialPost {
  const lines: string[] = [];

  lines.push(show.name.toUpperCase());

  // The venue's handle sits beside its name, the way a performer's does, so
  // the room is tagged where it is named and not only in the line of tags.
  const where = [venueWithHandle(show), show.location].filter(Boolean).join(', ');
  // In words, the way every other screen prints them: the date input stores
  // "2026-09-24", and that is not a line anyone pastes under a flyer.
  const day = parseShowDate(show.date);
  const dateText = day ? day.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }) : show.date;
  const when = [dateText, formatShowTime(show.time)].filter(Boolean).join(' · ');
  if (when) lines.push(when);
  if (where) lines.push(where);

  // The host is on the bill too, and was the one name the post kept leaving
  // out: they are not in the performer list, and the caption was built from
  // that alone. Two hosts share the line, each with their own handle.
  const host = hostLine(show);
  if (host) lines.push(host);

  const billed = billedFrom(show);
  if (billed.length > 0) {
    lines.push('');
    billed.forEach((person) => {
      const handle = toHandle(person.socialMedia);
      lines.push(handle ? `${person.name} ${handle}` : person.name);
    });
  }

  if (show.ticketLink) {
    lines.push('');
    lines.push(`Tickets: ${show.ticketLink}`);
  }

  const tags = postTags(show);
  if (tags.length > 0) {
    lines.push('');
    lines.push(tags.join(' '));
  }

  return {
    text: lines.join('\n'),
    tags,
    untagged: untaggedNames(show),
    untaggedVenue: untaggedVenue(show),
    unreadVenueSocial: unreadVenueSocial(show),
    withheld: withheldNames(show),
    venueTagged: venueTags(show).length > 0,
  };
}
