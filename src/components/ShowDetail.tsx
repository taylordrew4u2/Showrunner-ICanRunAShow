import { useEffect, useMemo, useRef, useState } from 'react';
import type { Show, ShowStatus, Scene, AppSettings, SectionKey, TodoItem, Performer, PotentialComic } from '../types';
import { generateId } from '../utils/id';
import { claimHostEntry, comicToPerformer } from '../utils/rolodex';
import { SceneList } from './SceneList';
import { Icon, type IconName } from './Icon';
import { MoreMenu, type MoreMenuItem } from './MoreMenu';
import { ShowFlyer } from './ShowFlyer';
import { BasicInfoSection } from './sections/BasicInfoSection';
import { PerformersSection } from './sections/PerformersSection';
import { PerformerContracts } from './sections/PerformerContracts';
import { AnnouncePost } from './AnnouncePost';
import { LineupActions } from './LineupActions';
import { hostHeadshots } from '../utils/headshotExport';
import { ArtistsSection } from './sections/ArtistsSection';
import { ScheduleSection } from './sections/ScheduleSection';
import { ShowTimeline } from './ShowTimeline';
import { DJMusicSection } from './sections/DJMusicSection';
import { StaffSection } from './sections/StaffSection';
import { VendorsSection } from './sections/VendorsSection';
import { ShowRecapSection } from './sections/ShowRecapSection';
import { RunShow } from './RunShow';
import { Modal } from './Modal';
import { exportShowToPDF } from '../utils/pdfExport';
import { parseShowDate, formatShowTime } from '../utils/showDate';
import { daysUntil } from '../utils/showsOverview';
import { joinNames, performersSummary, scheduleSummary, staffSummary, vendorsSummary } from '../utils/sectionSummary';
import { boardHoldsRoom, fetchLiveView, livePublisher, publishLiveView } from '../utils/liveView';
import { scheduledViewerPayload } from '../utils/viewerPayload';
import { isLinkStorageFull, LINK_STORAGE_FULL_MESSAGE } from '../utils/linkStorage';
import { isSurpriseGuest, SURPRISE_GUEST_LABEL } from '../utils/surpriseGuests';
import { useMediaUrl } from '../utils/useMediaUrl';
import { BrandMark } from './BrandMark';
import { showDJSongs } from '../utils/musicLibrary';
import { withWalkOnSongs, withoutRemovedWalkOns } from '../utils/walkOnSongs';
import { getRolodexTerm } from '../utils/terminology';
import { hostChoices, hostPick } from '../utils/hostChoices';
import { HOST_SLOTS, HOST_SOCIAL_FIELD, hostSlot, pickHost, hostCueNames, removeHost, retypeHost, retypeHostSocial, type HostSlot } from '../utils/showHosts';
import { refreshSignatures, signerStatus } from '../utils/contracts';
import { fileSignedHeadshots } from '../utils/signedHeadshots';
import { uploadMedia } from '../utils/mediaStore';
import {
  describeRecurrence,
  MAX_OCCURRENCES,
  RECURRENCE_LABELS,
  recurringDates,
  type RecurrencePattern,
} from '../utils/recurrence';
import type { SessionCredentials } from '../utils/session-vault';
import { ensureViewerKey, loadViewerKey, viewerUrl as buildViewerUrl } from '../utils/viewerAudio';
import './ShowDetail.css';
import { useConfirm } from './useConfirm';
import { ProducerLock } from './ProducerLock';
import { useProducerAccess } from '../utils/producerAccess';
import { avatarTint } from '../utils/avatarTint';
import { copyText } from '../coproducer/gates';
import { useReview } from '../coproducer/ReviewContext';
import { AskButton } from './coproducer/AskButton';
import { PendingChip, PendingInline } from './coproducer/PendingMarks';

// Each section card wears the icon for what it holds, so the grid is scannable
// by shape once you know the page — a wall of same-looking cards is the failure
// mode of a bento layout.
const SECTION_ICONS: Record<string, IconName> = {
  basic: 'file',
  performers: 'users',
  artists: 'sparkle',
  schedule: 'schedule',
  dj: 'music',
  staff: 'wrench',
  vendors: 'bolt',
  scenes: 'tv',
  recap: 'check',
};

/** Where each section's changes live in a show (coproducer/paths), for its pending marks. */
const SECTION_PATHS: Record<string, string> = {
  performers: 'performers',
  artists: 'artists',
  schedule: 'schedule',
  dj: 'djSongs',
  staff: 'staff',
  vendors: 'vendors',
  scenes: 'scenes',
  recap: 'recap',
  basic: 'basic',
};

/** Basic Info's fields, each with its own pending marks under the section. */
const BASIC_FIELDS = [
  'date', 'time', 'venueName', 'venueSocial', 'location', 'status', 'ticketLink', 'performerTarget', 'hiddenSections', 'completions',
  'djHiddenLibraryIds', 'expenses', 'todos',
];

interface ShowDetailProps {
  show: Show;
  settings: AppSettings;
  /**
   * Open straight into live mode, for the dashboard's Run Show button. The
   * page still mounts underneath, so closing live mode lands on the show
   * rather than back where you came from.
   */
  startInRunShow?: boolean;
  /**
   * A section the guided tour, or a setup wizard, asks this page to open.
   * `seq` goes up with every ask, so asking for the same section twice opens
   * it twice.
   */
  openSection?: { key: SectionKey; seq: number };
  onBack: () => void;
  onUpdate: (show: Show) => void;
  onSaveToRolodex?: (comic: import('../types').PotentialComic) => void;
  /**
   * Sending contracts from inside the show. Both are needed together — the
   * session to upload the document, the callback to file the request — so the
   * performer's contracts only appear when the app can actually send one.
   */
  session?: SessionCredentials;
  /** Told when Run Show opens and closes: co-producer view holds its review while it is open. */
  onRunShowChange?: (open: boolean) => void;
  onUpdateSettings?: (settings: AppSettings) => void;
  onSaveScheduleTemplate?: (name: string, items: import('../types').ScheduleTemplateItem[]) => void;
  onDeleteScheduleTemplate?: (id: string) => void;
  /**
   * Duplicating and deleting the show. These were only ever on the show card,
   * as two small buttons on every row — which on a phone put a delete control
   * inside a list you scroll with your thumb. The card hides them at phone
   * width now, so they have to be reachable from the show itself.
   */
  onDuplicate?: (id: string) => void;
  /** Book this show again on the given dates — a weekly room, a monthly. */
  onRepeat?: (id: string, dates: string[]) => void;
  onDelete?: (id: string) => void;
}

/** A date on the repeat list: the weekday leads, since that is what is checked. */
function formatRepeatDate(iso: string): string {
  const date = parseShowDate(iso);
  if (!date) return iso;
  return date.toLocaleDateString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

const STATUS_LABELS: Record<ShowStatus, string> = {
  upcoming: 'Upcoming',
  'in-progress': 'In progress',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

function LineupPreview({ performer, onOpen }: { performer: Performer; onOpen: () => void }) {
  const photo = useMediaUrl(performer.photo);
  return <button className="show-workspace__person" onClick={onOpen} aria-label={`Open ${performer.name}'s profile`}>
    {photo ? <img src={photo} alt="" /> : <span className="show-workspace__initial avatar-tint" style={avatarTint(performer.name)}>{performer.name.charAt(0).toUpperCase()}</span>}
    <span><strong>{performer.name}</strong>{isSurpriseGuest(performer) && <small className="surprise-mark">{SURPRISE_GUEST_LABEL}</small>}{performer.socialMedia && <small>{performer.socialMedia}</small>}{performer.walkOnMusicName && <small>{performer.walkOnMusicName}</small>}{!performer.socialMedia && !performer.walkOnMusicName && <small>Edit profile & headshot</small>}</span>
    <Icon name="edit" size={15} />
  </button>;
}

export function ShowDetail({
  show,
  settings,
  startInRunShow = false,
  openSection,
  onBack,
  onUpdate,
  onSaveToRolodex,
  session,
  onUpdateSettings,
  onSaveScheduleTemplate,
  onDeleteScheduleTemplate,
  onDuplicate,
  onRepeat,
  onDelete,
  onRunShowChange,
}: ShowDetailProps) {
  const { confirm, confirmDialog } = useConfirm();
  // Co-producer view: this page edits the working copy as usual, and nothing
  // on it reaches the server, the room or the clipboard without the owner.
  const review = useReview();
  // Everyone this producer has on file. The show's own bill comes first so a
  // name spelled slightly differently in the Rolodex doesn't win over the
  // spelling actually used on this lineup.
  // The host comes first for the same reason they lead the attach picker: a run
  // sheet says "Host intro — Jo Park" more often than it names anyone else, and
  // that line should fill in who's on stage without being typed twice.
  const knownNames = useMemo(
    () => [
      ...(show.host ? [show.host] : []),
      ...(show.coHost ? [show.coHost] : []),
      ...show.performers.map((p) => p.name),
      ...(show.artists ?? []).map((a) => a.name),
      ...settings.potentialComics.map((c) => c.name),
    ].filter((n) => n?.trim()),
    [show.host, show.coHost, show.performers, show.artists, settings.potentialComics],
  );
  /**
   * The show as it is *now*, for anything that resolves after an await.
   *
   * Every section funnels its edits through handleUpdate, which merges them
   * into the show. Merging into the render-time prop meant an operation that
   * started before an edit and finished after it — a photo or an audio upload,
   * a confirmation still waiting to be answered — wrote back a copy of the show
   * from before that edit, and the edit was gone. The longer the upload, the
   * more work it took with it.
   */
  const showRef = useRef(show);
  /**
   * Catch up on signatures before the bill claims nobody is booked.
   *
   * Nothing tells the app when a link is signed — the signer's browser writes
   * a row and walks off — and the lineup now says "Not booked" against anyone
   * without one. Left unchecked that reads as a lie the moment somebody signs:
   * the producer opens the show, sees five people not booked, and has no idea
   * the app simply has not looked. So it looks, here, when they open the show.
   *
   * Only when something is actually outstanding: an account whose contracts
   * are all signed has nothing to ask the server about.
   */
  useEffect(() => {
    const requests = settings.signatureRequests ?? [];
    // The owner's app files signatures; a co-producer only sees them filed.
    if (review.active || !onUpdateSettings || !requests.some((r) => !r.signed)) return;
    let cancelled = false;
    (async () => {
      const updated = await refreshSignatures(requests);
      if (cancelled) return;
      // The headshot on a signed contract is filed here as well, not only on
      // the Contracts page — this is where the producer most often finds out
      // someone has signed, and the face has to arrive with the signature.
      const filed = await fileSignedHeadshots(updated ?? requests, settings.potentialComics, uploadMedia);
      if (cancelled) return;
      if (filed) onUpdateSettings({ ...settings, ...filed });
      else if (updated) onUpdateSettings({ ...settings, signatureRequests: updated });
    })();
    return () => { cancelled = true; };
    // On open, not on every settings write: finding a signature writes settings.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [show.id]);

  useEffect(() => {
    showRef.current = show;
  }, [show]);

  const [expandedSections, setExpandedSections] = useState<Set<string>>(() => new Set());
  // A tap on a face in the lineup preview, as a request to the Performers
  // section to open that profile. Counted rather than remembered: the section
  // used to be keyed on the id, which remounted it — and dropped an open
  // profile's unsaved edits — every time any other section was toggled.
  //
  // Withdrawn whenever the section closes. Its content unmounts while it is
  // shut and mounts again on whatever request is still standing, so a face
  // tapped long ago opened that profile again on every later visit, over the
  // add form the producer had come for.
  const [openProfile, setOpenProfile] = useState<{ id: string; seq: number } | undefined>();
  const [editingShowName, setEditingShowName] = useState(false);
  const [runShowOpen, setRunShowOpen] = useState(startInRunShow);
  useEffect(() => {
    onRunShowChange?.(runShowOpen);
  }, [runShowOpen, onRunShowChange]);
  useEffect(() => () => onRunShowChange?.(false), [onRunShowChange]);
  const [viewerOpen, setViewerOpen] = useState(false);
  const { locked: producerLocked } = useProducerAccess();
  const [viewerNoteDraft, setViewerNoteDraft] = useState('');
  const [viewerCopied, setViewerCopied] = useState(false);
  const [viewerCopyFailed, setViewerCopyFailed] = useState(false);
  // The server refused the link because the account's links are full, so the
  // room's page has nothing on it however often this saves.
  const [viewerFull, setViewerFull] = useState(false);
  // A new link is being made, or could not be; see makeViewerLink.
  const [viewerMaking, setViewerMaking] = useState(false);
  const [viewerMakeError, setViewerMakeError] = useState<string | null>(null);
  // The link being made, by show, kept until it lands. A publish that timed
  // out may have landed all the same, and a fresh token on the next try would
  // leave that one holding a place among the account's links, named nowhere.
  const pendingViewerToken = useRef<{ showId: string; token: string } | null>(null);
  const viewerUrlRef = useRef<HTMLInputElement>(null);
  const [tempShowName, setTempShowName] = useState(show.name);
  // Adding and removing sections happens in one deliberate place, so a stray tap
  // next to the expand chevron can't wipe a section off the show.
  const [manageSectionsOpen, setManageSectionsOpen] = useState(false);
  /** The repeat sheet, and what it is currently offering to book. */
  const [repeatOpen, setRepeatOpen] = useState(false);
  const [announceOpen, setAnnounceOpen] = useState(false);
  const [repeatPattern, setRepeatPattern] = useState<RecurrencePattern>('weekly');
  const [repeatCount, setRepeatCount] = useState(4);

  /**
   * Whether the navigation bar is showing the show's name.
   *
   * It swaps in once the page's own big title has passed underneath the bar,
   * so a bar stuck to the top of a long show page still says where you are.
   *
   * Measured against the two elements rather than a scroll threshold: the
   * header's height depends on how long the name is and whether there's a
   * venue, and the bar's offset depends on the safe-area inset. Comparing the
   * rectangles is exact on every phone; a magic number is right on one.
   */
  const topbarRef = useRef<HTMLDivElement>(null);
  const heroRef = useRef<HTMLDivElement>(null);
  const [titleInBar, setTitleInBar] = useState(false);

  useEffect(() => {
    let frame = 0;
    function check() {
      frame = 0;
      const hero = heroRef.current;
      const bar = topbarRef.current;
      if (!hero || !bar) return;
      setTitleInBar(hero.getBoundingClientRect().bottom < bar.getBoundingClientRect().bottom);
    }
    // Coalesced to one read per frame: scroll fires far faster than paint, and
    // this measures layout, which is the expensive kind of read to repeat.
    function onScroll() {
      if (!frame) frame = requestAnimationFrame(check);
    }
    check();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, []);

  // Lets the overview tiles act as a table of contents: tap "12 Performers"
  // and land inside the Performers section instead of scrolling to find it.
  const sectionRefs = useRef<Record<string, HTMLElement | null>>({});
  function jumpToSection(sectionKey: string, performerId?: string) {
    if (performerId) setOpenProfile((prev) => ({ id: performerId, seq: (prev?.seq ?? 0) + 1 }));
    setExpandedSections((prev) => (prev.has(sectionKey) ? prev : new Set(prev).add(sectionKey)));
    // Two frames: one for React to commit the newly-expanded section, one for
    // the browser to lay it out, so the scroll targets the section's real
    // height instead of the collapsed one it had before this click.
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        sectionRefs.current[sectionKey]?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    });
  }

  // The guide asking for a section: the same jump the overview tiles make.
  const openedSectionSeq = useRef<number | null>(null);
  useEffect(() => {
    if (!openSection || openedSectionSeq.current === openSection.seq) return;
    openedSectionSeq.current = openSection.seq;
    jumpToSection(openSection.key);
  });

  // Keep the public viewer's pre-show lineup current: whenever an upcoming show's
  // lineup or details change, re-publish the scheduled payload (debounced). Skipped
  // while running so it never clobbers the live on-stage state RunShow publishes —
  // and that includes a board on another device, which "upcoming" and this
  // device's Run Show being closed say nothing about. See boardHoldsRoom.
  useEffect(() => {
    // Only the owner's devices publish to the room.
    if (review.active || !show.viewToken || show.status !== 'upcoming' || runShowOpen) return;
    const token = show.viewToken;
    let cancelled = false;
    const timeout = setTimeout(async () => {
      if (!session) return;
      const publisher = livePublisher(token);
      // Unreachable means unknown, and the pre-show screen can wait for the
      // next edit; a board on stage that it covered could not.
      const current = await fetchLiveView(token).catch(() => undefined);
      if (cancelled || current === undefined || boardHoldsRoom(current, Date.now(), publisher.last())) return;
      publisher.publish(scheduledViewerPayload(show, show.viewNote), session);
    }, 1000);
    return () => {
      cancelled = true;
      clearTimeout(timeout);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [review.active, show.viewToken, show.status, runShowOpen, show.name, show.date, show.time, show.viewNote, show.performers, show.host, show.hostSocial, show.coHost, show.coHostSocial, session]);

  useEffect(() => {
    if (!show.viewToken) return;
    return livePublisher(show.viewToken).subscribe((refusal) => setViewerFull(isLinkStorageFull(refusal)));
  }, [show.viewToken]);

  // A key this device made before keys travelled with the show goes onto the
  // show as soon as the show is opened here — not only once the viewer link
  // panel is. Until it does, a device that never had it makes a key of its own
  // the first time it needs one, every device then uses that, and every link
  // this device already handed out stops decoding. See ensureViewerKey.
  useEffect(() => {
    // A co-producer's view has a stand-in for the token, and no key to adopt.
    if (review.active || !show.viewToken || show.viewerKey) return;
    const own = loadViewerKey(show.viewToken);
    if (own) onUpdate({ ...show, viewerKey: own });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [show.viewToken, show.viewerKey]);

  // Show the recap once the show is done — either explicitly marked completed
  // or its date has passed. By local day: `new Date('YYYY-MM-DD')` is UTC
  // midnight, which put the recap on the page all show day west of Greenwich.
  const showDay = parseShowDate(show.date);
  const datePassed = !!showDay && daysUntil(showDay, new Date()) < 0;
  const isPastShow = datePassed || show.status === 'completed';

  /**
   * DJ songs that will have a button on the night.
   *
   * Hiding the DJ section used to drop the whole list on the way into Run Show,
   * on the reasoning that a show without a DJ section has no DJ part to run.
   * But hiding a section is about clutter while you're planning, and the songs
   * don't go anywhere — so a producer who tidied the page away found their
   * uploaded tracks had no buttons on the night, with nothing on screen saying
   * why. Only a song someone deliberately uploaded a file for gets a pad
   * (buildSoundboard drops the rest), so surfacing them can't conjure a bank
   * out of a section nobody filled in.
   */
  /**
   * The DJ list this show actually runs on: its own songs plus the whole music
   * library. Everything that reads the list — the section, the readiness
   * count, Run Show's soundboard, the exports — reads this one, so a library
   * track is present in all of them or none.
   */
  const djSongs = useMemo(
    () => showDJSongs(show, settings.musicLibrary ?? []),
    [show, settings.musicLibrary],
  );
  const runnableDJSongs = djSongs;

  function openViewer() {
    // A link made before the audio key travelled with the show gets one now —
    // this device's own if it has one, so the links it already gave out keep
    // working — before anybody copies it.
    if (!review.active && show.viewToken && !show.viewerKey) {
      onUpdate({ ...show, viewerKey: ensureViewerKey(show.viewToken) });
    }
    setViewerNoteDraft(show.viewNote ?? '');
    setViewerCopied(false);
    setViewerCopyFailed(false);
    setViewerMakeError(null);
    setViewerOpen(true);
  }

  /**
   * Book someone off the Rolodex onto this show, and hand their new record
   * back so a cue can link to it.
   *
   * Everything the Rolodex holds comes with them — most importantly the
   * walk-on, which is the whole reason a cue links to a performer rather than
   * just naming one in text.
   */
  function bookFromRolodex(comic: PotentialComic): Performer {
    const performer = comicToPerformer(comic);
    handleUpdate({ performers: [...show.performers, performer] });
    return performer;
  }

  // Everyone on file who isn't already on this bill — matched on name, since a
  // performer booked from the Rolodex is a copy rather than a reference.
  const unbookedComics = useMemo(() => {
    const onBill = new Set(show.performers.map((p) => p.name.trim().toLowerCase()));
    return settings.potentialComics.filter((c) => !onBill.has(c.name.trim().toLowerCase()));
  }, [settings.potentialComics, show.performers]);

  const rolodexTerm = getRolodexTerm(settings);
  // The hosts' photos live on their Rolodex entries; the headshot download takes them from there.
  const hostFaces = useMemo(() => hostHeadshots(show, settings.potentialComics), [show, settings.potentialComics]);
  /**
   * Names to suggest under the Host field, each carrying where it came from.
   *
   * A datalist can't group its options the way the old select's optgroups did,
   * but an option's `label` renders beside its value — so "on this show" or
   * the Rolodex's own term travels with each name instead of being a heading
   * above a block of them. The bill still comes first, and wins on a duplicate:
   * a name on both lists is someone already booked.
   */
  const hostSuggestions = useMemo(() => {
    const picks = hostChoices(show.performers, show.artists, settings.potentialComics);
    const seen = new Set<string>();
    const out: { name: string; from: string }[] = [];
    for (const [names, from] of [
      [picks.onBill, 'on this show'],
      [picks.rolodex, rolodexTerm.singular.toLowerCase()],
    ] as const) {
      for (const name of names) {
        const key = name.trim().toLowerCase();
        if (key && !seen.has(key)) {
          seen.add(key);
          out.push({ name, from });
        }
      }
    }
    return out;
  }, [show.performers, show.artists, settings.potentialComics, rolodexTerm]);
  const hostListId = `show-host-options-${show.id}`;
  // Leaving a host's field is the producer done typing it: only then is a
  // handle beside the name of someone on file theirs to keep.
  const claimHost = (slot: HostSlot) => {
    const claimed = claimHostEntry(show, slot, settings.potentialComics);
    if (claimed !== show) onUpdate(claimed);
  };
  const repeatDates = useMemo(
    () => (repeatOpen && show.date ? recurringDates(show.date, repeatPattern, repeatCount) : []),
    [repeatOpen, show.date, repeatPattern, repeatCount],
  );
  /**
   * The picker under a Host field, and which host it is open for.
   *
   * A datalist is invisible on most phones — it only appears once you have
   * typed enough of a name to match, which is no use when the whole point is
   * not remembering how the name is spelled. So the same names are also a
   * list you can open and tap.
   */
  const [hostPicking, setHostPicking] = useState<HostSlot | null>(null);
  // Most nights have one host, so the second field waits to be asked for.
  const [secondHostOpen, setSecondHostOpen] = useState(false);

  function handleScenesChange(scenes: Scene[]) {
    onUpdate({ ...show, scenes });
  }

  function handleUpdate(updates: Partial<Show>) {
    const base = showRef.current;
    const merged = { ...base, ...updates };

    // Keep each performer's and artist's walk-on on the DJ list, in step with
    // their song and their name, and off it once they are off the show.
    if (updates.performers || updates.artists) {
      merged.djSongs = withoutRemovedWalkOns(
        withWalkOnSongs(
          withWalkOnSongs(merged.djSongs, base.performers, merged.performers),
          base.artists,
          merged.artists,
        ),
        [...base.performers, ...base.artists],
        [...merged.performers, ...merged.artists],
      );
    }

    // Two edits in the same tick — the generator writing a running order and
    // the start time it was timed from — both read this ref before React has
    // re-rendered, so without this the second silently threw the first away.
    // The show as we last knew it is the one we are about to send.
    showRef.current = merged;
    onUpdate(merged);
  }

  function handleHideSection(sectionKey: SectionKey) {
    const hidden = show.hiddenSections || [];
    if (sectionKey === 'performers') setOpenProfile(undefined);
    if (!hidden.includes(sectionKey)) {
      onUpdate({ ...show, hiddenSections: [...hidden, sectionKey] });
    }
  }

  function handleRestoreSection(sectionKey: SectionKey) {
    const hidden = (show.hiddenSections || []).filter(k => k !== sectionKey);
    const updates: Partial<Show> = { hiddenSections: hidden };
    // Adding Scenes is what brings the list into being. Until a producer asks
    // for it, `scenes` stays undefined and the section stays out of the way —
    // see isSectionHidden.
    if (sectionKey === 'scenes' && show.scenes === undefined) updates.scenes = [];
    onUpdate({ ...show, ...updates });
  }

  /**
   * Whether a section is off for this show.
   *
   * Every section but one is opt-out: present unless the producer removed it.
   * Scenes is opt-in, because the page otherwise asks for the running order
   * twice — Schedule holds the cues that Run Show and the public viewer read,
   * while Scenes is a separate list nothing else on the night uses. Sitting
   * open and empty at the bottom of every show, it read as a section the
   * producer had failed to fill in.
   *
   * `scenes: undefined` is the signal for "never used". An array — even an
   * empty one — means the producer added the section, so it survives a reload
   * before they've written the first scene. No schema change needed.
   */
  function isSectionHidden(sectionKey: SectionKey): boolean {
    if ((show.hiddenSections || []).includes(sectionKey)) return true;
    if (sectionKey === 'scenes') return show.scenes === undefined;
    return false;
  }

  function toggleSection(sectionKey: string) {
    const newExpanded = new Set(expandedSections);
    if (newExpanded.has(sectionKey)) {
      newExpanded.delete(sectionKey);
      if (sectionKey === 'performers') setOpenProfile(undefined);
    } else {
      newExpanded.add(sectionKey);
    }
    setExpandedSections(newExpanded);
  }

  function handleSaveShowName() {
    if (tempShowName.trim()) {
      onUpdate({ ...show, name: tempShowName.trim() });
      setEditingShowName(false);
    }
  }

  function handleEditShowName() {
    setTempShowName(show.name);
    setEditingShowName(true);
  }

  function viewerUrl(token: string): string {
    // Carries this show's audio key in the fragment — without it the viewer
    // can still show the running order, it just can't decode the music. The
    // key is saved with the show from the moment there is a link, so a link
    // copied in the afternoon plays what the board sends at doors, from
    // whichever device sends it. The fragment never leaves the browser, so the
    // server storing that audio still can't read it.
    return buildViewerUrl(window.location.origin, token, show.viewerKey ?? loadViewerKey(token));
  }

  function handleSaveViewer() {
    if (review.active) {
      // The note is an ordinary change; sharing the link is asked for on its own.
      onUpdate({ ...show, viewNote: viewerNoteDraft.trim() || undefined });
      return;
    }
    const token = show.viewToken;
    if (!token) {
      // A link already handed out keeps working on the free plan — the
      // audience might be reading it tonight. Making a new one is Producer.
      if (!producerLocked && !viewerMaking) void makeViewerLink(viewerNoteDraft);
      return;
    }
    let updates: Partial<Show> = { viewNote: viewerNoteDraft.trim() || undefined };
    // The audio key is made with the link — see viewerUrl.
    if (!show.viewerKey) updates = { ...updates, viewerKey: ensureViewerKey(token) };
    onUpdate({ ...show, ...updates });
    if (session) livePublisher(token).publish(scheduledViewerPayload(show, viewerNoteDraft), session);
  }

  /**
   * Make the show's viewer link, and keep it only once its first publish has
   * landed.
   *
   * Nobody owns a token on the server until something is published to it,
   * and then whoever published first does (api/live.ts). The link used to be
   * saved and shown, ready to copy, before that: made offline, or with the
   * account's links full, it could be handed out unclaimed, and anyone
   * holding it could publish first, take the room's screen, and lock the
   * producer out of their own link for good.
   */
  async function makeViewerLink(note: string) {
    setViewerMakeError(null);
    const failed = 'That link could not be made. Check your connection and try again.';
    if (!session) {
      setViewerMakeError(failed);
      return;
    }
    const showId = show.id;
    const pending = pendingViewerToken.current;
    const token = pending?.showId === showId ? pending.token : generateId();
    pendingViewerToken.current = { showId, token };
    setViewerMaking(true);
    try {
      await publishLiveView(token, scheduledViewerPayload(show, note), session);
    } catch (err) {
      setViewerMakeError(isLinkStorageFull(err) ? LINK_STORAGE_FULL_MESSAGE : failed);
      return;
    } finally {
      setViewerMaking(false);
    }
    pendingViewerToken.current = null;
    // Onto the show as it is now, not as it was when the publish set off —
    // and not onto another show this page has moved to meanwhile.
    // The audio key is made with the link — see viewerUrl.
    if (showRef.current.id !== showId) return;
    handleUpdate({
      viewNote: note.trim() || undefined,
      viewToken: token,
      ...(showRef.current.viewerKey ? {} : { viewerKey: ensureViewerKey(token) }),
    });
  }

  function handleCopyViewer() {
    const token = show.viewToken;
    if (!token) return;
    const url = viewerUrl(token);
    copyText(url).then(() => {
      setViewerCopyFailed(false);
      setViewerCopied(true);
      setTimeout(() => setViewerCopied(false), 1800);
    }).catch(() => {
      // The link is already on screen, in a read-only field an inch away. The
      // old fallback opened a window.prompt to show the same string again —
      // a blocking dialog, in the one situation most likely to be the
      // installed app, where blocking dialogs are what hang the page. Select
      // the field it's already in instead.
      setViewerCopyFailed(true);
      const field = viewerUrlRef.current;
      field?.focus();
      field?.select();
    });
  }

  function handleAddTodoText(text: string) {
    const trimmed = text.trim();
    if (!trimmed) return;
    const todo: TodoItem = {
      id: generateId(),
      text: trimmed,
      completed: false,
    };
    onUpdate({ ...show, todos: [...(show.todos || []), todo] });
  }

  function handleToggleTodo(todoId: string) {
    const todos = (show.todos || []).map((t) =>
      t.id === todoId ? { ...t, completed: !t.completed } : t
    );
    onUpdate({ ...show, todos });
  }

  async function handleDeleteTodo(todoId: string) {
    const todo = (show.todos || []).find((t) => t.id === todoId);
    if (await confirm(`Delete to-do "${todo?.text}"? This cannot be undone.`)) {
      const todos = (show.todos || []).filter((t) => t.id !== todoId);
      onUpdate({ ...show, todos });
    }
  }

  const sections = [
    {
      key: 'performers',
      sectionKey: 'performers' as SectionKey,
      title: 'Performers',
      subtitle: 'Names, walk-on music, and social media.',
      accent: 'rose',
      count: show.performers.length,
      preview: performersSummary(show.performers),
      content: <PerformersSection
        showId={show.id}
        hostFaces={hostFaces}
        openProfile={openProfile}
        performers={show.performers}
        potentialComics={settings.potentialComics}
        showName={show.name}
        performerTarget={show.performerTarget}
        onSaveToRolodex={onSaveToRolodex}
        onChange={(performers) => handleUpdate({ performers })}
        onTargetChange={(performerTarget) => handleUpdate({ performerTarget })}
        onAnnounce={() => setAnnounceOpen(true)}
        contractStatus={
          settings.contracts?.length
            ? (performer) => signerStatus(settings.signatureRequests ?? [], performer.name, performer.comicId)
            : undefined
        }
        renderContracts={
          session && onUpdateSettings
            ? (performer) => (
                <PerformerContracts
                  performerName={performer.name}
                  performerComicId={performer.comicId}
                  performerEmail={performer.email}
                  settings={settings}
                  session={session}
                  show={{
                    showName: show.name,
                    date: show.date,
                    time: show.time,
                    venueName: show.venueName,
                    location: show.location,
                  }}
                  onUpdateSettings={onUpdateSettings}
                />
              )
            : undefined
        }
      />,
    },
    {
      key: 'artists',
      sectionKey: 'artists' as SectionKey,
      title: 'Artists',
      subtitle: 'Artist entries with name, type, and music.',
      accent: 'magenta',
      count: show.artists.length,
      preview: joinNames(show.artists.map((a) => a.name)),
      content: <ArtistsSection
        artists={show.artists}
        potentialComics={settings.potentialComics}
        onChange={(artists) => handleUpdate({ artists })}
      />,
    },
    {
      key: 'schedule',
      sectionKey: 'schedule' as SectionKey,
      title: 'Schedule',
      subtitle: 'Timeline of events with times and descriptions.',
      accent: 'blue',
      count: show.schedule.length,
      preview: scheduleSummary(show.schedule),
      content: <ScheduleSection
        showId={show.id}
        schedule={show.schedule}
        showName={show.name}
        showTime={show.time}
        performers={show.performers}
        host={show.host}
        coHost={show.coHost}
        knownNames={knownNames}
        unbookedComics={unbookedComics}
        onBookPerformer={bookFromRolodex}
        onChange={(schedule) => handleUpdate({ schedule })}
        djSongs={djSongs}
        templates={settings.scheduleTemplates}
        onSaveTemplate={onSaveScheduleTemplate}
        onDeleteTemplate={onDeleteScheduleTemplate}
      />,
    },
    {
      key: 'dj',
      sectionKey: 'dj' as SectionKey,
      title: 'DJ Music',
      subtitle: 'Songs and notes for the DJ.',
      accent: 'teal',
      count: djSongs.length,
      preview: joinNames(djSongs.map((song) => song.title)),
      content: (
        <DJMusicSection

          show={show}
          library={settings.musicLibrary ?? []}
          onUpdate={handleUpdate}
        />
      ),
    },
    {
      key: 'staff',
      sectionKey: 'staff' as SectionKey,
      title: 'Staff',
      subtitle: 'Roles and assignments for production staff.',
      accent: 'amber',
      count: show.staff.length,
      preview: staffSummary(show.staff),
      content: <StaffSection staff={show.staff} onChange={(staff) => handleUpdate({ staff })} />,
    },
    {
      key: 'vendors',
      sectionKey: 'vendors' as SectionKey,
      title: 'Vendors',
      subtitle: 'Build a profile for each vendor — contact, cost, and notes.',
      accent: 'green',
      count: (show.vendors || []).length,
      preview: vendorsSummary(show.vendors || []),
      content: <VendorsSection vendors={show.vendors || []} onChange={(vendors) => handleUpdate({ vendors })} />,
    },
    {
      key: 'scenes',
      sectionKey: 'scenes' as SectionKey,
      title: 'Scenes & Segments',
      subtitle: 'A separate list of scenes, for shows built in blocks rather than cues.',
      accent: 'violet',
      count: (show.scenes ?? []).length,
      content: <SceneList scenes={show.scenes ?? []} onChange={handleScenesChange} />,
    },
    // Last, not first. The header already prints the date, time, venue and
    // location, so this is where you *change* them rather than where you read
    // them — and that happens once, at setup. Everything you open a show to
    // work on sits above it.
    {
      key: 'basic',
      sectionKey: 'basic' as SectionKey,
      title: 'Basic Info',
      subtitle: 'Date, time, location, and venue.',
      accent: 'slate',
      content: <BasicInfoSection show={show} onChange={handleUpdate} />,
    },
  ];

  // Add recap section for past shows
  if (isPastShow) {
    sections.push({
      key: 'recap',
      sectionKey: 'recap' as SectionKey,
      title: 'Recap',
      subtitle: 'Attendance, sales, performer notes, and lessons learned.',
      accent: 'slate',
      content: (
        <ShowRecapSection
          recap={show.recap}
          vendors={show.vendors || []}
          todos={show.todos || []}
          onChange={(recap) => handleUpdate({ recap })}
          onAddTodo={handleAddTodoText}
          onToggleTodo={handleToggleTodo}
          onDeleteTodo={handleDeleteTodo}
        />
      ),
    });
  }

  // Which of the sections above are actually on the page right now, so a
  // tile only offers to jump somewhere that exists — a section the producer
  // hid stays hidden rather than reappearing because its tile was tapped.
  const visibleSections = sections.filter((section) => !isSectionHidden(section.sectionKey));
  const scheduleSection = visibleSections.find(section => section.key === 'schedule');
  // Date and time are written the same way here as on the show cards, so the
  // same show doesn't read as "9/18/2026 20:00" in one place and
  // "Sep 18 · 8:00 PM" in another.
  const detailDate = parseShowDate(show.date);
  const metaParts: { text: string; kind: 'when' | 'place' }[] = [
    {
      text: detailDate?.toLocaleDateString(undefined, {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
        year: detailDate.getFullYear() === new Date().getFullYear() ? undefined : 'numeric',
      }),
      kind: 'when' as const,
    },
    { text: formatShowTime(show.time), kind: 'when' as const },
    { text: show.venueName, kind: 'place' as const },
    { text: show.location, kind: 'place' as const },
  ].filter((part): part is { text: string; kind: 'when' | 'place' } => !!part.text);

  // Every secondary action for this show, in one menu attached to the show —
  // rather than scattered across the app's navigation.
  const moreItems: MoreMenuItem[] = [
    { label: 'Viewer link', onSelect: openViewer },
    review.active ? runSheetItem() : { label: 'Export PDF', onSelect: () => exportShowToPDF(show, settings) },
    { label: 'Add or remove sections', onSelect: () => setManageSectionsOpen(true) },
  ];

  /** In co-producer view the run sheet is printed only once the owner approves. */
  function runSheetItem(): MoreMenuItem {
    const state = review.actionState({ type: 'runsheet-pdf', showId: show.id });
    if (state.state === 'pending' || state.state === 'stale') {
      return { label: 'Run sheet: pending approval', onSelect: () => review.openPending() };
    }
    if (state.state === 'sending') return { label: 'Run sheet: sending…', onSelect: () => {} };
    if (state.state === 'preparing') return { label: 'Run sheet: getting it ready…', onSelect: () => review.openPending() };
    if (state.state === 'approved') {
      return { label: 'Approved — tap to print the run sheet', onSelect: () => review.deliver(state.requestId) };
    }
    return { label: 'Ask to print the run sheet', onSelect: () => review.ask({ kind: 'download', action: { type: 'runsheet-pdf', showId: show.id } }) };
  }

  if (onDuplicate) {
    moreItems.push({
      label: 'Duplicate show',
      // Back to the list, because the copy is a different show from the one
      // you're looking at and it lands at the top of the grid.
      onSelect: () => { onDuplicate(show.id); onBack(); },
    });
  }

  if (onRepeat) {
    moreItems.push({
      label: 'Repeat this show…',
      onSelect: () => setRepeatOpen(true),
    });
  }

  if (onDelete) {
    moreItems.push({
      label: 'Delete show',
      danger: true,
      onSelect: async () => {
        const ok = await confirm({
          title: `Delete "${show.name}"?`,
          message: 'It will be moved to trash, where you can recover it.',
        });
        if (ok) { onDelete(show.id); onBack(); }
      },
    });
  }

  function renderSection(section: typeof sections[number]) {
    const isExpanded = expandedSections.has(section.key);
    const panelId = `show-section-panel-${section.key}`;
    const buttonId = `show-section-header-${section.key}`;
    const filled = typeof section.count === 'number' && section.count > 0;

    return (
      <section
        key={section.key}
        ref={(el) => {
          sectionRefs.current[section.key] = el;
        }}
        className={`accordion-section show-workspace__card show-workspace__card--${section.key}${isExpanded ? ' show-workspace__card--open' : ''}`}
      >
        {/* The whole header is one button, wrapped in the heading. It used
            to be a div with a click handler and a separate arrow button,
            so the only thing a keyboard could reach was the arrow — the
            large obvious target was mouse-only. */}
        <h2 className="accordion-section__heading">
          <button
            type="button"
            id={buttonId}
            className="accordion-section__header"
            onClick={() => toggleSection(section.key)}
            aria-expanded={isExpanded}
            aria-controls={panelId}
          >
            <span className={`accordion-section__icon accent--${section.accent}`}>
              <Icon name={SECTION_ICONS[section.key] ?? 'file'} size={18} />
            </span>
            <span className="accordion-section__header-left">
              <span className="accordion-section__title-row">
                <span className="accordion-section__title">{section.title}</span>
                <PendingChip groupKey={`show:${show.id}`} prefix={SECTION_PATHS[section.key]} />
                {filled && (
                  <span className="accordion-section__count">
                    {section.count}
                    <span className="visually-hidden"> added</span>
                  </span>
                )}
              </span>
              {/* One line under the title, doing the most useful job it
                  can: what's actually in there once the section has
                  content, and what belongs there while it's empty.
                  Hidden when open, where the content itself answers it. */}
              {!isExpanded &&
                (filled ? (
                  section.preview && (
                    <span className="accordion-section__preview">{section.preview}</span>
                  )
                ) : (
                  <span className="accordion-section__subtitle">{section.subtitle}</span>
                ))}
            </span>
            <svg
              className="accordion-section__chevron"
              viewBox="0 0 20 20"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <polyline points="5 8 10 13 15 8" />
            </svg>
          </button>
        </h2>

        {!isExpanded && section.key === 'performers' && <div className="show-workspace__lineup-preview">
          <LineupActions performers={show.performers} hosts={hostFaces} showId={show.id} showName={show.name} onAnnounce={() => setAnnounceOpen(true)} />
          {show.performers.length ? <div className="show-workspace__people">{show.performers.map(performer => <LineupPreview key={performer.id} performer={performer} onOpen={() => jumpToSection('performers', performer.id)} />)}</div> : <p>Build the lineup for this show.</p>}
          <button className="btn btn--secondary btn--sm" onClick={() => jumpToSection('performers')}>{show.performers.length ? 'Edit lineup / add performer' : 'Add performers'}</button>
        </div>}
        {!isExpanded && section.key === 'basic'  && <div className="show-workspace__detail-preview">
          <strong>{show.venueName || 'Add a venue'}</strong>
          <span>{show.location || 'Add a location'}</span>
          <span>{detailDate?.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' }) || 'Set a date'} · {formatShowTime(show.time) || 'Set a time'}</span>
          <button className="btn btn--secondary btn--sm" onClick={() => jumpToSection('basic')}>Edit show details</button>
        </div>}
        {isExpanded && (
          <div
            id={panelId}
            role="region"
            aria-labelledby={buttonId}
            className="accordion-section__content"
          >
            {section.content}
            {section.key === 'basic'
              ? BASIC_FIELDS.map((field) => <PendingInline key={field} groupKey={`show:${show.id}`} prefix={field} />)
              : <PendingInline groupKey={`show:${show.id}`} prefix={SECTION_PATHS[section.key]} />}
            {section.key === 'schedule' && <PendingInline groupKey="settings:scheduleTemplates" />}
          </div>
        )}
      </section>
    );
  }

  return (
    <div className="show-detail show-workspace">
      <aside className="show-workspace__sidebar" aria-label="Show navigation">
        <div className="show-workspace__brand"><BrandMark /><span>I Can Run A Show</span></div>
        <button className="show-workspace__nav-back" onClick={onBack}>← All shows</button>
        <nav aria-label="Show sections">
          <button onClick={() => { setExpandedSections(new Set()); setOpenProfile(undefined); heroRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }}><Icon name="file" size={17} />Overview</button>
          {visibleSections.map(section => <button key={section.key} aria-expanded={expandedSections.has(section.key)} aria-controls={`show-section-panel-${section.key}`} onClick={() => jumpToSection(section.key)}>
            <Icon name={SECTION_ICONS[section.key] ?? 'file'} size={17} />{section.title}
          </button>)}
        </nav>
        <button className="show-workspace__configure" data-tour="show-sections" onClick={() => setManageSectionsOpen(true)}>Add or remove sections</button>
      </aside>
      <div className="show-workspace__body">
      {/* Outside the hero, not inside it. A sticky element can only stick
          within its own containing block, and the hero is 185px tall — so
          nested in there the bar unstuck itself almost immediately and rode
          the page up like everything else. Out here its containing block is
          the whole show page. */}
      <div
        className={`show-detail__topbar${titleInBar ? ' show-detail__topbar--titled' : ''}`}
        ref={topbarRef}
      >
          {/* The visible "Shows" label is hidden on narrow phones (see the CSS),
              so the button carries its own name for assistive tech. */}
          <button
            type="button"
            className="show-detail__back-btn"
            onClick={onBack}
            aria-label="Back to shows"
          >
            <Icon name="back" size={16} />
            <span>Shows</span>
          </button>
          {/* Once the page's own big title has scrolled past, its name appears
              here instead, so a bar stuck to the top of a long show page still
              says which show you are in. The gap it fills was the spacer the
              old save indicator used to occupy.

              aria-hidden because the page's <h1> is the real title and is
              still in the document — this is the same words a second time,
              which a screen reader has no use for. */}
          <div
            className={`show-detail__topbar-title${titleInBar ? ' show-detail__topbar-title--shown' : ''}`}
            aria-hidden="true"
          >
            {show.name}
          </div>
          <button
            className="show-detail__run-show"
            data-tour="show-run"
            onClick={() => setRunShowOpen(true)}
            title="Run the live show"
          >
            <Icon name="play" size={14} />
            Run Show
          </button>
          <MoreMenu label="More show actions" items={moreItems} tourId="show-more" />
        </div>

      <div className="show-detail__hero" data-tour="show-hero">
        <div className="show-detail__header" ref={heroRef}>
          {editingShowName ? (
            <div className="show-detail__name-edit">
              {/* The page keeps exactly one h1 whether or not the name is being
                  edited, so the document outline never changes underfoot. */}
              <h1 className="visually-hidden">{tempShowName || show.name}</h1>
              <input
                className="section-field__input show-detail__name-input"
                value={tempShowName}
                onChange={(e) => setTempShowName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleSaveShowName();
                  if (e.key === 'Escape') setEditingShowName(false);
                }}
                placeholder="Show name"
                aria-label="Show name"
                autoFocus
              />
              <button className="btn btn--primary btn--sm" onClick={handleSaveShowName}>
                Save
              </button>
              <button className="btn btn--ghost btn--sm" onClick={() => setEditingShowName(false)}>
                Cancel
              </button>
            </div>
          ) : (
            <>
              <h1 className="show-detail__title">{show.name}</h1>
              <PendingChip groupKey={`show:${show.id}`} />
              <button
                className="show-detail__name-edit-btn"
                onClick={handleEditShowName}
                aria-label={`Edit show name, currently ${show.name}`}
              >
                <Icon name="edit" size={14} aria-hidden />
                <span>Edit</span>
              </button>
            </>
          )}
          <select
            className={`show-detail__status show-detail__status--select show-detail__status--${show.status}`}
            value={show.status}
            onChange={(e) => {
              onUpdate({ ...show, status: e.target.value as ShowStatus });
            }}
            aria-label="Show status"
            title="Change show status"
          >
            {(Object.keys(STATUS_LABELS) as ShowStatus[]).map((status) => (
              <option key={status} value={status}>{STATUS_LABELS[status]}</option>
            ))}
          </select>
          {/* On the same line as the status rather than a row of its own: both
              are facts about the show, and stacking them pushed the first real
              content another line down the phone. */}
          <PendingInline groupKey={`show:${show.id}`} prefix="show" />
          <PendingInline groupKey={`show:${show.id}`} prefix="name" />
          {metaParts.length > 0 && (
            <div className="show-detail__meta">
              {metaParts.map((part) => (
                <span
                  key={part.text}
                  className={part.kind === 'place' ? 'show-detail__meta-place' : undefined}
                >
                  {part.text}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* The lineup comes first — it is what a producer opens a show to look
          at. The flyer and the running order sit beside it on a laptop and
          below it on a phone. */}
      <div className="show-workspace__columns">
      <div className="show-detail__sections-accordion">
      {/* Host — one row, not two.
          The name field and a "Pick someone…" select used to sit side by side,
          and on a phone the select dropped to a full-width line of its own
          (its label was being cut to "Use a performe" otherwise). Two rows of
          chrome for one optional field, directly above the lineup.

          A datalist folds the picker back into the field: type, or pick from
          the same names. The one loss is the On this show / Rolodex grouping,
          which a datalist can't render — so the bill is listed first, where
          the host almost always comes from. */}
      <div className="show-detail__host" data-tour="show-host">
        {hostSuggestions.length > 0 && (
          <datalist id={hostListId}>
            {hostSuggestions.map((pick) => (
              <option key={pick.name} value={pick.name} label={pick.from} />
            ))}
          </datalist>
        )}
        {/* Two hosts at most, each a name and the handle they are tagged by.
            Picked from the list, the handle comes with them and follows their
            Rolodex entry; typed, it is whatever is typed beside the name. */}
        {HOST_SLOTS.map((slot) => {
          const held = hostSlot(show, slot);
          const second = slot === 'coHost';
          if (second && !held.name && !held.social && !secondHostOpen) return null;
          const label = second ? 'Second host' : 'Host';
          const inputId = second ? 'show-cohost-input' : 'show-host-input';
          return (
            <div key={slot} className="show-detail__host-slot">
              <label className="show-detail__host-label" htmlFor={inputId}>{label}</label>
              <input
                id={inputId}
                type="text"
                className="section-field__input show-detail__host-input"
                placeholder={second ? 'Second host name' : 'Host name'}
                list={hostListId}
                value={held.name}
                onChange={(e) => onUpdate(retypeHost(show, slot, e.target.value))}
                onBlur={() => claimHost(slot)}
              />
              <input
                id={second ? 'show-cohost-social-input' : 'show-host-social-input'}
                type="text"
                className="section-field__input show-detail__host-input"
                placeholder="@handle or profile link"
                aria-label={`${label}'s social`}
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                value={held.social}
                onChange={(e) => onUpdate(retypeHostSocial(show, slot, e.target.value))}
                onBlur={() => claimHost(slot)}
              />
              <div className="show-detail__host-actions">
                {hostSuggestions.length > 0 && (
                  <button
                    type="button"
                    className="btn btn--secondary btn--sm show-detail__host-pick"
                    aria-expanded={hostPicking === slot}
                    aria-label={second && hostPicking !== slot ? `Pick the second host from ${rolodexTerm.plural.toLowerCase()}` : undefined}
                    onClick={() => setHostPicking((open) => (open === slot ? null : slot))}
                  >
                    {hostPicking === slot ? 'Close' : `Pick from ${rolodexTerm.plural.toLowerCase()}`}
                  </button>
                )}
                {(held.name || held.social || second) && (
                  <button
                    type="button"
                    className="btn btn--ghost btn--sm show-detail__host-remove"
                    onClick={() => {
                      onUpdate(removeHost(show, slot));
                      setHostPicking(null);
                      setSecondHostOpen(false);
                    }}
                  >
                    {second ? 'Remove the second host' : 'Remove the host'}
                  </button>
                )}
              </div>
              <PendingInline groupKey={`show:${show.id}`} prefix={slot} />
              <PendingInline groupKey={`show:${show.id}`} prefix={HOST_SOCIAL_FIELD[slot]} />
              {hostPicking === slot && (
                <div className="show-detail__host-list">
                  {hostSuggestions.map((pick) => (
                    <button
                      key={pick.name}
                      type="button"
                      className="show-detail__host-option"
                      onClick={() => {
                        onUpdate(pickHost(show, slot, hostPick(pick.name, show.performers, show.artists, settings.potentialComics)));
                        setHostPicking(null);
                      }}
                    >
                      <span className="show-detail__host-option-name">{pick.name}</span>
                      <span className="show-detail__host-option-from">{pick.from}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          );
        })}
        {show.host?.trim() && !show.coHost && !show.coHostSocial && !secondHostOpen && (
          <button
            type="button"
            className="btn btn--ghost btn--sm show-detail__host-add"
            onClick={() => setSecondHostOpen(true)}
          >
            Add a second host
          </button>
        )}
      </div>

        <section className="show-workspace__notes" data-tour="show-notes">
          <h2>Production notes</h2>
          <label className="visually-hidden" htmlFor="show-production-notes">Production notes</label>
          <textarea id="show-production-notes" placeholder="Reminders for this show, soundcheck, setup…"
            value={show.productionNotes ?? ''} onChange={e => handleUpdate({ productionNotes: e.target.value })} />
          <span>{review.active ? 'Sent for approval with your other changes' : 'Saved with this show'}</span>
          <PendingInline groupKey={`show:${show.id}`} prefix="productionNotes" />
        </section>

        {visibleSections.filter(section => section.key !== 'schedule').map(renderSection)}
      </div>
      <div className="show-workspace__side">
      <ShowFlyer showId={show.id} showName={show.name} flyer={show.flyer} onChange={(flyer) => handleUpdate({ flyer })} />
      <PendingInline groupKey={`show:${show.id}`} prefix="flyer" />
      {scheduleSection && <aside className="show-workspace__running" data-tour="show-running" aria-label="Running order">
        <div className="show-workspace__running-head">
          <h2>{detailDate?.toLocaleDateString(undefined, { month: 'long', day: 'numeric' }) || 'Show day'}</h2>
          <p>Running order</p>
        </div>
        {renderSection(scheduleSection)}
        {!expandedSections.has('schedule') && <>
        {show.schedule.length > 0 && <ShowTimeline schedule={show.schedule} showTime={show.time} host={hostCueNames([show.host, show.coHost])} />}
        {show.schedule.length ? <ol>
          {show.schedule.map((cue, index) => <li key={cue.id}>
            <span className="show-workspace__cue-number">{String(index + 1).padStart(2, '0')}</span>
            <button onClick={() => jumpToSection('schedule')}>
              <time>{cue.time || `Cue ${index + 1}`}</time>
              <strong>{cue.description || 'Untitled cue'}</strong>
              {cue.performer && <span>{cue.performer}</span>}
              {cue.durationMin != null && <small>{cue.durationMin} min</small>}
            </button>
          </li>)}
        </ol> : <div className="show-workspace__running-empty"><Icon name="schedule" size={28} /><h3>Plan the night</h3><p>Add cues or build a running order from your lineup.</p></div>}
        <button className="btn btn--primary" onClick={() => jumpToSection('schedule')}>{show.schedule.length ? 'Edit schedule' : 'Build schedule'}</button>
        </>}
      </aside>}
      </div>


      </div>
      <button className="btn btn--secondary show-workspace__mobile-manage" data-tour="show-sections" onClick={() => setManageSectionsOpen(true)}>Add or remove sections</button>
      </div>

      {runShowOpen && (
        <RunShow
          showName={show.name}
          showId={show.id}
          viewToken={show.viewToken}
          viewerKey={show.viewerKey}
          onViewerKey={review.active ? undefined : (viewerKey) => onUpdate({ ...show, viewerKey })}
          schedule={show.schedule}
          performers={show.performers}
          djSongs={runnableDJSongs}
          libraryCount={(settings.musicLibrary ?? []).length}
          musicLibrary={settings.musicLibrary ?? []}
          remoteKey={settings.remoteMusicKey}
          session={review.active ? undefined : session}
          onStart={() => {
            if (show.status !== 'completed' && show.status !== 'in-progress') {
              onUpdate({ ...show, status: 'in-progress' });
            }
          }}
          onFinish={() => onUpdate({ ...show, status: 'completed' })}
          onClose={() => setRunShowOpen(false)}
        />
      )}

      {repeatOpen && onRepeat && (
        <Modal onClose={() => setRepeatOpen(false)} labelledBy="repeat-show-title">
          <div className="repeat-show">
            <h2 id="repeat-show-title" className="repeat-show__title">Repeat this show</h2>
            {!show.date ? (
              <p className="repeat-show__sub">
                Give this show a date first — the run is worked out from it.
              </p>
            ) : (
              <>
                <p className="repeat-show__sub">
                  Books more nights of “{show.name}”, each a copy of this one: the same venue,
                  running order and an empty performer lineup, on the dates below.
                  Book performers separately for each night. Changing one show changes only that night.
                </p>

                <label className="repeat-show__field">
                  <span>How often</span>
                  <select
                    className="section-field__input"
                    value={repeatPattern}
                    onChange={(e) => setRepeatPattern(e.target.value as RecurrencePattern)}
                  >
                    {(Object.keys(RECURRENCE_LABELS) as RecurrencePattern[]).map((p) => (
                      <option key={p} value={p}>{RECURRENCE_LABELS[p]}</option>
                    ))}
                  </select>
                </label>

                <label className="repeat-show__field">
                  <span>How many more</span>
                  <input
                    className="section-field__input"
                    type="number"
                    min={1}
                    max={MAX_OCCURRENCES}
                    value={repeatCount}
                    onChange={(e) => setRepeatCount(Number(e.target.value))}
                  />
                </label>

                <p className="repeat-show__rule">{describeRecurrence(show.date, repeatPattern)}</p>

                {/* The dates themselves, before anything is booked. A rule is
                    easy to misread; a list of nights is not, and this is the
                    last point at which a wrong one costs nothing. */}
                {repeatDates.length > 0 ? (
                  <ul className="repeat-show__dates">
                    {repeatDates.map((d) => (
                      <li key={d}>{formatRepeatDate(d)}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="repeat-show__sub">Choose how many nights to add.</p>
                )}

                <div className="repeat-show__actions">
                  <button className="btn btn--ghost" onClick={() => setRepeatOpen(false)}>
                    Cancel
                  </button>
                  <button
                    className="btn btn--primary"
                    disabled={repeatDates.length === 0}
                    onClick={() => {
                      onRepeat(show.id, repeatDates);
                      setRepeatOpen(false);
                      onBack();
                    }}
                  >
                    {repeatDates.length === 1 ? 'Add 1 show' : `Add ${repeatDates.length} shows`}
                  </button>
                </div>
              </>
            )}
          </div>
        </Modal>
      )}

      {manageSectionsOpen && (
        <Modal onClose={() => setManageSectionsOpen(false)} labelledBy="manage-sections-title">
          <div className="manage-sections">
            <h2 id="manage-sections-title" className="manage-sections__title">Sections</h2>
            <p className="manage-sections__sub">
              Choose what this show tracks. Removing a section only hides it — nothing you've
              entered is deleted, and it all comes back if you add the section again.
            </p>
            <ul className="manage-sections__list">
              {sections.map((section) => {
                const hidden = isSectionHidden(section.sectionKey);
                const locked = section.sectionKey === 'basic';
                return (
                  <li key={section.key} className="manage-sections__row">
                    <div className="manage-sections__info">
                      <span className="manage-sections__name">{section.title}</span>
                      <span className="manage-sections__desc">{section.subtitle}</span>
                    </div>
                    {locked ? (
                      <span className="manage-sections__always">Always on</span>
                    ) : (
                      <button
                        type="button"
                        className={`btn btn--sm ${hidden ? 'btn--secondary' : 'btn--ghost'}`}
                        onClick={() =>
                          hidden
                            ? handleRestoreSection(section.sectionKey)
                            : handleHideSection(section.sectionKey)
                        }
                      >
                        {hidden ? 'Add' : 'Remove'}
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
            <div className="manage-sections__actions">
              <button className="btn btn--primary" onClick={() => setManageSectionsOpen(false)}>Done</button>
            </div>
          </div>
        </Modal>
      )}

      {viewerOpen && (
        <Modal onClose={() => setViewerOpen(false)} labelledBy="viewer-link-modal-title">
          <div className="viewer-link-modal">
            <h2 id="viewer-link-modal-title" className="viewer-link-modal__title">Public viewer link</h2>
            <p className="viewer-link-modal__sub">
              A read-only page anyone with the link can open — shows the timer, who's on stage,
              and who's coming up next. Until the show goes live, it shows the start time and
              your note below.
            </p>

            {review.active ? (
              <div className="viewer-link-modal__review">
                <p className="viewer-link-modal__hint" role="status">
                  {show.viewToken ? 'This show has a viewer link.' : 'This show has no viewer link yet.'}
                </p>
                <AskButton kind="share" action={{ type: 'viewer-link', showId: show.id }} className="btn btn--secondary btn--sm">
                  {show.viewToken ? 'Ask to share the viewer link' : 'Ask for a viewer link'}
                </AskButton>
              </div>
            ) : show.viewToken ? (
              <div className="viewer-link-modal__url-row">
                <input
                  ref={viewerUrlRef}
                  className="section-field__input"
                  readOnly
                  value={viewerUrl(show.viewToken)}
                  onFocus={(e) => e.currentTarget.select()}
                />
                <button className="btn btn--secondary btn--sm" onClick={handleCopyViewer}>
                  {viewerCopied ? 'Copied!' : 'Copy'}
                </button>
              </div>
            ) : null}
            {!review.active && show.viewToken && viewerCopyFailed && (
              <p className="viewer-link-modal__hint" role="status">
                Couldn't reach the clipboard — the link is selected above, so copy it by hand.
              </p>
            )}
            {/* Only while there is no link, and only for someone who can make
                one. Under an existing link it read as if the link were not
                there yet; on the free plan there is no save button to press. */}
            {!review.active && !show.viewToken && !producerLocked && (
              <p className="viewer-link-modal__hint">
                Save to generate the link.
              </p>
            )}
            {!review.active && show.viewToken && viewerFull && (
              <p className="viewer-link-modal__error" role="alert">{LINK_STORAGE_FULL_MESSAGE}</p>
            )}
            {!show.viewToken && viewerMakeError && (
              <p className="viewer-link-modal__error" role="alert">{viewerMakeError}</p>
            )}

            <label className="section-field__label" htmlFor="pre-show-note" style={{ marginTop: 14 }}>Pre-show note (optional)</label>
            <textarea
              id="pre-show-note"
              className="section-field__input"
              rows={4}
              value={viewerNoteDraft}
              onChange={(e) => setViewerNoteDraft(e.target.value)}
              placeholder="e.g. Doors at 7:30 PM · 21+ · BYOB"
              style={{ resize: 'vertical' }}
            />

            <PendingInline groupKey={`show:${show.id}`} prefix="viewNote" />
            {!review.active && !show.viewToken && producerLocked && <ProducerLock feature="A live link for your audience" />}
            <div className="viewer-link-modal__actions">
              {review.active ? (
                <button className="btn btn--primary" onClick={handleSaveViewer}>Save note</button>
              ) : (show.viewToken || !producerLocked) && (
                <button className="btn btn--primary" onClick={handleSaveViewer} disabled={viewerMaking}>
                  {show.viewToken ? 'Save & publish' : viewerMaking ? 'Making the link…' : 'Generate link & publish'}
                </button>
              )}
              <button className="btn btn--ghost" onClick={() => setViewerOpen(false)}>Close</button>
            </div>
          </div>
        </Modal>
      )}
      {announceOpen && <AnnouncePost show={show} onClose={() => setAnnounceOpen(false)} onUpdate={handleUpdate} />}

      {confirmDialog}
    </div>
  );
}
