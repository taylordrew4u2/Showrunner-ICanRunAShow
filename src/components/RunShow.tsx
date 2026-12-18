import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { BACK_LEVEL, useSystemBack } from '../utils/backStack';
import type { DJSong, MusicTrack, Performer, ScheduleItem } from '../types';
import { audioEngine } from '../utils/audioEngine';
import { assignFallbackWalkOns, withFallbackWalkOns } from '../utils/walkOnFallback';
import { randomMusic } from '../utils/randomMusic';
import { padColor } from '../utils/padColor';
import {
  boardHoldsRoom,
  fetchLiveView,
  guestsOnStageBy,
  livePublisher,
  publicCue,
  type LiveViewPayload,
} from '../utils/liveView';
import { generateId } from '../utils/id';
import { isSurpriseGuest } from '../utils/surpriseGuests';
import type { SessionCredentials } from '../utils/session-vault';
import { useReview } from '../coproducer/ReviewContext';
import { loadColorScheme } from '../utils/theme';
import {
  DEFAULT_CUE_SECONDS,
  MIN_CUE_SECONDS,
  advanceCueClock,
  baseDurations,
  fmtCountdown,
  fmtOffset,
  fmtShowTime,
  nudgeAdjustment,
  type CueCount,
} from '../utils/showTiming';
import {
  buildSoundboard,
  cuePerformerName,
  resolveCuePerformer,
  soundboardSources,
  type SoundboardTrack,
} from '../utils/soundboard';
import { useMediaUrl } from '../utils/useMediaUrl';
import { getMediaCredentials } from '../utils/mediaStore';
import { isLinkStorageFull, LINK_STORAGE_FULL_MESSAGE } from '../utils/linkStorage';
import {
  MAX_VIEWER_TRACKS,
  ensureViewerKey,
  planViewerUploads,
  publishTrack,
  trimSlice,
  unpublishAll,
  type ViewerTrack,
} from '../utils/viewerAudio';
import {
  FADE_PRESETS,
  FADE_STEP_MS,
  MAX_FADE_IN_MS,
  MAX_FADE_OUT_MS,
  describeFade,
  fmtFade,
  loadFadeSettings,
  matchesPreset,
  saveFadeSettings,
  type FadeSettings,
} from '../utils/audioSettings';
import { Icon } from './Icon';
import { useConfirm } from './useConfirm';
import { GuideDock } from '../guide/GuideDock';
import { localConfirm } from './coproducer/localConfirm';
import { describeKey, isRemotePress } from '../utils/stageRemote';
import './RunShowAppearance.css';

interface RunShowProps {
  showName: string;
  showId?: string;
  viewToken?: string;
  /**
   * The key the viewer link's audio is encrypted under, as saved with the
   * show — see Show.viewerKey. Missing until the show has one.
   */
  viewerKey?: string;
  /** Save onto the show a key the board had to make, or found on this device. */
  onViewerKey?: (key: string) => void;
  schedule: ScheduleItem[];
  performers?: Performer[];
  djSongs?: DJSong[];
  /**
   * How many tracks are in the account-wide Music library. Only used to tell
   * an empty board apart from an empty library — see the empty state below.
   */
  libraryCount?: number;
  /**
   * The account's Music library, used to give a walk-on to anyone on the bill
   * who has none — see withFallbackWalkOns. Passed as the tracks rather than a
   * count because the board needs the audio, not the number.
   */
  musicLibrary?: MusicTrack[];
  /** The key a paired stage remote sends, if the operator has paired one. */
  remoteKey?: string;
  /**
   * The signed-in session. Publishing to the audience's page is authenticated
   * — the viewer token names the page but does not grant the right to write to
   * it. Without a session, live mode still runs; it just does not publish.
   */
  session?: SessionCredentials;
  onStart?: () => void; // fired once when the show first starts (mark in-progress)
  onFinish?: () => void; // fired when the operator ends the show (mark completed)
  onClose: () => void;
}

const DRIFT_TOLERANCE = 30; // seconds we still count as "On Time"
const STEP_SECONDS = 2 * 60; // coarse +/- buttons
const FINE_STEP_SECONDS = 30; // fine +/- buttons
const WARNING_SECONDS = 60; // timer flashes red at/under this remaining
/** How long a fade audition sits at full volume before it fades back out. */
const AUDITION_HOLD_MS = 1500;
/** Tracks decoded at once when the board opens. See the preload effect. */
const PRELOAD_CONCURRENCY = 3;

/** What the operator is told when a press makes no sound. */
const FAILURE_MESSAGE: Record<string, string> = {
  'media-unavailable': "the audio file couldn't be loaded. Re-upload the track and try again.",
  'decode-failed': "this browser can't play that audio format. Try re-uploading it as MP3 or M4A.",
  'no-audio-support': 'this browser has no audio support.',
  blocked:
    'the browser is blocking audio. Click the song or Play music on this screen to try again.',
};

/**
 * What the operator is told when the viewer got less than the whole board.
 * Counted in pads, because pads are what the operator will press. `full` is
 * the account's storage for links running out part-way, which turning this
 * off and on again cannot fix, so it says what will.
 *
 * Exported so a test can read the words; it has no UI of its own.
 */
// eslint-disable-next-line react-refresh/only-export-components
export function describePublishShort(
  { failed, skipped, full = false }: { failed: number; skipped: number; full?: boolean },
): string {
  const left = failed + skipped;
  const why = [
    failed > 0 ? (full ? "you've reached the storage limit for links" : `${failed} couldn't be sent`) : '',
    skipped > 0 ? `a viewer link holds ${MAX_VIEWER_TRACKS} songs` : '',
  ].filter(Boolean).join(' and ');
  const next = full
    ? ' Withdraw old contracts or viewer links to free space.'
    : failed > 0 ? ' Turn this off and on again to retry.' : '';
  return `${left} ${left === 1 ? 'track plays' : 'tracks play'} on this device only — ${why}.${next}`;
}

type WakeLockSentinel = { release: () => Promise<void> };
/** The one corner of the Screen Wake Lock API the board uses. */
export interface ScreenAwakeNavigator {
  wakeLock?: { request: (type: 'screen') => Promise<WakeLockSentinel> };
}
/** The one corner of the document the board watches for the tab coming back. */
export interface ScreenAwakeDocument {
  visibilityState: string;
  addEventListener(type: 'visibilitychange', fn: () => void): void;
  removeEventListener(type: 'visibilitychange', fn: () => void): void;
}

/**
 * Hold the screen awake until the returned function is called.
 *
 * A laptop that sleeps mid-set takes the soundboard with it, and takes the
 * stage remote with it too — a remote can only reach an app the machine is
 * still running. Re-requested when the tab comes back, because the lock is
 * dropped whenever the page is hidden. Unsupported browsers simply carry on
 * without it.
 *
 * The browser answers a request asynchronously, so the board can close while
 * one is still in flight. A lock that arrives after that has to be let go on
 * the spot: nothing else will ever hold a reference to it, and a phone that
 * cannot sleep for the rest of the evening is a flat battery before doors.
 *
 * Exported so a test can drive it with a fake navigator. Fast refresh only
 * minds exports it has to re-render, and this one has no UI of its own.
 */
// eslint-disable-next-line react-refresh/only-export-components
export function holdScreenAwake(nav: ScreenAwakeNavigator, doc: ScreenAwakeDocument): () => void {
  const lock = nav.wakeLock;
  if (!lock) return () => {};
  let sentinel: WakeLockSentinel | null = null;
  let dropped = false;
  const acquire = async () => {
    try {
      const next = await lock.request('screen');
      if (dropped) {
        void next.release().catch(() => {});
        return;
      }
      // Two answers can land without a hidden step between them (the opening
      // request and a visibility event racing). Releasing an already-dropped
      // lock is harmless; leaving one behind is not.
      void sentinel?.release().catch(() => {});
      sentinel = next;
    } catch {
      // Denied (a background tab, or battery saver). Nothing to do but run.
    }
  };
  const onVisible = () => {
    if (doc.visibilityState === 'visible' && !dropped) void acquire();
  };
  void acquire();
  doc.addEventListener('visibilitychange', onVisible);
  return () => {
    dropped = true;
    doc.removeEventListener('visibilitychange', onVisible);
    void sentinel?.release().catch(() => {});
    sentinel = null;
  };
}

/**
 * One button on the board. Defined out here on purpose: the clock re-renders
 * every second, and a component declared inside RunShow would be a new type on
 * each of those renders — remounting every pad and restarting the playing
 * animation once a second.
 */
function TrackButton({
  track,
  variant,
  isPlaying,
  isLoading,
  isFallback,
  onToggle,
}: {
  track: SoundboardTrack;
  variant: 'face' | 'disc';
  isPlaying: boolean;
  /** Pressed, but its audio is still being fetched and decoded. */
  isLoading: boolean;
  /** The song was picked from the library because this person had none. */
  isFallback?: boolean;
  onToggle: (track: SoundboardTrack) => void;
}) {
  // The headshot resolves out of the media store; the initial holds the button
  // until it lands, so the board is pressable the moment the screen opens.
  const photoUrl = useMediaUrl(track.photo);
  // Its own colour, keyed off the track rather than its place on the board —
  // see padColor. This overrides the bank tint on the face; the banks keep
  // their headings, and the badge still says which pads are songs.
  const colour = padColor(track.key);
  return (
    <button
      type="button"
      style={{
        '--rs-knob-hi': colour.hi,
        '--rs-knob-lo': colour.lo,
        '--rs-knob-pointer': colour.pointer,
      } as CSSProperties}
      className={`rs-pad rs-pad--${variant} ${isPlaying ? 'rs-pad--playing' : ''}${
        isLoading ? ' rs-pad--loading' : ''
      }`}
      onClick={() => onToggle(track)}
      aria-pressed={isPlaying}
      title={isLoading ? `Loading ${track.label}…` : isPlaying ? `Stop ${track.label}` : `Play ${track.label}`}
    >
      <span className="rs-pad__face">
        {photoUrl ? (
          <img className="rs-pad__photo" src={photoUrl} alt="" />
        ) : (
          <span className="rs-pad__initial">{track.initial}</span>
        )}
        {variant === 'disc' && (
          <span className="rs-pad__kind" aria-hidden="true">
            ♪
          </span>
        )}
        {/* A pad that lights up as "playing" before its audio exists is the
            whole of "the button is delayed": the press registers, the picture
            says it started, and the room hears nothing. While a track is still
            loading the pad says so instead. */}
        <span className="rs-pad__state" aria-hidden="true">
          {isLoading ? (
            <span className="rs-pad__spinner" />
          ) : isPlaying ? (
            <span className="rs-pad__eq">
              <i />
              <i />
              <i />
            </span>
          ) : (
            <Icon name="play" size={16} />
          )}
        </span>
      </span>
      <span className="rs-pad__label">{track.label}</span>
      {track.sublabel && <span className="rs-pad__sub">{track.sublabel}</span>}
      {/* Said on the pad, because the operator should never be surprised on
          the night by music they don't remember choosing. */}
      {isFallback && <span className="rs-pad__sub rs-pad__sub--auto">From your library</span>}
      {track.surprise && <span className="rs-surprise">Surprise</span>}
    </button>
  );
}

export function RunShow({
  showName,
  viewToken,
  viewerKey,
  onViewerKey,
  schedule,
  performers = [],
  djSongs = [],
  libraryCount = 0,
  musicLibrary = [],
  remoteKey,
  session,
  onStart,
  onFinish,
  onClose,
}: RunShowProps) {
  const { confirm, confirmDialog, confirmOpen } = useConfirm();
  // Co-producer view: the board plays here and never drives the room.
  const reviewing = useReview().active;
  const dialogRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const root = dialogRef.current;
    root?.focus();
    function containFocus(event: KeyboardEvent) {
      if (event.key !== 'Tab' || !root) return;
      // Confirmations own focus while open; keep Tab inside the top dialog.
      // Looked up on the document: the confirmation is portalled to the body,
      // outside this root, and searching the root found nothing and threw a
      // keyboard operator out of "End the show?" onto the board behind it.
      const dialogs = document.querySelectorAll<HTMLElement>('[role="dialog"][aria-modal="true"]');
      const scope = dialogs[dialogs.length - 1] ?? root;
      const controls = [...scope.querySelectorAll<HTMLElement>(
        'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])',
      )].filter((el) => el.getClientRects().length > 0 && !el.closest('[inert]'));
      const first = controls[0];
      const last = controls[controls.length - 1];
      if (!first) { event.preventDefault(); scope.focus(); return; }
      const active = document.activeElement;
      if (!scope.contains(active) || active === scope || (event.shiftKey ? active === first : active === last)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      }
    }
    document.addEventListener('keydown', containFocus, true);
    return () => {
      document.removeEventListener('keydown', containFocus, true);
      if (previous?.isConnected) previous.focus();
    };
  }, []);
  const [idx, setIdx] = useState(0);
  const [running, setRunning] = useState(false);
  const [elapsed, setElapsed] = useState(0); // within current cue
  const [showElapsed, setShowElapsed] = useState(0); // whole show, real wall time
  // Where the two clocks were started from, in wall time, while running. The
  // seconds on screen are read off these rather than counted in ticks: a
  // phone that takes a call or is put in a pocket stops running timers, and
  // every tick it missed was a second the show lost. Read on every tick and
  // again the moment the page is visible, so time away is accounted for —
  // including cues that ran out while it was away (see the auto-advance).
  const cueStartedAtRef = useRef<number | null>(null);
  const showStartedAtRef = useRef<number | null>(null);
  // Exactly how far each clock had run when it was paused, to resume from.
  // The seconds in state are floored on the last tick, and resuming from them
  // lost whatever had passed since — up to a second off both clocks at every
  // pause. Cleared wherever a clock is put back to zero.
  const pausedCueMsRef = useRef<number | null>(null);
  const pausedShowMsRef = useRef<number | null>(null);
  // Bumped when the cue clock is put back to zero without the cue changing,
  // so the audience's clock is told; it otherwise counts on from the old value.
  const [cueResets, setCueResets] = useState(0);
  const [adjust, setAdjust] = useState<Record<number, number>>({});
  const [muted, setMuted] = useState(false);
  // The button whose track is playing right now — the board's only audio state.
  // It is deliberately independent of `idx`: the clock and the sound are two
  // separate instruments and neither one drives the other.
  const [playingKey, setPlayingKey] = useState<string | null>(null);
  // Keep the chosen song after Stop. The timer can move independently; the
  // clicker must still restart the song the operator selected on the board.
  const [fallbackDraw] = useState(Math.random);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  // The pad that has been pressed but whose audio is still being fetched and
  // decoded. Kept apart from playingKey so the board can show "coming" rather
  // than claiming it is already playing.
  const [loadingKey, setLoadingKey] = useState<string | null>(null);
  // A press that couldn't produce sound. Silence is the one thing an operator
  // can't diagnose mid-show, so a track that fails to load says why.
  const [audioError, setAudioError] = useState<string | null>(null);
  // How the board fades. Loaded once — the setting outlives the show, so it's
  // read from storage rather than passed in.
  const [fade, setFade] = useState<FadeSettings>(loadFadeSettings);
  // How many tracks are decoded and will start on the press with no wait.
  const [readyCount, setReadyCount] = useState(0);
  // Whether the up-front decode is still working through the board. Once it
  // has finished, a count short of the total is the memory budget, not a
  // stall, and the line under the pads must not say "Loading".
  const [preloading, setPreloading] = useState(false);
  // Publishing the board's audio to the viewer, so the machine wired to the PA
  // plays the walk-ons instead of this device. Off unless the operator asks:
  // it re-uploads every track, and it makes the show's music readable by
  // anyone holding the viewer link.
  const [viewerAudio, setViewerAudio] = useState<ViewerTrack[] | null>(null);
  // 'full': nothing went because the account's storage for links is used up.
  const [publishState, setPublishState] = useState<'idle' | 'publishing' | 'error' | 'full'>('idle');
  const [publishDone, setPublishDone] = useState(0);
  // Files to send, for the progress count — one per song, not one per pad.
  const [publishTotal, setPublishTotal] = useState(0);
  // A publish that went out without some of the board, in pads: those whose
  // file failed to send, and those past what one viewer link holds. Those
  // pads play on this device only.
  const [publishShort, setPublishShort] = useState<{ failed: number; skipped: number; full: boolean } | null>(null);
  // The room's state itself was refused because the account's links are full:
  // a viewer link that never went up, so the room's page shows nothing.
  const [liveFull, setLiveFull] = useState(false);
  const notifiedStartRef = useRef(false); // whether onStart has fired this session
  // The fade audition — see auditionFade(). Held in a ref so any press can call
  // the test off before its scheduled stop lands on somebody else's track.
  const [auditioning, setAuditioning] = useState(false);
  const auditionTimer = useRef<number | null>(null);

  // Nobody walks on to silence. Anyone without music of their own gets a
  // library track — the same one every time, so what you saw when you built
  // the running order is what comes out of the PA.
  const billWithMusic = useMemo(
    () => withFallbackWalkOns(performers, musicLibrary),
    [performers, musicLibrary],
  );
  // Keyed by what the fallback would actually play, not by who was missing a
  // walk-on. A cue upload beats the stored walk-on on the board, so a performer
  // with no walk-on of their own but music uploaded against their cue gets that
  // upload — and labelling it "From your library" would tell the operator the
  // app chose music they picked themselves. The label has to follow the audio.
  const fallbackSrc = useMemo(() => {
    const byPerformer = new Map<string, string>();
    for (const a of assignFallbackWalkOns(performers, musicLibrary)) {
      byPerformer.set(a.performerId, a.track.music);
    }
    return byPerformer;
  }, [performers, musicLibrary]);

  const board = useMemo(
    () => buildSoundboard(schedule, billWithMusic, djSongs),
    [schedule, billWithMusic, djSongs],
  );
  const playingTrack = useMemo(() => {
    if (!playingKey) return null;
    return (
      [...board.performers, ...board.cues, ...board.dj].find((t) => t.key === playingKey) ?? null
    );
  }, [board, playingKey]);

  const base = useMemo(() => baseDurations(schedule), [schedule]);
  const effDurations = useMemo(
    () => base.map((d, i) => Math.max(MIN_CUE_SECONDS, d + (adjust[i] ?? 0))),
    [base, adjust],
  );
  const offsets = useMemo(() => {
    const arr: number[] = [];
    let acc = 0;
    for (const d of effDurations) {
      arr.push(acc);
      acc += d;
    }
    return arr;
  }, [effDurations]);

  const current = schedule[idx];
  const next = schedule[idx + 1];
  const totalSec = effDurations[idx] ?? DEFAULT_CUE_SECONDS;
  const remaining = totalSec - elapsed;
  const isOver = remaining < 0;
  const pct = Math.max(0, Math.min(100, (elapsed / totalSec) * 100));
  const isLast = idx >= schedule.length - 1;
  const started = running || showElapsed > 0 || idx > 0;

  // Drift = real time used vs. where the plan says we should be. Recomputed from
  // current position so Prev / Jump / Reset stay consistent. Capping elapsed at
  // the allocation means an over-running cue reads as Behind.
  const drift = showElapsed - (offsets[idx] ?? 0) - Math.min(elapsed, totalSec);
  const status: 'On Time' | 'Behind' | 'Ahead' =
    drift > DRIFT_TOLERANCE ? 'Behind' : drift < -DRIFT_TOLERANCE ? 'Ahead' : 'On Time';

  const onStagePerformer = useMemo(
    () => resolveCuePerformer(current, performers),
    [current, performers],
  );
  const onStageName = cuePerformerName(current, performers);
  const nextName = cuePerformerName(next, performers);

  // ── Timer ────────────────────────────────────────────────────────────────
  // Start / pause moves the clock and nothing else. No track is started,
  // stopped, or faded from here.
  function notifyStart() {
    if (notifiedStartRef.current) return;
    notifiedStartRef.current = true;
    onStart?.();
  }

  function toggleRunning() {
    // A tap is a user gesture — the cheapest place to unlock the AudioContext
    // so the first soundboard press is instant.
    audioEngine.init();
    if (!running) notifyStart();
    setRunning((r) => !r);
  }

  // Read the clocks while running: on a timer, and whenever the page comes
  // back into view, since the timer will not have run while it was hidden.
  useEffect(() => {
    if (!running) {
      const at = Date.now();
      if (cueStartedAtRef.current != null) pausedCueMsRef.current = at - cueStartedAtRef.current;
      if (showStartedAtRef.current != null) pausedShowMsRef.current = at - showStartedAtRef.current;
      cueStartedAtRef.current = null;
      showStartedAtRef.current = null;
      return;
    }
    const now = Date.now();
    cueStartedAtRef.current = now - (pausedCueMsRef.current ?? elapsed * 1000);
    showStartedAtRef.current = now - (pausedShowMsRef.current ?? showElapsed * 1000);
    pausedCueMsRef.current = null;
    pausedShowMsRef.current = null;
    function read() {
      const at = Date.now();
      if (cueStartedAtRef.current != null) setElapsed(Math.floor((at - cueStartedAtRef.current) / 1000));
      if (showStartedAtRef.current != null) setShowElapsed(Math.floor((at - showStartedAtRef.current) / 1000));
    }
    const t = window.setInterval(read, 1000);
    function onVisible() {
      if (document.visibilityState === 'visible') read();
    }
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(t);
      document.removeEventListener('visibilitychange', onVisible);
    };
    // The elapsed values are the point to resume from; they only need reading
    // when the clock starts, not on every second it then produces.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running]);

  /** Put the cue clock back to zero, from now if it is running. */
  function rewindCue() {
    if (cueStartedAtRef.current != null) cueStartedAtRef.current = Date.now();
    pausedCueMsRef.current = null;
    setElapsed(0);
  }

  // What the cue clock was last seen counting toward while the cue still had
  // time left — see advanceCueClock.
  const countingRef = useRef<CueCount | null>(null);

  // Auto-advance to the next cue when this segment's timer reaches zero. The
  // next cue's clock starts where this one was due to end — see carryCueClock
  // — and if that is already past the next cue too, the effect runs again on
  // the new cue and moves on again. A cue whose length was cut below the time
  // it had already run moves on from now instead: see advanceCueClock.
  useEffect(() => {
    if (!running) return;
    if (isLast) {
      countingRef.current = null;
      return;
    }
    if (elapsed < totalSec) {
      countingRef.current = { idx, totalSec };
      return;
    }
    setIdx((i) => Math.min(schedule.length - 1, i + 1));
    if (cueStartedAtRef.current == null) {
      setElapsed(0);
      return;
    }
    const next = advanceCueClock(countingRef.current, idx, totalSec, cueStartedAtRef.current, Date.now());
    cueStartedAtRef.current = next.cueStartedAt;
    setElapsed(next.elapsed);
    // The next cue has been counting toward its own length since the moment
    // its clock starts, carried or not, so time it is carried past is time
    // that really went by.
    countingRef.current = { idx: idx + 1, totalSec: effDurations[idx + 1] ?? DEFAULT_CUE_SECONDS };
  }, [running, elapsed, totalSec, isLast, schedule.length, idx, effDurations]);

  function goTo(target: number) {
    const t = Math.max(0, Math.min(schedule.length - 1, target));
    setIdx(t);
    rewindCue();
    if (t === idx) setCueResets((n) => n + 1);
  }
  function goNext() {
    if (!isLast) goTo(idx + 1);
  }
  function goPrev() {
    if (idx > 0) goTo(idx - 1);
  }
  function resetCueTimer() {
    rewindCue();
    setCueResets((n) => n + 1);
  }
  function adjustTime(delta: number) {
    setAdjust((a) => ({ ...a, [idx]: nudgeAdjustment(a[idx] ?? 0, base[idx] ?? DEFAULT_CUE_SECONDS, delta) }));
  }

  async function restartShow() {
    // The board's own clock: nothing in the account changes, so co-producer
    // view asks the same question.
    const ok = await confirm(localConfirm({
      title: 'Restart from the top?',
      message:
        'The clock goes back to cue one and any time you added or took off is cleared. ' +
        'The running order itself is untouched.',
      confirmLabel: 'Restart',
      danger: false,
    }));
    if (!ok) return;
    setIdx(0);
    // Both clocks from now, whether or not the show was already running —
    // a running clock keeps its start, and would have counted the old show.
    const now = Date.now();
    if (cueStartedAtRef.current != null) cueStartedAtRef.current = now;
    if (showStartedAtRef.current != null) showStartedAtRef.current = now;
    pausedCueMsRef.current = null;
    pausedShowMsRef.current = null;
    setElapsed(0);
    setShowElapsed(0);
    setCueResets((n) => n + 1);
    setAdjust({});
    audioEngine.init();
    setRunning(true);
    notifyStart();
  }

  /**
   * Close the board, asking first once the show is under way.
   *
   * Closing ends the night for the room — its screen goes to "ended" — and
   * stops the audio, and the clocks and every minute added or taken off live
   * only here, so reopening starts again at cue one. Finish show and Restart
   * ask before doing less than that. Escape and the X did not: one keypress
   * out of habit, or a presentation clicker's slideshow button, threw the
   * whole show away mid-set.
   */
  async function requestClose() {
    if (started || playingKey !== null) {
      const ok = await confirm(localConfirm({
        title: 'Leave Run Show?',
        message:
          'The audio stops, the room screen shows the show as ended, and the board starts again ' +
          'from cue one with any time you added or took off cleared. The show is not marked completed.',
        confirmLabel: 'Leave',
        danger: false,
      }));
      if (!ok) return;
    }
    onClose();
  }

  // The phone's Back is the X: it asks first once the show is under way. A
  // confirmation that is already up sits above this and takes the Back itself.
  useSystemBack(true, () => { void requestClose(); }, BACK_LEVEL.overlay);

  async function finishShow() {
    const ok = await confirm({
      title: 'End the show?',
      message:
        'The audio fades out and the show is marked completed. Your running order, lineup ' +
        'and timings are kept.',
      confirmLabel: 'End show',
      danger: false,
    });
    if (!ok) return;
    audioEngine.stop({ fadeMs: fade.fadeOutMs });
    onFinish?.();
    onClose();
  }

  // ── Soundboard ───────────────────────────────────────────────────────────
  // Every track on the board is decoded up front. A walk-on that has to fetch
  // and decode on the press lands a half-second late, which on stage is the
  // difference between a cue and a mistake.
  //
  // A few at a time rather than one after another: these are whole songs out of
  // the encrypted media store, and strictly sequential meant the last button on
  // a big lineup wasn't ready for a long while after the screen opened. Not all
  // at once either — that stalls the first track, which is the one most likely
  // to be pressed first.
  useEffect(() => {
    audioEngine.init();
    const sources = soundboardSources(board);
    // Songs previewed before the board opened, and pads an edit has taken off
    // it, would otherwise hold the room these need — see retainOnly.
    audioEngine.retainOnly(sources);
    let cancelled = false;
    // Counted from the engine rather than incremented: re-opening the board, or
    // an edit to the running order mid-show, re-runs this effect over tracks
    // that are already decoded, and a counter would tick past the total.
    const recount = () => setReadyCount(sources.filter((s) => audioEngine.isReady(s)).length);
    recount();
    const queue = [...sources];
    setPreloading(queue.length > 0);
    const worker = async () => {
      while (!cancelled) {
        const src = queue.shift();
        if (!src) return;
        await audioEngine.preload(src).catch(() => {});
        if (!cancelled) recount();
      }
    };
    void Promise.all(Array.from({ length: PRELOAD_CONCURRENCY }, worker)).then(() => {
      if (!cancelled) setPreloading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [board]);

  // Press to start, press again to stop. Pressing a different button hands
  // over: the outgoing track fades as the new one rises. Both fades are the
  // operator's setting — see the Fade control in the board header.
  /**
   * Cancel a fade audition that's still counting down to its own stop.
   *
   * Every path that starts or stops audio calls this first. Without it the
   * test's scheduled stop would land a second later on whatever the operator
   * pressed in the meantime — a walk-on cut off by a test they'd already
   * forgotten about is the worst possible way to learn what this button does.
   */
  function cancelAudition() {
    if (auditionTimer.current !== null) {
      window.clearTimeout(auditionTimer.current);
      auditionTimer.current = null;
    }
    setAuditioning(false);
  }

  /**
   * Play a real track with the current fade, then stop it with the current
   * fade, so "is the fade working?" is a question the room can answer before
   * doors rather than during the show. Uses the first pad on the board — a
   * synthetic tone would prove the engine works and nothing about the mix.
   */
  function auditionFade() {
    if (auditioning) {
      stopAll();
      return;
    }
    const track = board.performers[0] ?? board.cues[0] ?? board.dj[0];
    if (!track) return;
    cancelAudition();
    setAudioError(null);
    setPlayingKey(track.key);
    setAuditioning(true);
    audioEngine
      .play(track.src, { fadeInMs: fade.fadeInMs, fadeOutMs: fade.fadeOutMs, offsetSec: trimSlice(track).offsetSec })
      .then((result) => {
        if (result === 'started' || result === 'superseded') return;
        cancelAudition();
        setPlayingKey((k) => (k === track.key ? null : k));
        setAudioError(`${track.label} — ${FAILURE_MESSAGE[result] ?? "it didn't play."}`);
      })
      .catch(() => cancelAudition());
    // Hold at full for a beat once the ramp is done, so the two ends of the
    // fade are heard as two separate things rather than one wobble.
    auditionTimer.current = window.setTimeout(() => {
      auditionTimer.current = null;
      setAuditioning(false);
      audioEngine.stop({ fadeMs: fade.fadeOutMs });
      setPlayingKey((k) => (k === track.key ? null : k));
    }, fade.fadeInMs + AUDITION_HOLD_MS);
  }

  function toggleTrack(track: SoundboardTrack) {
    cancelAudition();
    setSelectedKey(track.key);
    if (playingKey === track.key) {
      audioEngine.stop({ fadeMs: fade.fadeOutMs });
      setPlayingKey(null);
      setLoadingKey(null);
      return;
    }
    setPlayingKey(track.key);
    // Decoded tracks start on the press; only an undecoded one has to wait,
    // and only that one should show the wait.
    setLoadingKey(audioEngine.isReady(track.src) ? null : track.key);
    setAudioError(null);
    // A pad the viewer screen was sent plays there from its own copy, and the
    // press has already told it to. Asked now, at the press.
    const inRoom = !!viewerAudio?.some((t) => t.key === track.key);
    // Only report if this button is still the lit one — being superseded by a
    // later press is normal and must not raise an error.
    const failed = (reason: string) => {
      setLoadingKey((k) => (k === track.key ? null : k));
      setPlayingKey((k) => {
        if (k !== track.key) return k;
        // This device failing to load or decode its copy says nothing about
        // the room's. Letting the pad go would have published silence, and
        // the PA faded the walk-on out a second after it began. The pad stays
        // lit, so pressing it or Stop music still stops the room.
        if (inRoom) {
          setAudioError(`${track.label} is playing on the viewer screen only — this device couldn't play it.`);
          return k;
        }
        const why = FAILURE_MESSAGE[reason] ?? "it didn't play.";
        setAudioError(`${track.label} — ${why}`);
        return null;
      });
    };
    audioEngine
      .play(track.src, {
        fadeInMs: fade.fadeInMs,
        fadeOutMs: fade.fadeOutMs,
        // The one trim rule, shared with the viewer screen so the room hears
        // the same cut this device does.
        ...trimSlice(track),
        onEnded: () => setPlayingKey((k) => (k === track.key ? null : k)),
      })
      .then((result) => {
        setLoadingKey((k) => (k === track.key ? null : k));
        if (result !== 'started' && result !== 'superseded') failed(result);
      })
      .catch(() => failed('media-unavailable'));
  }

  function stopAll() {
    cancelAudition();
    audioEngine.stop({ fadeMs: fade.fadeOutMs });
    setPlayingKey(null);
    setLoadingKey(null);
    setAudioError(null);
  }

  const selectedTrack = [...board.performers, ...board.cues, ...board.dj]
    .find((track) => track.key === selectedKey);
  const cuePerformer = resolveCuePerformer(current, billWithMusic);
  const assignedTrack = board.cues.find((track) => track.key === `cue:${current?.id}`)
    ?? board.performers.find((track) => track.key === `performer:${cuePerformer?.id}`);
  const fallbackTrack = randomMusic(
    [...board.performers, ...board.cues, ...board.dj], fallbackDraw,
    (src) => audioEngine.isReady(src),
  );
  const musicTarget = selectedTrack
    ?? assignedTrack
    ?? fallbackTrack;

  const displayTrack = playingTrack ?? musicTarget;

  function toggleMusic() {
    if (playingKey || loadingKey) {
      stopAll();
      return;
    }
    if (musicTarget) toggleTrack(musicTarget);
    else setAudioError('No playable audio is available. Upload a song to the Music library or this show.');
  }

  // ── Viewer audio ─────────────────────────────────────────────────────────
  // Re-encrypt every board track under this show's viewer key and upload it,
  // so the viewer can play on cue. Sequential on purpose: these are whole
  // songs, and saturating the uplink before a show helps nobody.
  async function publishViewerAudio() {
    const creds = getMediaCredentials();
    if (!viewToken || !creds) {
      setPublishState('error');
      return;
    }
    const key = ensureViewerKey(viewToken, viewerKey);
    // Onto the show at once, so the next device to publish and the next link
    // copied use this same key rather than making one of their own.
    if (key !== viewerKey) onViewerKey?.(key);
    // Each file once, and no more than the link holds — see planViewerUploads.
    const { uploads, skipped } = planViewerUploads([...board.performers, ...board.cues, ...board.dj]);
    setPublishState('publishing');
    setPublishDone(0);
    setPublishTotal(uploads.length);
    setPublishShort(null);
    // Files an earlier publish left behind count against the link's limit,
    // and a pad that has since come off the board would hold its place for
    // good. Nothing is playing from them: this only runs while sharing is off.
    await unpublishAll(viewToken, creds).catch(() => {});
    const published: ViewerTrack[] = [];
    let failed = 0;
    let full = false;
    for (const upload of uploads) {
      // Once the account's storage for links is used up, every file after
      // would be refused the same way; sending them only costs the uplink.
      if (full) {
        failed += upload.pads.length;
        continue;
      }
      let total: number;
      try {
        total = await publishTrack(viewToken, key, upload.src, upload.mediaId, creds);
      } catch (err) {
        // One file that will not go — a dropped connection, a track missing
        // from the store — used to throw away every walk-on already sent.
        failed += upload.pads.length;
        full = isLinkStorageFull(err);
        continue;
      }
      // The trim travels with each pad: the viewer plays the same slice this
      // board would, not the whole file from the top.
      for (const track of upload.pads) {
        published.push({
          key: track.key,
          mediaId: upload.mediaId,
          total,
          startSec: track.startSec || undefined,
          endSec: track.endSec || undefined,
        });
      }
      setPublishDone((n) => n + 1);
    }
    if (published.length === 0) {
      setPublishState(full ? 'full' : 'error');
      return;
    }
    setViewerAudio(published);
    setPublishState('idle');
    if (failed > 0 || skipped.length > 0) setPublishShort({ failed, skipped: skipped.length, full });
  }

  async function stopViewerAudio() {
    setViewerAudio(null);
    setPublishState('idle');
    setPublishShort(null);
    const creds = getMediaCredentials();
    if (viewToken && creds) await unpublishAll(viewToken, creds).catch(() => {});
  }

  // Persist whenever the operator moves a slider or picks a preset. Applies to
  // the next press — a fade already scheduled on a running track is left alone.
  function updateFade(next: Partial<FadeSettings>) {
    setFade((f) => {
      const merged = { ...f, ...next };
      saveFadeSettings(merged);
      return merged;
    });
  }

  function toggleMute() {
    setMuted((m) => !m);
  }

  // Keep mute state in sync with the engine.
  useEffect(() => {
    audioEngine.setMuted(muted);
  }, [muted]);

  // Stop on unmount — including an audition still waiting to fade itself out —
  // and let the decoded tracks go. A bill's worth of PCM is hundreds of
  // megabytes, and kept past the show it was the memory the next show in the
  // same session started from. The engine makes a fresh context on the next
  // open and unlocks it on the first press.
  useEffect(
    () => () => {
      if (auditionTimer.current !== null) window.clearTimeout(auditionTimer.current);
      audioEngine.dispose();
    },
    [],
  );

  // ── Live viewer publishing ───────────────────────────────────────────────
  // Surprise guests the room has already watched walk on. Kept for the rest of
  // the session: stepping back through the order after their set does not make
  // them a secret again, it would only have the screen contradict the room.
  const revealedRef = useRef<Set<string>>(new Set());

  // Which board this is, named in everything it sends the room — see
  // boardHoldsRoom.
  const [boardId] = useState(generateId);
  // Whether this board is running the room. A board opened on a second
  // device — the producer's phone, to glance at the clock while the laptop
  // runs the show — used to publish the moment it opened: cue one, idle, and
  // silence, over the act on stage and the walk-on on the PA. It takes the
  // room once the operator runs the show from it (Start, Next, a cue picked
  // from the running order, sending its audio to the viewer), or when, as it
  // opens, no other board holds the room. Once taken it stays taken: stepping
  // back to cue one before doors still has to reach the room.
  const tookRoomRef = useRef(false);
  const [roomFree, setRoomFree] = useState(false);
  useEffect(() => {
    if (!viewToken || !session) return;
    let cancelled = false;
    // Unreachable means unknown, and the board waits for the operator: the
    // first press reaches the room either way.
    fetchLiveView(viewToken).then((current) => {
      if (cancelled || boardHoldsRoom(current, Date.now(), livePublisher(viewToken).last())) return;
      setRoomFree(true);
    }, () => {});
    return () => {
      cancelled = true;
    };
    // Asked once, as the board opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Publish the live state when something meaningful changes. The viewer
  // interpolates the remaining seconds between updates from lastUpdateMs, so we
  // don't need to write on every tick. The viewer link itself is configured in
  // the show detail page (Viewer link button); we just write to its token here.
  useEffect(() => {
    for (const id of guestsOnStageBy(schedule, performers, idx, running || showElapsed > 0)) {
      revealedRef.current.add(id);
    }
    if (!viewToken) return;
    if (started || viewerAudio || roomFree) tookRoomRef.current = true;
    if (!tookRoomRef.current) return;
    const liveStatus: LiveViewPayload['status'] =
      running ? 'running' : showElapsed > 0 || idx > 0 ? 'paused' : 'idle';
    // Through publicCue, not the names the board shows: the payload is public,
    // and a surprise guest still waiting in the wings must not be in it.
    const upNext = publicCue(next, performers, revealedRef.current);
    const payload: LiveViewPayload = {
      showName,
      status: liveStatus,
      theme: loadColorScheme(),
      segment: publicCue(current, performers, revealedRef.current),
      next: { name: upNext.name, description: upNext.description, surprise: upNext.surprise },
      totalSec,
      remainingAtLastUpdate: totalSec - elapsed,
      lastUpdateMs: Date.now(),
      board: boardId,
      ...(viewerAudio ? { audio: viewerAudio } : {}),
      // Sent whether or not the viewer is carrying the sound. Turning the
      // sharing off mid-song used to drop the instruction altogether, and a
      // screen still playing a walk-on was never told to stop. A pad the
      // viewer was never sent plays on this device alone, and the screen
      // falls silent rather than carrying on with the previous song.
      playback: {
        key: viewerAudio?.some((t) => t.key === playingKey) ? playingKey : null,
        atMs: Date.now(),
        fadeInMs: fade.fadeInMs,
        fadeOutMs: fade.fadeOutMs,
      },
    };
    // Sent until it lands — see createLivePublisher. A lost cue change or a
    // lost stop otherwise stayed lost until the operator touched something.
    if (session) livePublisher(viewToken).publish(payload, session);
    // playingKey is in the deps on purpose: when the viewer is carrying the
    // sound, a press has to reach it immediately rather than waiting for the
    // next cue change. cueResets likewise: a cue put back to zero changes
    // none of the others, and the room's clock would count on from before.
    // roomFree is how a board that opens onto a free room puts its first cue
    // up without waiting for a press.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewToken, idx, running, totalSec, showName, playingKey, viewerAudio, cueResets, roomFree]);

  useEffect(() => {
    if (!viewToken) return;
    return livePublisher(viewToken).subscribe((refusal) => setLiveFull(isLinkStorageFull(refusal)));
  }, [viewToken]);

  // What the room is shown once the board closes. The close effect below runs
  // its cleanup once, with whatever it closed over on the first render — read
  // from there, the "final" cue of every show was cue one. So the latest cue is
  // kept here, refreshed after every render, and the cleanup reads it instead.
  const finalSegmentRef = useRef<Pick<LiveViewPayload, 'segment' | 'totalSec'>>({ segment: {}, totalSec });
  // The fade the closing silence goes out on, for the same reason.
  const finalFadeOutRef = useRef(fade.fadeOutMs);
  useEffect(() => {
    finalSegmentRef.current = {
      segment: publicCue(current, performers, revealedRef.current),
      totalSec,
    };
    finalFadeOutRef.current = fade.fadeOutMs;
  });

  // On Run Show close, mark the live view ended so viewers see the final state.
  // Silence goes with it: closing the board, or finishing the show, stops this
  // device's audio, and the screen wired to the PA has to stop with it. Only
  // from a board that took the room, though, and only while the room is still
  // this board's: a board closed on a second device, or on the one the show
  // moved off, ended the night under the device still running it.
  useEffect(() => () => {
    if (!viewToken || !tookRoomRef.current) return;
    const payload: LiveViewPayload = {
      showName,
      status: 'ended',
      theme: loadColorScheme(),
      ...finalSegmentRef.current,
      next: {},
      remainingAtLastUpdate: 0,
      lastUpdateMs: Date.now(),
      board: boardId,
      playback: { key: null, atMs: Date.now(), fadeInMs: 0, fadeOutMs: finalFadeOutRef.current },
    };
    // The publisher outlives the board, so a closing state that does not
    // land at once is still sent after the screen has gone — asking first,
    // each time, whether the room is still showing this board.
    const stillOurs = () => fetchLiveView(viewToken).then((current) => current?.board === boardId);
    if (session) livePublisher(viewToken).publish(payload, session, stillOurs);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);


  // Hold the screen awake while the show runs — see holdScreenAwake.
  useEffect(() => holdScreenAwake(navigator, document), []);

  /**
   * Real fullscreen, not just a full-viewport layout.
   *
   * A stage remote types into whatever the computer is looking at, so the one
   * way it fails is something else taking focus — the browser's own tabs and
   * address bar, another window, a stray click on the desktop. Fullscreen
   * removes all of those from reach for the length of the show, which is a
   * better answer than asking the operator to be careful from thirty feet
   * away.
   */
  const [isFullscreen, setIsFullscreen] = useState(false);
  // Whether this board is what put the page into fullscreen.
  const enteredFullscreenRef = useRef(false);
  useEffect(() => {
    const sync = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', sync);
    sync();
    return () => document.removeEventListener('fullscreenchange', sync);
  }, []);

  // Fullscreen is for the length of the show. Left on once the board closed,
  // it took the show page and the rest of the app with it, browser chrome
  // hidden and nothing on screen to leave by — on a tablet, no way out but
  // the browser's own gesture.
  useEffect(() => () => {
    if (enteredFullscreenRef.current && document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
    }
  }, []);

  async function toggleFullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else {
        await document.documentElement.requestFullscreen();
        enteredFullscreenRef.current = true;
      }
    } catch {
      // Refused (an iframe without permission, or an unsupported browser).
      // The show runs the same either way.
    }
  }

  // Keyboard: the clock only. Space would otherwise re-fire whichever
  // soundboard button was last pressed — preventDefault keeps the press from
  // reaching it, so the spacebar always means "start / pause the timer".
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      // A confirmation is on screen and hasn't been answered. Every shortcut
      // below acts on the show behind it: Escape closed the whole Run Show out
      // from under the prompt, and the spacebar started the clock while
      // "restart from the top?" was still waiting for an answer.
      if (confirmOpen) return;
      const el = e.target as HTMLElement | null;
      // A fade slider is an <input>, but it isn't typing — and once the
      // operator has touched one it holds focus. Treating it as a text field
      // would mean the spacebar silently stopped starting and pausing the
      // show, which is the one key that has to work every time.
      const isSlider = el instanceof HTMLInputElement && el.type === 'range';
      const typing =
        !!el &&
        ((el.tagName === 'INPUT' && !isSlider) || el.tagName === 'TEXTAREA' || el.isContentEditable);
      if (typing) return;
      // No cues, no board on screen: nothing the keys reach can be seen. The
      // music key and the clicker started a random library song with no way
      // to stop it in view, and Space marked the show in progress and put a
      // running five-minute countdown on the room's screen for no segment.
      if (schedule.length === 0) {
        if (e.key === 'Escape') void requestClose();
        return;
      }
      // Handle music before the slider guard and timer shortcuts. A paired
      // button must neither adjust a focused slider nor also start the clock.
      if (e.key === 's' || e.key === 'S' || isRemotePress(e.key, remoteKey)) {
        e.preventDefault();
        if (!e.repeat) toggleMusic();
        return;
      }
      if (e.key === 'Escape') void requestClose();
      // A held key repeats, and these act on every keydown. Space held down
      // started and paused the clock thirty times a second and stopped
      // wherever the finger came off; a held arrow, or a pedal with a foot
      // resting on it, ran through the running order and marked every
      // surprise guest it passed as on stage. One press, one step.
      if (e.repeat && (e.key === ' ' || e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
        if (e.key === ' ') e.preventDefault();
        return;
      }
      if (e.key === ' ') {
        e.preventDefault();
        toggleRunning();
      }
      // Arrows belong to a focused slider — nudging a fade must never move the
      // running order.
      if (isSlider) return;
      if (e.key === 'ArrowRight') goNext();
      if (e.key === 'ArrowLeft') goPrev();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idx, running, isLast, started, confirmOpen, playingKey, loadingKey, selectedKey, current, board, billWithMusic, remoteKey, fade, readyCount, schedule.length]);

  const startLabel = running ? 'Pause' : started ? 'Resume' : 'Start';
  const djWithoutAudio = djSongs.filter((s) => !s.music).length;
  const hasBoard = board.performers.length > 0 || board.cues.length > 0 || board.dj.length > 0;
  // Distinct audio files — what gets decoded, so what the ready count counts.
  const trackCount = useMemo(() => soundboardSources(board).length, [board]);

  if (schedule.length === 0) {
    return (
      <div ref={dialogRef} tabIndex={-1} className="run-show" role="dialog" aria-modal="true" aria-label="Run show">
        <div className="run-show__bar">
          <span className="run-show__name">{showName}</span>
          <button className="run-show__close" data-tour="run-close" onClick={requestClose} aria-label="Close run show">
            <Icon name="x" size={18} />
          </button>
        </div>
        <GuideDock where="runshow" />
        <div className="run-show__empty">
          <div className="run-show__empty-title">No cues yet</div>
          <p>Add some schedule items first, then come back to run the show.</p>
        </div>
        {/* The X here asks first too, once the show is under way — the cues
            can be emptied from another device mid-show. Without the prompt
            on screen to answer, the board could not be closed at all. */}
        {confirmDialog}
      </div>
    );
  }

  return (
    <div ref={dialogRef} tabIndex={-1} className="run-show" role="dialog" aria-modal="true" aria-label="Run show">
      <div className="run-show__bar">
        <span className="run-show__name">{showName}</span>
        <div className="run-show__bar-actions">
          <button
            className="run-show__fullscreen"
            onClick={toggleFullscreen}
            title={isFullscreen
              ? 'Leave fullscreen'
              : 'Fill the screen, so nothing else can take focus from your remote'}
            aria-label={isFullscreen ? 'Leave fullscreen' : 'Enter fullscreen'}
          >
            <Icon name={isFullscreen ? 'x' : 'tv'} size={16} />
            <span>{isFullscreen ? 'Exit full' : 'Fullscreen'}</span>
          </button>

          <button className="run-show__restart" onClick={restartShow} title="Restart the timer from the top">
            Restart
          </button>
          <button className="run-show__finish" onClick={finishShow} title="End the show and mark it completed">
            Finish show
          </button>
          <button className="run-show__close" data-tour="run-close" onClick={requestClose} aria-label="Close run show">
            <Icon name="x" size={18} />
          </button>
        </div>
      </div>

      {/* The tour's card for the board's own steps: in the flow under the bar,
          inside this dialog and so inside its focus trap. Nothing renders
          unless the tour is on one of those steps. */}
      <GuideDock where="runshow" />

      <div className="run-show__scroll">
        {/* ── Soundboard ──────────────────────────────────────────────── */}
        <section className="rs-panel rs-board" data-tour="run-board">
          <div className="rs-board__head">
            <h2 className="rs-board__title">Soundboard</h2>
          </div>
          <div className="rs-music-card">
            <div className="rs-music-card__info">
              <span className="rs-music-card__status">{auditioning ? 'Testing fade' : loadingKey ? 'Loading' : playingKey ? 'Playing' : !selectedTrack && !assignedTrack && fallbackTrack ? (audioEngine.isReady(fallbackTrack.src) ? 'Random song ready' : 'Preparing random song') : 'Selected / stopped'}</span>
              <strong className="rs-music-card__track">{displayTrack?.sublabel || displayTrack?.label || 'No audio available'}</strong>
              {displayTrack?.sublabel && <span>{displayTrack.label}</span>}
              <span className="rs-music-card__remote">{remoteKey ? `Clicker: ${describeKey(remoteKey)} configured` : 'Music shortcut: S'}</span>
            </div>
            <div className="rs-board__actions">
              <button className={`rs-chip ${muted ? 'rs-chip--active' : ''}`} onClick={toggleMute}>
                {muted ? 'Unmute' : 'Mute'}
              </button>
              <button className="rs-music-card__play" onClick={toggleMusic} disabled={!musicTarget && !playingKey && !loadingKey}>
                <Icon name={playingKey || loadingKey ? 'stop' : 'play'} size={20} />
                {playingKey || loadingKey ? 'Stop music' : 'Play music'}
              </button>
            </div>
          </div>

          {/* Fade lives on the board, not behind a menu. It's a mix decision an
              operator makes between cues — reaching through a disclosure for it
              mid-show is the same as not having it. */}
          <div className="rs-fade">
            <div className="rs-fade__head">
              <span className="rs-fade__title">Fade</span>
              <div className="rs-fade__presets">
                {FADE_PRESETS.map((p) => (
                  <button
                    key={p.id}
                    className={`rs-chip ${matchesPreset(fade, p.fade) ? 'rs-chip--active' : ''}`}
                    onClick={() => updateFade(p.fade)}
                    title={p.hint}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
              {/* Not a fourth preset — it changes nothing, it just plays one.
                  Pushed to the end of the row so it doesn't read as one. */}
              <button
                className={`rs-chip rs-fade__hear ${auditioning ? 'rs-chip--active' : ''}`}
                onClick={auditionFade}
                disabled={!hasBoard}
                title={
                  hasBoard
                    ? 'Play a track with this fade, then fade it back out'
                    : 'Upload some audio first'
                }
              >
                {auditioning
                  ? <><Icon name="stop" size={14} />Stop test</>
                  : <><Icon name="play" size={14} />Hear it</>}
              </button>
            </div>
            {/* The sliders say "0.00s"; this says what that means. An operator
                who has set the in-fade to zero and heard no swell needs to be
                told it's off, not left deciding the feature is broken. */}
            <p className="rs-fade__summary">{describeFade(fade)}</p>
            {viewToken && reviewing && (
              <div className="rs-fade__viewer">
                <span className="rs-fade__viewer-note">
                  Only the owner's devices can send audio to the viewer screen.
                </span>
              </div>
            )}
            {viewToken && !reviewing && (
              <div className="rs-fade__viewer">
                <button
                  className={`rs-chip ${viewerAudio ? 'rs-chip--active' : ''}`}
                  onClick={viewerAudio ? stopViewerAudio : publishViewerAudio}
                  disabled={publishState === 'publishing' || !hasBoard}
                >
                  {publishState === 'publishing'
                    ? `Sending ${publishDone}/${publishTotal}…`
                    : viewerAudio
                      ? 'Playing on viewer screen'
                      : 'Play through viewer screen'}
                </button>
                <span className="rs-fade__viewer-note">
                  {publishState === 'error'
                    ? "Couldn't send the audio — check your connection and try again."
                    : publishState === 'full' || liveFull
                      ? LINK_STORAGE_FULL_MESSAGE
                      : viewerAudio && publishShort
                        ? describePublishShort(publishShort)
                        : viewerAudio
                          ? 'The viewer link plays the walk-ons. Anyone with that link can hear them.'
                          : 'Send this board to the viewer link, for the machine wired to the PA.'}
                </span>
              </div>
            )}

          </div>

          <div className="rs-board__now" aria-live="polite">
            {audioError ? (
              <span className="rs-board__now-text rs-board__now-text--error">{audioError}</span>
            ) : playingTrack ? (
              <>
                <span className="rs-board__now-dot" aria-hidden="true" />
                <span className="rs-board__now-text">
                  {loadingKey === playingTrack.key ? 'Loading: ' : 'Playing: '}
                  <strong>{playingTrack.label}</strong>
                  {playingTrack.sublabel ? ` · ${playingTrack.sublabel}` : ''}
                </span>
              </>
            ) : trackCount > 0 && readyCount < trackCount ? (
              // Until a track is decoded, its first press has to wait on the
              // download. Saying so beats an operator wondering why the one
              // button they tried was slow when the rest are instant. On a
              // big bill the count settles short of the total on purpose —
              // the rest would not fit in a phone's memory — and that is not
              // "loading", so the word goes once the decode has finished.
              <span className="rs-board__now-text">
                {preloading ? 'Loading tracks — ' : ''}
                {readyCount} of {trackCount} ready to play instantly; the rest load on the press.
              </span>
            ) : (
              <span className="rs-board__now-text">
                {selectedTrack
                  ? `Stopped: ${selectedTrack.sublabel || selectedTrack.label}. Press Play music or the clicker to restart.`
                  : musicTarget ? 'Press Play music or the clicker to start. A random song is ready when none is assigned.' : 'Upload a song to the Music library or this show to enable playback.'}
              </span>
            )}
          </div>

          {/* Faders left, pads right — the layout of the desk this stands in
              for, and the one an operator's hands already know. */}
          <div className="rs-console">
            <div className="rs-console__levels">
              <span className="rs-console__levels-title">Fade</span>
              <label className="rs-fader">
                <span className="rs-fader__value">{fmtFade(fade.fadeInMs)}</span>
                <span className="rs-fader__slot">
                  <input
                    className="rs-fade__slider"
                    type="range"
                    min={0}
                    max={MAX_FADE_IN_MS}
                    step={FADE_STEP_MS}
                    value={fade.fadeInMs}
                    onChange={(e) => updateFade({ fadeInMs: Number(e.target.value) })}
                  />
                </span>
                <span className="rs-fader__label">In</span>
              </label>
              <label className="rs-fader">
                <span className="rs-fader__value">{fmtFade(fade.fadeOutMs)}</span>
                <span className="rs-fader__slot">
                  <input
                    className="rs-fade__slider"
                    type="range"
                    min={0}
                    max={MAX_FADE_OUT_MS}
                    step={FADE_STEP_MS}
                    value={fade.fadeOutMs}
                    onChange={(e) => updateFade({ fadeOutMs: Number(e.target.value) })}
                  />
                </span>
                <span className="rs-fader__label">Out</span>
              </label>
            </div>

            <div className="rs-console__banks">
          {board.performers.length > 0 && (
            <div className="rs-bank">
              <div className="rs-bank__label">Performers</div>
              <div className="rs-bank__grid">
                {board.performers.map((t) => (
                  <TrackButton
                    key={t.key}
                    track={t}
                    variant="face"
                    isPlaying={playingKey === t.key}
                    isLoading={loadingKey === t.key}
                    isFallback={fallbackSrc.get(t.key.replace('performer:', '')) === t.src}
                    onToggle={toggleTrack}
                  />
                ))}
              </div>
            </div>
          )}

          {board.cues.length > 0 && (
            <div className="rs-bank rs-bank--cues">
              <div className="rs-bank__label">Show tracks</div>
              <div className="rs-bank__grid">
                {board.cues.map((t) => (
                  <TrackButton
                    key={t.key}
                    track={t}
                    variant="disc"
                    isPlaying={playingKey === t.key}
                    isLoading={loadingKey === t.key}
                    onToggle={toggleTrack}
                  />
                ))}
              </div>
            </div>
          )}

          {board.dj.length > 0 && (
            <div className="rs-bank rs-bank--dj">
              <div className="rs-bank__label">DJ</div>
              <div className="rs-bank__grid">
                {board.dj.map((t) => (
                  <TrackButton
                    key={t.key}
                    track={t}
                    variant="disc"
                    isPlaying={playingKey === t.key}
                    isLoading={loadingKey === t.key}
                    onToggle={toggleTrack}
                  />
                ))}
              </div>
            </div>
          )}

          {/* An empty board is the app telling the truth — a pad exists only
              where an audio file is actually attached. But "no audio uploaded"
              reads as a bug to someone who has spent an evening uploading
              tracks to the Music library, because a library track does nothing
              for a show until it's added to that show's DJ list. So the empty
              state says which of the two situations this is. */}
          {!hasBoard && (
            <p className="rs-board__empty">
              {libraryCount > 0 ? (
                <>
                  Nothing on the board yet — this show has no audio attached.
                  You have {libraryCount} track{libraryCount === 1 ? '' : 's'} in your Music
                  library and they're already in this show's DJ list, but a track only gets a
                  button here once it has an audio file on it. Walk-on music on a performer and
                  music on a cue get a button here too.
                </>
              ) : (
                <>
                  No audio uploaded yet. Add walk-on music to a performer, music to a cue, or
                  upload tracks in the DJ section, and each one gets a button here.
                </>
              )}
            </p>
          )}
          {djWithoutAudio > 0 && (
            <p className="rs-board__note">
              {djWithoutAudio} DJ {djWithoutAudio === 1 ? 'song has' : 'songs have'} no audio
              uploaded — upload the file in the DJ section to get a button.
            </p>
          )}
            </div>
          </div>
        </section>

        {/* ── Clock ───────────────────────────────────────────────────── */}
        <section className="rs-panel rs-clock" data-tour="run-clock" aria-label="Independent timer">
          {/* The clock's words for a screen reader. Next and Prev keep their
              labels and focus stays put, so without this a keyboard operator
              gets nothing back from a cue change; the digits are left out,
              since a region that changes every second never stops talking.
              The overrun is its own alert so it cuts in, once, when the
              digits go red. */}
          <span className="visually-hidden" role="status" aria-live="polite">
            Cue {idx + 1} of {schedule.length}: {current?.description || 'Untitled cue'}
            {onStageName ? ` — ${onStageName}` : ''}
            {isSurpriseGuest(onStagePerformer) ? ', surprise guest' : ''}. {status}.
          </span>
          {isOver && (
            <span className="visually-hidden" role="alert">This cue is over time.</span>
          )}
          <div className="rs-clock__head">
            <span className="rs-clock__pos">
              Cue {idx + 1} / {schedule.length}
            </span>
            <span className={`rs-clock__status rs-clock__status--${status.toLowerCase().replace(' ', '-')}`}>
              {status}
            </span>
            <span className="rs-clock__showtime">{fmtShowTime(showElapsed)} elapsed</span>
          </div>

          <div
            className={`rs-clock__time ${isOver ? 'rs-clock__time--over' : ''} ${
              !isOver && remaining <= WARNING_SECONDS ? 'rs-clock__time--warning' : ''
            }`}
          >
            {fmtCountdown(remaining)}
          </div>

          <div className="rs-clock__cue">
            <span className="rs-clock__cue-desc">{current?.description || 'Untitled cue'}</span>
            {onStageName && <span className="rs-clock__cue-who">{onStageName}</span>}
            {isSurpriseGuest(onStagePerformer) && <span className="rs-surprise">Surprise</span>}
          </div>
          <div className="rs-clock__range">
            {fmtOffset(offsets[idx] ?? 0)}–{fmtOffset((offsets[idx] ?? 0) + totalSec)}
            {next ? ` · Next: ${next.description || 'Untitled cue'}${nextName ? ` (${nextName})` : ''}` : ' · Last cue'}
          </div>

          <div className="rs-progress">
            <div
              className={`rs-progress__bar ${isOver ? 'rs-progress__bar--over' : ''}`}
              style={{ width: `${pct}%` }}
            />
          </div>

          {/* Transport — the only controls that touch the clock. */}
          <div className="rs-transport">
            <button className="rs-btn" onClick={goPrev} disabled={idx === 0} title="Previous cue">
              <Icon name="back-skip" size={18} />
              <span>Prev</span>
            </button>
            <button
              className={`rs-btn rs-btn--transport ${running ? 'rs-btn--pause' : 'rs-btn--start'}`}
              onClick={toggleRunning}
            >
              <Icon name={running ? 'pause' : 'play'} size={20} />
              <span>{startLabel} timer</span>
            </button>
            <button className="rs-btn" onClick={goNext} disabled={isLast} title="Next cue">
              <Icon name="skip" size={18} />
              <span>Next</span>
            </button>
          </div>
          <div className="rs-nudge">
            <button className="rs-chip" onClick={() => adjustTime(-STEP_SECONDS)}>−2 min</button>
            <button className="rs-chip" onClick={() => adjustTime(-FINE_STEP_SECONDS)}>−30s</button>
            <button className="rs-chip" onClick={() => adjustTime(FINE_STEP_SECONDS)}>+30s</button>
            <button className="rs-chip" onClick={() => adjustTime(STEP_SECONDS)}>+2 min</button>
            <button className="rs-chip" onClick={resetCueTimer}>Reset cue</button>
          </div>
          <p className="rs-clock__note">Timer changes do not control music.</p>
          <span className="rs-clock__total">Total {fmtOffset(effDurations.reduce((sum, duration) => sum + duration, 0))}</span>
        </section>

        {/* ── Lineup ──────────────────────────────────────────────────── */}
        <section className="rs-panel rs-lineup">
          <h2 className="rs-lineup__title">Running order</h2>
          <ol className="rs-lineup__list">
            {schedule.map((cue, i) => {
              const who = cuePerformerName(cue, performers);
              const surprise = isSurpriseGuest(resolveCuePerformer(cue, performers));
              return (
                <li key={cue.id}>
                  <button
                    className={`rs-lineup__row ${i === idx ? 'rs-lineup__row--current' : ''} ${
                      i < idx ? 'rs-lineup__row--done' : ''
                    }`}
                    onClick={() => goTo(i)}
                    title="Move the timer to this cue"
                  >
                    <span className="rs-lineup__num">{i + 1}</span>
                    <span className="rs-lineup__range">
                      {fmtOffset(offsets[i])}–{fmtOffset(offsets[i] + effDurations[i])}
                    </span>
                    <span className="rs-lineup__body">
                      <span className="rs-lineup__desc">{cue.description || 'Untitled cue'}</span>
                      {who && (
                        <span className="rs-lineup__who">
                          {who}
                          {surprise && <span className="rs-surprise">Surprise</span>}
                        </span>
                      )}
                    </span>
                    <span className="rs-lineup__len">{Math.max(1, Math.round(effDurations[i] / 60))}m</span>
                    {i === idx && <span className="rs-lineup__badge">Now</span>}
                  </button>
                </li>
              );
            })}
          </ol>
        </section>
      </div>
      {confirmDialog}
    </div>
  );
}
