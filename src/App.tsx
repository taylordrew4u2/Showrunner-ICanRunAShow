import { BrandMark } from './components/BrandMark';
import { recoverShowDraft } from './utils/recoverShowDraft';
import { showBaselineHashes, settingsBaselineHash, heldCopyLock, showSentHashes, settingsSentHashes, heldOverCurrentSettings } from './utils/secure-storage';
import { createPendingStore } from './utils/pendingStore';
import { watchStatusRail } from './utils/statusBand';
import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import type { Show, AppSettings, PotentialComic, MusicTrack, ProfileRequest, ScheduleTemplateItem, SectionKey } from './types';
import { DEFAULT_SETTINGS, MAX_DELETED_SHOW_IDS } from './types';
import { generateId } from './utils/id';
import { ServerNotConfiguredError, onCredentialRefused, type ApiError } from './utils/api';
import { applyUpdate, applyUpdateWhenIdle, isUpdateReady, onUpdateReady, registerAutoUpdateSafety } from './utils/appUpdate';
import { applyColorScheme, loadColorScheme, type ColorScheme } from './utils/theme';
import { vibrateTap } from './utils/haptics';
import { BACK_LEVEL, useSystemBack } from './utils/backStack';
import { getRolodexTerm } from './utils/terminology';
import { expandOriginFrom } from './utils/expandOrigin';
import { getComicProfilePatch, hostSocialEdits, reconcileRolodexProfiles, resolvePerformerComic, saveToRolodex, slotReassigned, syncShowsWithRolodex, withoutSampleMark, type RolodexSyncOptions } from './utils/rolodex';
import { normalizeComicSettings } from './utils/sharedComicSettings';
import { mergeSettingsEdit } from './utils/mergeSettingsEdit';
import { mergeShowEdit } from './utils/mergeShowEdit';
import { settleRecapProfit } from './utils/recapMoney';
import { bulkMailto } from './utils/social';
import { buildOverview, completePastShows, showsForPeriod, sortShows, type ShowPeriod } from './utils/showsOverview';
import { 
  loadEncryptedShows,
  reconcileWebsiteLineups,
  rebaseLoadedShows,
  countAsLoaded,
  saveEncryptedShows,
  loadEncryptedSettings,
  saveEncryptedSettings,
  exportUserData,
  createAccount,
  authenticateUser,
  healSettings,
  listSnapshots,
  loadShowsSnapshot,
  loadSettingsSnapshot,
  parkSettingsSnapshot,
  PayloadTooLargeError,
  type EncryptedShowRow,
  type Snapshot,
} from './utils/secure-storage';
import { makeTrashItem, restoreIntoList, MAX_TRASH_ITEMS } from './utils/trash';
import { stripLegacyShowMedia, stripLegacySettingsMedia } from './utils/stripMedia';
import { healShow } from './utils/showHealing';
import { initMediaStore, clearMediaStore } from './utils/mediaStore';
import {
  type SessionCredentials,
  credentialsFrom,
  hasStoredSession,
  loadSession,
  saveSession,
  clearSession,
  normalizeUsername,
  sameAccount,
} from './utils/session-vault';
import { Login } from './components/Login';
import { Onboarding } from './components/Onboarding';
import { Settings } from './components/Settings';
import { ChatGPTConnect } from './components/ChatGPTConnect';
import { PageHeader } from './components/PageHeader';
import { uploadMedia } from './utils/mediaStore';
import { dataUrlToFile } from './utils/media';
import { ProfilePage } from './components/ProfilePage';
import { RolodexRow } from './components/RolodexRow';
import { rolodexSummary } from './utils/rolodexDisplay';
import {
  createProfileLink,
  profileLinkStatus,
  profileUrl,
  refreshProfiles,
  revokeProfileLink,
  fetchProfilePhoto,
  deleteProfilePhoto,
} from './utils/profileLink';
import { applyProfileChanges, profileChanges, profileFromAnswers } from './utils/signatureImport';
import { ShowCard } from './components/ShowCard';
import { ShowsDashboard, type ShowsFocus } from './components/ShowsDashboard';
import { ShowsCalendar } from './components/ShowsCalendar';
import { ShowForm } from './components/ShowForm';
import { ShowDetail } from './components/ShowDetail';
import { Expenses } from './components/Expenses';
import { Modal } from './components/Modal';
import { RolodexProfile } from './components/sections/RolodexProfile';
import { ProfileDrawer } from './components/sections/PerformerProfile';
import { LiveViewer } from './components/LiveViewer';
import { Contracts } from './components/Contracts';
import { SigningPage } from './components/SigningPage';
import { readSignKeyFromHash, signatureSummary } from './utils/contracts';
import { sharedLinkRoute } from './utils/sharedLink';
import { orphanedRefs, showMediaRefs, sweepUnusedMedia, type SweepReport } from './utils/mediaCleanup';
import { deleteMedia } from './utils/mediaStore';
import { mergePendingShows } from './utils/mergePending';
import { duplicateShow } from './utils/duplicateShow';
import { buildSampleShow } from './utils/sampleShow';
import { forgetViewerKey } from './utils/viewerAudio';
import { withdrawLiveView } from './utils/liveView';
import { isLinkStorageFull, LINK_STORAGE_FULL_MESSAGE } from './utils/linkStorage';
import { MusicLibrary } from './components/MusicLibrary';
import { InstallPrompt } from './components/InstallPrompt';
import { MorePage } from './components/MorePage';
import { billingReturn, loadBilling, openBillingPortal, PAID_FEATURES_LOCKED, shouldRecheckPlan, startCheckout, type BillingState } from './utils/billing';
import { accountTokens, deleteAccount } from './utils/account';
import { isNativeShell } from './utils/nativeShell';
import { deliverFile, deliveryProblem, isDelivered } from './utils/download';
import { onPageReturn } from './utils/pageReturn';
import { watchWebsiteLineupSync } from './utils/websiteLineupSync';
import { audioEngine } from './utils/audioEngine';
import { ProducerLock } from './components/ProducerLock';
import { ProducerProvider, type ProducerAccess } from './utils/producerAccess';
import { SeasonReport } from './components/SeasonReport';
import { SyncStatus, type SyncState } from './components/SyncStatus';
import { Icon, type IconName } from './components/Icon';
import { clearCoproduceToken, clearUnsentDraft, isCoproducePath, loadUnsentDraft, takeCoproduceToken, type UnsentDraft } from './coproducer/boot';
import { createCoproducerClient, onLinkEnded } from './coproducer/client';
import { enterReviewMode, getReviewSession, isReviewMode, makeReviewSession, type ReviewSession } from './coproducer/reviewMode';
import { mainOrigin, onReviewOrigin } from './coproducer/origins';
import { loadReviewData, refreshReviewData, type LoadedReview } from './coproducer/loadReviewData';
import { noTapePeople, reviewDiffContext, sendBlocks, type ReviewTruth } from './coproducer/capture';
import { sendFailureFor } from './coproducer/captureState';
import { describePayload } from './coproducer/diff';
import { copyText } from './coproducer/gates';
import { useProposalCapture } from './coproducer/useProposalCapture';
import { ReviewProvider, type ProposalDialogState, type SendFailure } from './coproducer/ReviewContext';
import { PendingOverlayProvider, type PendingOverlayValue } from './coproducer/PendingOverlay';
import { useReviewRequests } from './coproducer/useReviewRequests';
import { buildPendingOverlay } from './coproducer/pendingOverlay';
import { useReviewContextValue } from './coproducer/useReviewContextValue';
import { CoproduceGate } from './components/coproducer/CoproduceGate';
import { ProposalDialog } from './components/coproducer/ProposalDialog';
import { NewComicForm, type NewComicEntry } from './components/coproducer/NewComicForm';
import { ReviewBanner } from './components/coproducer/ReviewBanner';
import { UnsentBar } from './components/coproducer/UnsentBar';
import { PendingDrawer } from './components/coproducer/PendingDrawer';
import { PendingInline, PendingNewShows } from './components/coproducer/PendingMarks';
import { ContactLink } from './components/coproducer/ContactLink';
import { RequestsInbox } from './components/coproducer/RequestsInbox';
import { createOwnerData } from './coproducer/ownerData';
import { useOwnerRequests } from './coproducer/useOwnerRequests';
import { GuideProvider } from './guide/GuideContext';
import { GuideDock } from './guide/GuideDock';
import { GuideOffer } from './guide/GuideOffer';
import { HelpPage } from './guide/HelpPage';
import { forgetGuide, updateGuide } from './guide/guideStore';
import { opensNewShow, resolveShow, type GuidePlace } from './guide/places';
import { listChatGPTConnections } from './utils/chatgpt';
import './App.css';

type View = 'list' | 'detail' | 'settings' | 'expenses' | 'rolodex' | 'emails' | 'music' | 'contracts' | 'more' | 'season' | 'requests' | 'help';

/**
 * The app's destinations. Keeping this a plain list — rather than hand-written
 * buttons plus an overflow menu that changed depending on the screen — is what
 * keeps the nav identical everywhere you go.
 */
const NAV_ITEMS: {
  id: Exclude<View, 'detail'>;
  label: string;
  /** Which views light this tab up. A show's detail page still counts as Shows. */
  views: View[];
  /** Drawn from the same stroked set as every in-page icon. */
  icon: IconName;
}[] = [
  {
    id: 'list',
    label: 'Shows',
    views: ['list', 'detail'],
    icon: 'list',
  },
  {
    id: 'rolodex',
    label: 'Rolodex',
    views: ['rolodex'],
    icon: 'users',
  },
  {
    id: 'music',
    label: 'Music',
    views: ['music'],
    icon: 'music',
  },
  {
    id: 'more',
    label: 'More',
    views: ['more', 'contracts', 'emails', 'expenses', 'season', 'requests', 'help'],
    icon: 'more',
  },
  {
    id: 'settings',
    label: 'Settings',
    views: ['settings'],
    icon: 'settings',
  },
];

/**
 * The signed-in session. Holds only values derived from the password at
 * sign-in (see session-vault) — never the password itself.
 */
type Session = SessionCredentials;

/**
 * Opening a co-producer link: picking up its token, asking the server who it
 * is for, and then co-producer view itself — or why it cannot open.
 */
type ReviewBoot =
  | { state: 'loading' }
  | { state: 'missing' }
  | { state: 'ended' }
  | { state: 'unreadable' }
  | { state: 'offline' }
  | { state: 'ready'; review: ReviewSession };

/** Failures a request can be tried again after. */
const RETRYABLE_SENDS: ReadonlySet<SendFailure> = new Set(['offline', 'server']);

/** How often co-producer view looks for the owner's newer saves, while visible. */
const TRUTH_REFRESH_MS = 120_000;

/** Leave co-producer view: forget the link on this device and go to the main app. */
function leaveCoproducerView(): void {
  clearCoproduceToken();
  clearUnsentDraft();
  window.location.assign(`${mainOrigin()}/`);
}

/**
 * Look for profile-link answers that arrived while we were away.
 *
 * Nobody tells the app when a performer replies — their browser writes to a
 * row keyed by their token and walks off. So the one moment to check is when
 * the producer opens the Rolodex, which is also the moment they came to ask.
 * A component rather than an effect in App, so it runs on entering the view
 * and not on every settings write (finding an answer writes settings, and an
 * effect keyed on settings would loop).
 */
function RolodexRefresh({
  requests,
  onFound,
}: {
  requests: ProfileRequest[];
  onFound: (updated: ProfileRequest[]) => void;
}) {
  // Keep the callback paired with the requests snapshot it fetched. The
  // settings merge needs that original baseline to preserve later edits.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const updated = await refreshProfiles(requests);
      if (!cancelled && updated) onFound(updated);
    })();
    return () => { cancelled = true; };
    // On mount only, by design — see above.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return null;
}

// Unsaved-edit backups. When a save fails (offline, server error), the latest
// data is parked here so a closed tab or crashed browser can't lose it — it's
// restored and re-saved on the next launch.
const PENDING_SHOWS_KEY = 'showrunner:pendingShows';
const PENDING_SETTINGS_KEY = 'showrunner:pendingSettings';
// When a backup file was last downloaded, and for which account. Two
// producers sharing a laptop share this key, and without the name one's
// download kept the other from ever being nudged to make their own.
const LAST_EXPORT_KEY = 'showrunner:lastExport';


function readLastExport(username: string): string | null {
  try {
    const raw = localStorage.getItem(LAST_EXPORT_KEY);
    if (!raw) return null;
    // Written before the account was recorded with it. Whose it was cannot be
    // known now, so it stands until the next download replaces it.
    if (!raw.startsWith('{')) return raw;
    const parsed = JSON.parse(raw) as { username?: unknown; at?: unknown };
    return sameAccount(parsed.username, username) && typeof parsed.at === 'string' ? parsed.at : null;
  } catch {
    return null;
  }
}

function writeLastExport(username: string, at: string): void {
  try {
    localStorage.setItem(LAST_EXPORT_KEY, JSON.stringify({ username: normalizeUsername(username), at }));
  } catch {
    /* ignore */
  }
}
// When this account last had a save confirmed by the server. Kept across
// reloads so the status pill can answer "when did this last reach my account?"
// on a cold start, before the first save of the session.
const LAST_SYNC_KEY = 'showrunner:lastSync';

function readLastSync(username: string): number | null {
  try {
    const raw = localStorage.getItem(LAST_SYNC_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { username?: unknown; at?: unknown };
    return sameAccount(parsed.username, username) && typeof parsed.at === 'number' ? parsed.at : null;
  } catch {
    return null;
  }
}

function writeLastSync(username: string, at: number): void {
  try {
    localStorage.setItem(LAST_SYNC_KEY, JSON.stringify({ username: normalizeUsername(username), at }));
  } catch {
    /* ignore */
  }
}

/** Drop what this device noted about an account that no longer exists. */
function forgetAccountNotes(username: string): void {
  for (const key of [LAST_EXPORT_KEY, LAST_SYNC_KEY]) {
    try {
      const raw = localStorage.getItem(key);
      if (raw?.startsWith('{') && sameAccount((JSON.parse(raw) as { username?: unknown }).username, username)) {
        localStorage.removeItem(key);
      }
    } catch {
      /* ignore */
    }
  }
}

/**
 * Says so when the list you're looking at isn't all of your shows.
 *
 * The at-a-glance tiles and the search box both narrow the grid, and until now
 * the only sign of it was a pressed tile above the fold. Tap "Needs a running
 * order", scroll down, and two of your twelve shows are on screen with nothing
 * to say why — which reads exactly like the app losing the other ten. The count
 * and the way back belong next to the list they apply to.
 */
function NarrowedNotice({
  shown,
  total,
  onClear,
}: {
  shown: number;
  total: number;
  onClear: () => void;
}) {
  if (shown >= total) return null;
  return (
    <div className="shows-narrowed" role="status">
      <span className="shows-narrowed__text">
        Showing {shown} of {total} shows
      </span>
      <button
        type="button"
        className="btn btn--secondary btn--sm shows-narrowed__clear"
        onClick={onClear}
      >
        Show all
      </button>
    </div>
  );
}

/** True when the user has 3+ shows and hasn't exported a backup in 30 days. */
function shouldNudgeBackup(showCount: number, lastBackupAt: string | null): boolean {
  if (showCount < 3) return false;
  if (!lastBackupAt) return true;
  const at = new Date(lastBackupAt).getTime();
  if (Number.isNaN(at)) return true;
  return Date.now() - at > 30 * 24 * 60 * 60 * 1000;
}

// Drafts are isolated by tab and account. Recovery uses the saved version,
// not the age of a backup, to decide whether an edit can safely be reapplied.
const pendingStore = createPendingStore(() => localStorage, crypto.randomUUID());
const readPending = pendingStore.read;

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const activeSessionRef = useRef(session);
  activeSessionRef.current = session;
  const [localBackupFailed, setLocalBackupFailed] = useState(false);
  const writePending = useCallback((key: string, username: string, data: unknown): boolean => {
    // Co-producer view keeps no drafts of the owner's account: its unsent
    // changes are its own (see useProposalCapture).
    if (isReviewMode()) return true;
    // Sealed with the account's key, which only a signed-in session has —
    // and every caller is one. Nothing is held here in the clear.
    if (!session) return false;
    const written = pendingStore.write(key, username, data, heldCopyLock(session), {
      settingsHash: key === PENDING_SETTINGS_KEY ? settingsBaselineHash(session) : undefined,
      showHashes: key === PENDING_SHOWS_KEY ? showBaselineHashes(session) : undefined,
      // And what this tab has sent on top of that: a save still on its way
      // when this copy is written moves the baseline only when it lands.
      settingsSent: key === PENDING_SETTINGS_KEY ? settingsSentHashes(session, data as AppSettings) : undefined,
      showsSent: key === PENDING_SHOWS_KEY ? showSentHashes(session) : undefined,
    });
    setLocalBackupFailed(!written);
    return written;
  }, [session]);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState('');
  // The name to put back in the sign-in form when the server, not the
  // producer, ended the session. See handleCredentialRefused.
  const [signedOutAs, setSignedOutAs] = useState('');
  const [colorScheme, setColorScheme] = useState<ColorScheme>(() => loadColorScheme());
  const [desktopNavigation, setDesktopNavigation] = useState(() => window.matchMedia('(min-width: 900px)').matches);
  const [navigationOpen, setNavigationOpen] = useState(false);
  const navigationRef = useRef<HTMLElement>(null);
  // Settings' "Leave without saving?" question, lent to the nav while the
  // page is open. Null on every other page.
  const settingsLeaveRef = useRef<((go: () => void) => void) | null>(null);

  useEffect(() => {
    const media = window.matchMedia('(min-width: 900px)');
    const update = () => {
      if (navigationRef.current?.matches(':popover-open')) navigationRef.current.hidePopover();
      setNavigationOpen(false);
      setDesktopNavigation(media.matches);
    };
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);


  // Apply the chosen color scheme app-wide and persist it.
  useEffect(() => {
    applyColorScheme(colorScheme);
  }, [colorScheme]);

  // Light haptic on every control tap (Android only — iOS web has no haptics
  // API). One delegated touch listener covers the whole app.
  useEffect(() => {
    function onPointerDown(e: PointerEvent) {
      if (e.pointerType !== 'touch') return;
      const target = e.target as HTMLElement | null;
      const control = target?.closest('button, .btn, [role="button"]');
      if (!control) return;
      if ((control as HTMLButtonElement).disabled) return;
      if (control.getAttribute('aria-disabled') === 'true') return;
      vibrateTap(10);
    }
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, []);

  const [shows, setShows] = useState<Show[]>([]);
  // Only ever holds problems the user has to act on (a payload that can never
  // fit). Transient failures are handled silently and reported by the sync
  // pill instead — a retry that's already working shouldn't look like an alarm.
  const [saveError, setSaveError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  // Edits this device held that could not be applied at launch, and where
  // they went. Its own notice, not saveError: the first save to land clears
  // that one, and a launch usually saves something straight away.
  const [recoveryNotice, setRecoveryNotice] = useState<string | null>(null);
  // A waiting build is offered immediately, and applied automatically only
  // when the saved dashboard is idle (the safety gate below is checked again
  // when the worker takes control).
  const [updateWaiting, setUpdateWaiting] = useState(isUpdateReady);
  useEffect(() => onUpdateReady(setUpdateWaiting), []);
  // Where the user's work currently is. Drives the always-visible status pill.
  const [syncState, setSyncState] = useState<SyncState>('saved');
  const [lastSavedAt, setLastSavedAt] = useState<number | null>(null);
  // True while edits are parked in this device's local backup — i.e. written
  // here but not yet confirmed by the server.
  const [hasLocalCopy, setHasLocalCopy] = useState(false);
  const [lastBackupAt, setLastBackupAt] = useState<string | null>(null);
  // Start in the loading state whenever a session will be restored, so the app
  // never shows an interactive (empty) shows list before the initial load
  // finishes. Creating a show during that window would be silently lost: the
  // save effect is gated on dataLoaded, and the load resolving would overwrite
  // the new show. Blocking interaction until loaded closes that race.
  // A co-producer link's page. Read once: co-producer view is entered once per
  // page load and left only by going somewhere else.
  const [coproduce] = useState(() => isCoproducePath(window.location.pathname));
  const [reviewBoot, setReviewBoot] = useState<ReviewBoot>({ state: 'loading' });
  const [reviewBootTick, setReviewBootTick] = useState(0);
  const review = reviewBoot.state === 'ready' ? reviewBoot.review : null;
  const reviewing = review !== null;
  const [loadingData, setLoadingData] = useState(() => {
    if (coproduce) return true;
    try {
      return hasStoredSession();
    } catch {
      return false;
    }
  });
  const dataLoaded = useRef(false);
  // The same fact as a render input: whether this session's account has been
  // read successfully at least once. The ref is for the save path; this is
  // for deciding what to show.
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  // Bumped to try the initial load again once the browser is back online.
  const [loadRetryTick, setLoadRetryTick] = useState(0);
  // Rows the last load couldn't decrypt, held as ciphertext so every save can
  // write them back untouched. Never rendered — only carried.
  const unreadableRowsRef = useRef<EncryptedShowRow[]>([]);
  const [unreadableCount, setUnreadableCount] = useState(0);
  const [settings, setSettingsState] = useState<AppSettings>(DEFAULT_SETTINGS);
  const resolvedSettingsRef = useRef(new WeakMap<AppSettings, AppSettings>());
  const latestSettingsRef = useRef(settings);
  latestSettingsRef.current = settings;
  const [settingsSaving, setSettingsSaving] = useState(false);
  const [onboardingSaving, setOnboardingSaving] = useState(false);
  // Stripe sends the producer back to /?billing=success (or cancelled). Read it
  // once, open Settings where the plan card can say what happened, and take
  // the marker off the address so a reload doesn't say it again.
  const [billingReturned] = useState(() => billingReturn(window.location.search));
  const [view, setView] = useState<View>(() => (billingReturned ? 'settings' : 'list'));
  useEffect(() => {
    if (!billingReturned) return;
    window.history.replaceState(null, '', window.location.pathname + window.location.hash);
  }, [billingReturned]);
  // When this page last sent the producer to Stripe, for checkout or the
  // billing portal, until a look at the plan afterwards has settled it.
  // Coming back doesn't always go through ?billing=success (the producer can
  // just come Back, or finish somewhere else and switch back), so coming back
  // to the app while this is set is the cue to look again.
  const sentToStripeAt = useRef<number | null>(null);
  const noteSentToStripe = useCallback((url: string) => {
    sentToStripeAt.current = Date.now();
    return url;
  }, []);
  // Stable per account, so the plan card fetches once per visit rather than on
  // every render of Settings.
  const billingActions = useMemo(
    () => (!session || reviewing ? null : {
      load: () => loadBilling(session),
      checkout: () => startCheckout(session).then(noteSentToStripe),
      portal: () => openBillingPortal(session).then(noteSentToStripe),
      returned: billingReturned,
    }),
    [session, reviewing, billingReturned, noteSentToStripe],
  );
  // The plan, for deciding what's locked. Checked once per sign-in; after a
  // checkout, a few times more, because Stripe's webhook can land a moment
  // after the producer does and they shouldn't meet a lock they just paid off.
  // Checked again, the same way, each time billingRecheck is bumped below.
  const [billingState, setBillingState] = useState<BillingState | null>(null);
  const [billingRecheck, setBillingRecheck] = useState(0);
  useEffect(() => {
    // A co-producer has no plan of their own here, and is told the owner's.
    if (!session || reviewing) {
      setBillingState(null);
      return;
    }
    let cancelled = false;
    const awaiting = sentToStripeAt.current;
    const attempts = billingReturned === 'success' || awaiting !== null ? 6 : 1;
    (async () => {
      for (let i = 0; i < attempts && !cancelled; i++) {
        try {
          const next = await loadBilling(session);
          if (cancelled) return;
          setBillingState(next);
          if (next.plan === 'producer') break;
        } catch {
          // Unknown stays unlocked; see ProducerLock.
        }
        if (i < attempts - 1) await new Promise((r) => setTimeout(r, 2000));
      }
      // Paid, or every look a slow webhook could need has been had. Unless the
      // producer has set off for Stripe again since, stop looking on return.
      if (!cancelled && sentToStripeAt.current === awaiting) sentToStripeAt.current = null;
    })();
    return () => { cancelled = true; };
  }, [session, reviewing, billingReturned, billingRecheck]);
  // Back in the app after a trip to Stripe, or in the iOS shell on the free
  // plan: look at the plan again rather than leave features the producer has
  // just paid for locked until the next launch.
  const onFreePlan = !!billingState?.configured && billingState.plan !== 'producer';
  useEffect(() => {
    if (!session || reviewing) return;
    return onPageReturn(() => {
      const sentToStripe = sentToStripeAt.current !== null;
      if (shouldRecheckPlan({ sentToStripe, nativeShell: isNativeShell(), freePlan: onFreePlan })) {
        setBillingRecheck((n) => n + 1);
      }
    });
  }, [session, reviewing, onFreePlan]);
  const producerAccess = useMemo<ProducerAccess>(
    () => review ? { locked: review.producerLocked, upgrade: async () => {} } : ({
      // Locked only when the server has Stripe set up and has said, in so
      // many words, that this account is on the free plan.
      locked: PAID_FEATURES_LOCKED && !!billingState?.configured && billingState.plan !== 'producer',
      upgrade: async () => {
        if (!billingActions) return;
        try {
          window.location.assign(await billingActions.checkout());
        } catch (err) {
          // Stripe has the subscription and its webhook has not landed yet.
          // Look at the plan again, so the lock lifts once it has.
          if ((err as ApiError).code === 'already_subscribed') setBillingRecheck((n) => n + 1);
          throw err;
        }
      },
    }),
    [review, billingState, billingActions],
  );
  // What co-producers have asked for. Only for the owner, once the account
  // has loaded: never in co-producer view, whose stand-in session carries no
  // credential and no key anyway.
  const ownerData = session && session.authHash && session.key && settingsLoaded && !reviewing && !isReviewMode()
    ? createOwnerData({
        session,
        shows: () => latestShowsRef.current,
        settings: () => latestSettingsRef.current,
        loaded: () => dataLoaded.current,
        producerLocked: producerAccess.locked,
        syncBlocked: () => syncState === 'blocked',
        setShows: (next) => {
          latestShowsRef.current = next;
          setShows(next);
        },
        saveSettings: (next) => {
          setSettings(next);
          saveSettings(next);
        },
        retireProfileLink: (request) => retireProfileLink(request, session),
        openShow: (id) => {
          const show = latestShowsRef.current.find((s) => s.id === id);
          if (!show) return;
          setSelectedShow(show);
          setView('detail');
        },
      })
    : null;
  const ownerRequests = useOwnerRequests(ownerData);
  const [requestsNoticeHidden, setRequestsNoticeHidden] = useState(false);
  const requestsFrom = new Set(ownerRequests.items.map((item) => item.row.linkId));
  const requestsNotice = ownerRequests.open === 0 ? '' : requestsFrom.size === 1 && ownerRequests.items.length === ownerRequests.open
    ? `${ownerRequests.items[0].who} asked for ${ownerRequests.open} ${ownerRequests.open === 1 ? 'change' : 'changes'}`
    : `${ownerRequests.open} ${ownerRequests.open === 1 ? 'request is' : 'requests are'} waiting`;
  const [selectedShow, setSelectedShow] = useState<Show | null>(null);
  /**
   * Set when the dashboard's Run Show button opened the show, so ShowDetail
   * mounts straight into live mode. Cleared on the way back out, so returning
   * to the same show by tapping its card doesn't reopen live mode.
   */
  const [startInRunShow, setStartInRunShow] = useState(false);
  const [showForm, setShowForm] = useState(false);
  /** A section the guide asked a show's page to open. `seq` makes asking twice for the same one count twice. */
  const [guideSection, setGuideSection] = useState<{ showId: string; key: SectionKey; seq: number } | null>(null);
  const [newComicName, setNewComicName] = useState('');
  const [newComicNotes, setNewComicNotes] = useState('');
  const [newListEmail, setNewListEmail] = useState('');
  const [selectedComicId, setSelectedComicId] = useState<string | null>(null);
  // Stable, so the profile drawer's Escape listener is not torn down on every
  // render of the app.
  const closeRolodexProfile = useCallback(() => setSelectedComicId(null), []);
  // Which follow-up list from the at-a-glance row the grid is narrowed to.
  const [showsFocus, setShowsFocus] = useState<ShowsFocus>(null);
  const [showsPeriod, setShowsPeriod] = useState<ShowPeriod>('upcoming');
  const [showsToday, setShowsToday] = useState(() => new Date());

  // An app left open overnight should clear yesterday's shows from the desk
  // too. Focus/visibility catch up immediately after a suspended phone wakes.
  useEffect(() => {
    const refreshDay = () => {
      const today = new Date();
      setShowsToday((previous) => previous.toDateString() === today.toDateString() ? previous : today);
    };
    const timer = window.setInterval(refreshDay, 60_000);
    window.addEventListener('focus', refreshDay);
    document.addEventListener('visibilitychange', refreshDay);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', refreshDay);
      document.removeEventListener('visibilitychange', refreshDay);
    };
  }, []);
  const [expandOrigin, setExpandOrigin] = useState({ x: 50, y: 30 });
  /** Where the shows grid was scrolled to when you last left it. */
  const listScrollRef = useRef(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<'added' | 'date-asc' | 'date-desc' | 'name'>(() => {
    try {
      const saved = localStorage.getItem('showrunner:showSort');
      if (saved === 'added' || saved === 'date-asc' || saved === 'date-desc' || saved === 'name') {
        return saved;
      }
    } catch {
      /* ignore */
    }
    // The next show you have to run is the one you came here for, so the list
    // opens on soonest-first rather than in the order things were created.
    return 'date-asc';
  });

  // Remember the sort preference so the shows list feels familiar each visit.
  useEffect(() => {
    try {
      localStorage.setItem('showrunner:showSort', sortBy);
    } catch {
      /* ignore */
    }
  }, [sortBy]);

  const [showsView, setShowsView] = useState<'grid' | 'calendar'>(() => {
    try {
      const saved = localStorage.getItem('showrunner:showsView');
      if (saved === 'grid' || saved === 'calendar') return saved;
    } catch {
      /* ignore */
    }
    return 'grid';
  });

  // Remember whether the user prefers the list or the calendar.
  useEffect(() => {
    try {
      localStorage.setItem('showrunner:showsView', showsView);
    } catch {
      /* ignore */
    }
  }, [showsView]);

  // Restore the session on mount (persists until logout). Reading it is async
  // now — the stored record is decrypted with a key the browser holds and
  // won't hand over — so a failed restore has to clear the loading state
  // itself, or the app would sit on the skeleton forever.
  //
  // Never on a sent link. That page is the link and nothing else, but the
  // producer opens their own links in the browser they work in: restored
  // here, the session loaded the whole account behind the audience screen,
  // took over the drafts an open app tab was still saving and saved them
  // under ciphers that tab never sent — leaving it refused, mid-show, until
  // reloaded. Every other account effect waits for a session.
  const [linkRoute] = useState(() => sharedLinkRoute(window.location.search, window.location.pathname));
  useEffect(() => {
    // Never on a co-producer link's page, and never on the review origin:
    // whoever opens one may well be signed in to an account of their own.
    if (linkRoute || coproduce || onReviewOrigin()) return;
    let cancelled = false;
    void (async () => {
      try {
        const restored = await loadSession();
        if (cancelled) return;
        if (restored) setSession(restored);
        else setLoadingData(false);
      } catch (error) {
        console.error('Failed to restore session:', error);
        if (!cancelled) setLoadingData(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [linkRoute, coproduce]);

  // Opening a co-producer link. The page's own script has already taken the
  // token out of the address; the server says who it is for, and co-producer
  // view begins with stand-in credentials that open nothing.
  const reviewTokenRef = useRef<string | null>(null);
  useEffect(() => {
    if (!coproduce) return;
    let cancelled = false;
    void (async () => {
      let token = reviewTokenRef.current;
      if (!token) {
        const taken = await takeCoproduceToken();
        if (cancelled) return;
        if ('missing' in taken) {
          setReviewBoot({ state: 'missing' });
          setLoadingData(false);
          return;
        }
        token = taken.token;
        reviewTokenRef.current = token;
      }
      const client = createCoproducerClient(token);
      try {
        const info = await client.session();
        if (cancelled) return;
        const next = makeReviewSession(token, info, client);
        enterReviewMode(next);
        setReviewBoot({ state: 'ready', review: next });
        setSession(next.credentials);
      } catch (err) {
        if (cancelled) return;
        const e = err as ApiError;
        if (e.status === 410) {
          clearCoproduceToken();
          clearUnsentDraft();
          setReviewBoot({ state: e.code === 'link_unreadable' ? 'unreadable' : 'ended' });
        } else {
          setReviewBoot({ state: 'offline' });
        }
        setLoadingData(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [coproduce, reviewBootTick]);

  // A link that ends while it is open (withdrawn, expired) swaps the app for
  // the screen that says so.
  useEffect(() => {
    if (!review) return;
    onLinkEnded((code) => {
      clearCoproduceToken();
      clearUnsentDraft();
      setReviewBoot({ state: code === 'link_unreadable' ? 'unreadable' : 'ended' });
    });
    return () => onLinkEnded(null);
  }, [review]);


  // Media store (large audio chunks) needs the session credentials for auth
  // headers + the encryption key. Keep it in sync with the session.
  useEffect(() => {
    // Co-producer view's files come through its own source (enterReviewMode).
    if (reviewing) return;
    if (session) initMediaStore(session);
    else clearMediaStore();
  }, [session, reviewing]);

  // Carry the last confirmed save across reloads, so the status pill can say
  // when your work last reached your account instead of starting blank.
  useEffect(() => {
    if (reviewing) return;
    setLastSavedAt(session ? readLastSync(session.username) : null);
    setLastBackupAt(session ? readLastExport(session.username) : null);
  }, [session, reviewing]);

  // Load data for signed in user
  useEffect(() => {
    if (!session) return;
    const currentSession = session;

    if (!dataLoaded.current) setLoadingData(true);
    let cancelled = false;
    async function loadData() {
      try {
        if (isReviewMode()) {
          // The server's redacted views, tidied as the owner's load tidies
          // them and no further: no drafts, no parks, no saves, no new ids.
          const loadedReview = await loadReviewData(getReviewSession()!.client);
          if (cancelled) return;
          adoptReviewTruth(loadedReview);
          unreadableRowsRef.current = [];
          setUnreadableCount(loadedReview.unreadable);
          dataLoaded.current = true;
          setSettingsLoaded(true);
          setLoadError(null);
          return;
        }
        const [loaded, loadedSettings] = await Promise.all([
          loadEncryptedShows(currentSession),
          loadEncryptedSettings(currentSession),
        ]);
        if (cancelled) return;
        // Rows this device couldn't decrypt. They're not in the list, so hold
        // their ciphertext for the saver to write straight back — otherwise the
        // next edit to any other show would delete them off the account.
        unreadableRowsRef.current = loaded.unreadable;
        setUnreadableCount(loaded.unreadable.length);
        // Scrub legacy embedded media (photos, videos, files) that older saves
        // still carry — the next save writes the slimmed-down payload.
        const migratedShows = loaded.shows.map((show) => stripLegacyShowMedia(show));

        // Migrate per-show expenses into global settings.expenses
        let migratedSettings = stripLegacySettingsMedia({ ...loadedSettings, expenses: loadedSettings.expenses || [] });
        const perShowExpenses = migratedShows.flatMap((s) => s.expenses || []);
        let movedExpenses = false;
        if (perShowExpenses.length > 0) {
          const existingIds = new Set(migratedSettings.expenses.map((e: { id: string }) => e.id));
          const newExpenses = perShowExpenses.filter((e) => !existingIds.has(e.id));
          if (newExpenses.length > 0) {
            migratedSettings = { ...migratedSettings, expenses: [...migratedSettings.expenses, ...newExpenses] };
            movedExpenses = true;
          }
          // Clear per-show expenses after migration
          for (const show of migratedShows) {
            show.expenses = [];
          }
        }
        // The baseline was taken from the rows as stored; the held copy of an
        // offline edit is measured against the shows as they are now.
        rebaseLoadedShows(currentSession, migratedShows);
        // A show completePastShows marks completed below is still the row it
        // was loaded as until it is edited: sent with every save, it made a
        // conflict of each other device that had loaded it too.
        countAsLoaded(currentSession, completePastShows(migratedShows).filter((show, i) => show !== migratedShows[i]));

        // If a previous session had unsaved edits (save failed, tab closed),
        // recover edits against their original baseline. Conflicting versions
        // get separate show IDs so both survive.
        const showDrafts = pendingStore.readAll<Show[]>(PENDING_SHOWS_KEY, currentSession.username, heldCopyLock(currentSession));
        const rawPendingShows = showDrafts.length ? showDrafts.reduce((current, draft) =>
          recoverShowDraft(draft.data, current, draft.metadata?.showHashes, draft.metadata?.showsSent), migratedShows) : null;
        // Same healing as the server rows: a local backup written by an older
        // build can be missing list fields the list renders without checking.
        const pendingShows = rawPendingShows
          ? rawPendingShows
              .map((s) => healShow(s))
              .filter((s): s is Show => s !== null)
              .map((s) => stripLegacyShowMedia(s))
          : null;
        // Every settings draft on this browser, oldest first. Only the newest
        // is recovered — settings are one blob, and two drafts cannot both be
        // it — but the older ones are another tab's, or an earlier session's,
        // unsaved Rolodex and contracts. They used to be neither recovered
        // nor removed: dropped from recovery, and left in storage forever,
        // each a full settings blob, until the quota went and nothing could
        // be backed up at all. Each is parked on the account first and let go
        // of this browser only once it is there.
        const settingsDrafts = pendingStore.list<AppSettings>(PENDING_SETTINGS_KEY, currentSession.username, heldCopyLock(currentSession));
        const parkOlderDrafts = () => {
          // Every page load is a new slot, so a save that kept failing across
          // reloads leaves the same edits in several of them. One copy on the
          // account is the record; a draft that says nothing the newest — or
          // one already parked — does not is simply let go of.
          const newestDraft = settingsDrafts.at(-1);
          const parkedBlobs = new Set(newestDraft ? [JSON.stringify(newestDraft.data)] : []);
          for (const draft of settingsDrafts.slice(0, -1)) {
            const blob = JSON.stringify(draft.data);
            if (parkedBlobs.has(blob)) {
              pendingStore.discard(draft);
              continue;
            }
            parkedBlobs.add(blob);
            void parkSettingsSnapshot(draft.data, currentSession)
              .then(() => {
                pendingStore.discard(draft);
                if (activeSessionRef.current !== currentSession) return;
                // The notice about this device's own superseded edits, below,
                // matters more; this one only fills an empty slot.
                setRecoveryNotice((notice) => notice ?? "Edits made in another tab couldn't be saved. Those edits are kept under Earlier versions in Settings.");
              })
              .catch((err) => console.error('Failed to park an older settings draft:', err));
          }
        };
        // Pending backups bypass loadEncryptedSettings, so run them through the
        // same healing (trash media stripping, oversized-audio removal) —
        // otherwise a poisoned backup keeps the account unsavable forever.
        const heldSettings = readPending<AppSettings>(PENDING_SETTINGS_KEY, currentSession.username, settingsDrafts);
        const healedHeldSettings = heldSettings
          ? stripLegacySettingsMedia(healSettings(heldSettings.data))
          : null;
        // Based on a different saved version — but kept, as an earlier version
        // on the account, and only let go of this device once it is there.
        let pendingSettings: AppSettings | null = null;
        if (healedHeldSettings && heldSettings) {
          if (heldOverCurrentSettings(heldSettings.metadata, currentSession)) {
            pendingSettings = healedHeldSettings;
          } else {
            // Not this tab's draft to acknowledge: every later settings save
            // would let go of it with its own, parked or not. Only the park
            // lets go of it, so a park that fails leaves it here for the next
            // launch to try again.
            pendingStore.release(PENDING_SETTINGS_KEY, currentSession.username, heldSettings);
            void parkSettingsSnapshot(heldSettings.data, currentSession)
              .then(() => {
                pendingStore.discard(heldSettings);
                // Replacing edits someone can still see on screen with an
                // older Rolodex, silently, reads as the edits having saved.
                // Say where they went, so they are found on purpose and not
                // by accident weeks later.
                if (activeSessionRef.current !== currentSession) return;
                setRecoveryNotice("Edits made on this device couldn't be saved: your settings were saved from somewhere else first. Those edits are kept under Earlier versions in Settings.");
              })
              .catch((err) => console.error('Failed to park held settings:', err));
          }
        }

        // A held copy is this device's unsaved work, not a picture of the whole
        // account: merged with what the server holds rather than replacing it,
        // so a show added elsewhere since the failed save is not deleted by
        // this launch. See mergePendingShows.
        const recoveredShows = pendingShows
          ? mergePendingShows(
              pendingShows,
              migratedShows,
              (pendingSettings ?? migratedSettings).trash ?? [],
              // The record of what was deleted on purpose has to come from
              // whichever settings this launch is actually going to use, and
              // from the account's copy as well — a deletion made on another
              // device is on the server's record and not on this device's.
              [
                ...(migratedSettings.deletedShowIds ?? []),
                ...(pendingSettings?.deletedShowIds ?? []),
              ],
              // Every show a draft said what it was made over: recoverShowDraft
              // has decided those on that evidence, and the clock must not
              // decide them again.
              new Set(showDrafts.flatMap((draft) => [
                ...Object.keys(draft.metadata?.showHashes ?? {}),
                ...Object.keys(draft.metadata?.showsSent ?? {}),
              ])),
            )
          : migratedShows;
        // Recover against the actual saved version first. Automatically marking
        // a past show completed before comparing hashes looks like a concurrent
        // server edit and can create a false recovered copy during a reload.
        // Auto-correct: a show still marked 'upcoming' whose night has passed
        // should be 'completed'. By local calendar day — a UTC day here marked
        // tonight's show completed to anyone reloading after 8pm in New York.
        const initialShows = completePastShows(recoveredShows);

        // Link legacy snapshots only after recovery has compared the actual
        // saved rows. The Rolodex then supplies every live comic profile.
        const recoveredSettings = pendingSettings ?? migratedSettings;
        const baseSettings = normalizeComicSettings(recoveredSettings, recoveredSettings);
        const shared = reconcileRolodexProfiles(baseSettings.potentialComics, initialShows);
        const sharedSettings = shared.comics === baseSettings.potentialComics
          ? baseSettings : { ...baseSettings, potentialComics: shared.comics };
        savedShowsRef.current = pendingShows || shared.shows !== initialShows ? null : initialShows;
        latestShowsRef.current = shared.shows;
        setShows(shared.shows);
        setSettings(sharedSettings);
        dataLoaded.current = true;
        setSettingsLoaded(true);
        // Expenses moved off the shows above exist only in memory until this
        // save. Left to some later settings write, the next edit to such a
        // show saved it without them and they were gone from everywhere.
        if (pendingSettings || movedExpenses || sharedSettings !== recoveredSettings) saveSettings(sharedSettings);
        setLoadError(null);
        // Encrypting a settings blob is main-thread work, and nothing above
        // waits on these copies — so they are made once the shows are on
        // screen rather than in front of them.
        if (settingsDrafts.length > 1) window.setTimeout(parkOlderDrafts, 0);
      } catch (error) {
        // A refused credential has already signed this session out (see
        // handleCredentialRefused); the sign-in form says why, and a load
        // error left behind would greet the next sign-in.
        if (cancelled || activeSessionRef.current !== currentSession) return;
        console.error('Failed to load shows:', error);
        // Never overwrite in-memory shows on load failure — leave state unchanged
        // so the auto-save effect cannot wipe the database.
        setLoadError("Couldn't load your shows. Check your connection and try again.");
      } finally {
        if (!cancelled) setLoadingData(false);
      }
    }

    loadData();
    return () => { cancelled = true; };
    // saveSettings is deliberately not a dependency. It is redeclared every
    // render but closes over nothing mutable except `session`, which is this
    // effect's only dependency — so the copy this run calls always agrees with
    // the session it ran for. Listing it would re-run the whole load on every
    // render instead, which is a refetch per keystroke. The retry tick only
    // moves while the account has not loaded yet, so it never refetches over
    // work in progress.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session, loadRetryTick]);

  // Repair only the explicitly published projections from fresh server rows.
  // This never replaces the working shows/settings or their save baselines:
  // returning to the app must not refetch over a draft or a live show.
  useEffect(() => {
    if (!session?.authHash || !session.key || !settingsLoaded || loadingData || reviewing || isReviewMode()) return;
    const currentSession = session;
    let current = true;
    const stop = watchWebsiteLineupSync(() => reconcileWebsiteLineups(currentSession, {
      stillCurrent: () => current && activeSessionRef.current === currentSession && !isReviewMode(),
    }));
    return () => {
      current = false;
      stop();
    };
  }, [session, settingsLoaded, loadingData, reviewing]);

  // Always points at the latest shows so an in-flight save can re-persist any
  // edits that landed while it was running.
  const latestShowsRef = useRef(shows);
  // The exact set that last reached the server — or came from it. Compared by
  // identity against the live one to answer "is there anything unsaved?", which
  // is the only question the flush below needs and the only one that can be
  // answered without guessing.
  const savedShowsRef = useRef<Show[] | null>(null);
  // Assigned during render rather than in an effect, because both readers run
  // at moments when "after the next paint" is already too late.
  //
  // The visibility flush is the one that cost data. Delete a show and switch
  // away in the same breath — which is what a phone is for — and the flush ran
  // while this ref still held the pre-delete array. That made it compare equal
  // to savedShowsRef, so the flush concluded there was nothing unsaved and
  // wrote no local copy. Backgrounding then froze the save timer, iOS
  // discarded the page, and the next launch read the show straight back off
  // the server. The saver's own mid-flight re-check was reading the same stale
  // value for the same reason.
  latestShowsRef.current = shows;

  // ── Co-producer view's truth and the working copy ──────────────────────
  // Truth is what the server last served; `shows` and `settings` are the
  // working copy every screen edits, exactly as for the owner. What differs
  // between them is what the co-producer is asking for.
  const reviewTruthRef = useRef<ReviewTruth | null>(null);
  const reviewLoadedRef = useRef<LoadedReview | null>(null);
  // The same truth as a render input, for what is drawn from it.
  const [reviewTruth, setReviewTruth] = useState<ReviewTruth | null>(null);
  /** Set when newer saves of the owner's are held back for unsent changes: the time the account is shown as of. */
  const [heldBackAt, setHeldBackAt] = useState<string | null>(null);
  const [proposalDialog, setProposalDialog] = useState<ProposalDialogState | null>(null);
  const [pendingOpen, setPendingOpen] = useState(false);
  const [runShowOpen, setRunShowOpen] = useState(false);
  const [offline, setOffline] = useState(() => typeof navigator !== 'undefined' && navigator.onLine === false);
  const reviewRequests = useReviewRequests(review?.client ?? null);

  /** Make what the server served both truth and the working copy. */
  function adoptReviewTruth(loadedReview: LoadedReview) {
    const truth: ReviewTruth = {
      shows: loadedReview.shows,
      settings: loadedReview.settings,
      showRevisions: loadedReview.showRevisions,
      settingsRevision: loadedReview.settingsRevision,
    };
    reviewLoadedRef.current = loadedReview;
    reviewTruthRef.current = truth;
    setReviewTruth(truth);
    savedShowsRef.current = truth.shows;
    latestShowsRef.current = truth.shows;
    setShows(truth.shows);
    resolvedSettingsRef.current = new WeakMap();
    latestSettingsRef.current = truth.settings;
    setSettingsState(truth.settings);
  }

  /** Put the working copy back to truth: after a send, a discard, or a change that meant nothing. */
  function resetToTruth() {
    const t = reviewTruthRef.current;
    if (!t) return;
    latestShowsRef.current = t.shows;
    savedShowsRef.current = t.shows;
    setShows(t.shows);
    latestSettingsRef.current = t.settings;
    resolvedSettingsRef.current = new WeakMap();
    setSettingsState(t.settings);
    if (selectedShow) {
      const kept = t.shows.find((s) => s.id === selectedShow.id);
      if (kept) setSelectedShow(kept);
      else {
        setSelectedShow(null);
        setView('list');
      }
    }
  }

  const capture = useProposalCapture({
    active: reviewing,
    loaded: settingsLoaded,
    shows,
    settings,
    truthRef: reviewTruthRef,
    client: review?.client ?? null,
    linkId: review?.linkId ?? '',
    reset: resetToTruth,
    onDialog: setProposalDialog,
    runShowOpen,
    onSent: reviewRequests.refresh,
  });

  const openPending = useCallback(() => setPendingOpen(true), []);
  const reviewValue = useReviewContextValue({
    review,
    requests: reviewRequests,
    truth: reviewTruth,
    onDialog: setProposalDialog,
    openPending,
  });
  const pendingOverlay = useMemo<PendingOverlayValue>(() => {
    if (!reviewing || !reviewTruth) return { marks: () => [], newShows: [] };
    const open = reviewRequests.requests
      .filter((request) => request.status === 'pending' || request.status === 'stale')
      .map((request) => reviewRequests.details.get(request.id))
      .filter((detail) => detail !== undefined);
    return buildPendingOverlay(open, reviewTruth, reviewDiffContext(reviewTruth));
  }, [reviewing, reviewTruth, reviewRequests.requests, reviewRequests.details]);

  /**
   * The owner's newer saves, fetched by revision. Taken in only while the
   * working copy is clean: replacing truth under unsent changes would change
   * what they are measured against.
   */
  const refreshingTruthRef = useRef(false);
  async function refreshTruth() {
    const current = getReviewSession();
    const previous = reviewLoadedRef.current;
    if (!current || !previous || refreshingTruthRef.current) return;
    refreshingTruthRef.current = true;
    try {
      const next = await refreshReviewData(current.client, previous);
      if (!next) return;
      const truth = reviewTruthRef.current;
      if (!truth || latestShowsRef.current !== truth.shows || latestSettingsRef.current !== truth.settings) {
        setHeldBackAt(new Date().toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }));
        return;
      }
      adoptReviewTruth(next);
      setUnreadableCount(next.unreadable);
      setHeldBackAt(null);
      // A show the owner deleted meanwhile is not left open on screen.
      if (selectedShow) {
        const kept = next.shows.find((s) => s.id === selectedShow.id);
        setSelectedShow(kept ?? null);
        if (!kept) setView('list');
      }
    } catch {
      // Tried again on the next look.
    } finally {
      refreshingTruthRef.current = false;
    }
  }
  const refreshTruthRef = useRef(refreshTruth);
  useEffect(() => {
    refreshTruthRef.current = refreshTruth;
  });

  useEffect(() => {
    if (!reviewing || !settingsLoaded) return;
    const look = () => {
      if (document.visibilityState === 'visible') void refreshTruthRef.current();
    };
    const timer = window.setInterval(look, TRUTH_REFRESH_MS);
    document.addEventListener('visibilitychange', look);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', look);
    };
  }, [reviewing, settingsLoaded]);

  // An edit the owner approved shows up once their app has saved it: look
  // again whenever one turns approved.
  const approvedEditsRef = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!reviewing) return;
    const approved = new Set(reviewRequests.requests.filter((r) => r.kind === 'edit' && r.status === 'approved').map((r) => r.id));
    const known = approvedEditsRef.current;
    approvedEditsRef.current = approved;
    if (known && [...approved].some((id) => !known.has(id))) void refreshTruthRef.current();
  }, [reviewing, reviewRequests.requests]);

  // A held-back truth is taken in once the working copy is clean again.
  useEffect(() => {
    if (reviewing && heldBackAt && !capture.dirty) void refreshTruthRef.current();
  }, [reviewing, heldBackAt, capture.dirty]);

  useEffect(() => {
    if (!reviewing) return;
    const update = () => setOffline(navigator.onLine === false);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, [reviewing]);

  // Changes left unsent when this page was last put away, offered back once.
  const draftCheckedRef = useRef(false);
  useEffect(() => {
    if (!review || !settingsLoaded || draftCheckedRef.current) return;
    draftCheckedRef.current = true;
    void loadUnsentDraft(review.linkId).then((draft) => {
      const truth = reviewTruthRef.current;
      if (!draft || !truth) return;
      offerUnsentDraft(review, draft, describePayload(draft.payload, reviewDiffContext(truth)));
    });
    // Once per link, when the account has loaded. offerUnsentDraft is
    // redeclared every render and closes over nothing it does not take as
    // arguments but setters and the requests' refresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [review, settingsLoaded]);

  function offerUnsentDraft(current: ReviewSession, draft: UnsentDraft, groups: ReturnType<typeof describePayload>) {
    const discard = () => {
      clearUnsentDraft();
      setProposalDialog(null);
    };
    const send = () => {
      setProposalDialog({ step: 'sending', groups });
      current.client
        .createRequest({ kind: 'edit', payload: draft.payload, mediaIds: draft.mediaIds })
        .then(() => {
          clearUnsentDraft();
          setProposalDialog({ step: 'sent', groups });
          reviewRequests.refresh();
        })
        .catch((err: unknown) => {
          const failure = sendFailureFor(err, navigator.onLine !== false);
          setProposalDialog({ step: 'failed', failure, retry: RETRYABLE_SENDS.has(failure) ? send : undefined, discard });
        });
    };
    const truth = reviewTruthRef.current;
    const blocked = truth ? sendBlocks(draft.payload, truth) : [];
    const noTape = truth ? noTapePeople(draft.payload, truth) : [];
    setProposalDialog({ step: 'restore-draft', groups, savedAt: draft.savedAt, blocked, noTape, send: blocked.length > 0 ? () => {} : send, discard });
  }

  function closeProposalDialog() {
    if (capture.sending) return;
    capture.dismiss();
    setProposalDialog(null);
  }

  // Every settings writer (Rolodex, contract imports, profile replies, restore)
  // refreshes the same linked people. Show slots keep their own ids and cues.
  function setSettings(updated: AppSettings, sync: RolodexSyncOptions = {}) {
    const current = latestSettingsRef.current;
    const prepared = normalizeComicSettings(mergeSettingsEdit(settings, updated, current), current);
    resolvedSettingsRef.current.set(updated, prepared);
    latestSettingsRef.current = prepared;
    setSettingsState(prepared);
    const synced = syncShowsWithRolodex(prepared.potentialComics, latestShowsRef.current, { ...sync, renamedFrom: current.potentialComics });
    if (synced !== latestShowsRef.current) {
      latestShowsRef.current = synced;
      setShows(synced);
    }
  }
  // Guards against overlapping saves. The server replaces all rows per request,
  // so two concurrent saves can race and an older one can clobber a newer one.
  const savingRef = useRef(false);
  // Bumped to re-run the save effect for a retry (after a failure backoff, or
  // when the browser comes back online).
  const [saveRetryTick, setSaveRetryTick] = useState(0);
  const retryDelayRef = useRef(5000);
  const settingsSaveSeqRef = useRef(0);
  // Session-scoped dismissal of the backup nudge (it returns next visit).
  const [backupNudgeDismissed, setBackupNudgeDismissed] = useState(false);
  // Whether the install prompt is currently on screen. Both it and the backup
  // nudge are rows that sit between you and your shows; one of them is worth
  // that, two are not — so the backup nudge waits its turn.
  const [installPromptShown, setInstallPromptShown] = useState(false);

  const showSaveConflictRef = useRef(false);
  const settingsSaveFailedRef = useRef(false);

  // Future builds can install themselves while the producer is on a fully
  // saved, quiet dashboard. Never take a reload out of a form, Run Show,
  // a dialog, playing audio, or work that is still held only on this device.
  // Read refs at the actual takeover as well as before asking the worker.
  const lastUpdateActivityRef = useRef(Date.now());
  const updateSafetyRef = useRef<() => boolean>(() => false);
  updateSafetyRef.current = () => !!session?.authHash && !!session.key
    && settingsLoaded && settings.onboarded && !loadingData && !reviewing && !isReviewMode()
    && view === 'list' && !showForm && !runShowOpen
    && syncState === 'saved' && !hasLocalCopy && !localBackupFailed
    && !savingRef.current && !settingsSaving && !onboardingSaving
    && !settingsSaveFailedRef.current && !showSaveConflictRef.current
    && latestShowsRef.current === savedShowsRef.current
    && document.visibilityState === 'visible' && navigator.onLine !== false
    && !document.querySelector('[aria-modal="true"], .run-show')
    && !document.activeElement?.matches('input, textarea, select, [contenteditable]:not([contenteditable="false"])')
    && audioEngine.playingSrc === null
    && Date.now() - lastUpdateActivityRef.current >= 10_000;

  useEffect(() => {
    const unregister = registerAutoUpdateSafety(() => updateSafetyRef.current());
    const activity = () => { lastUpdateActivityRef.current = Date.now(); };
    document.addEventListener('pointerdown', activity, true);
    document.addEventListener('keydown', activity, true);
    document.addEventListener('input', activity, true);
    const stopReturn = onPageReturn(applyUpdateWhenIdle);
    const timer = window.setInterval(applyUpdateWhenIdle, 15_000);
    return () => {
      unregister();
      stopReturn();
      window.clearInterval(timer);
      document.removeEventListener('pointerdown', activity, true);
      document.removeEventListener('keydown', activity, true);
      document.removeEventListener('input', activity, true);
    };
  }, []);

  useEffect(() => {
    if (updateWaiting) applyUpdateWhenIdle();
  }, [updateWaiting]);

  // The rail is fixed over the page, and a notice in it is a couple of hundred
  // pixels on a phone that used to land on the show's Back control, Run Show
  // and the workspace tabs. Measured here and handed to the stylesheet, so
  // the page's band grows with it. A ref callback rather than an effect: the
  // rail only exists once the account has loaded, and comes and goes with it.
  const statusRailRef = useCallback((rail: HTMLDivElement | null) => {
    if (!rail) return;
    return watchStatusRail(rail);
  }, []);

  // Records a confirmed round-trip to the server. Everything the status pill
  // claims about "saved" traces back to this being called.
  function markSynced(username: string) {
    const at = Date.now();
    setLastSavedAt(at);
    writeLastSync(username, at);
    if (!showSaveConflictRef.current && !settingsSaveFailedRef.current && latestShowsRef.current === savedShowsRef.current) setSyncState('saved');
  }

  // A failed save must never be the end of the story: retry as soon as the
  // browser regains connectivity.
  useEffect(() => {
    // Co-producer view saves nothing, so has no save to retry; it watches
    // the connection for its own sends instead.
    if (coproduce) return;
    function onOnline() {
      retryDelayRef.current = 5000;
      setSaveRetryTick((t) => t + 1);
      // A launch with no signal never got the account at all; fetch it now
      // rather than leaving an empty list behind the error notice.
      if (!dataLoaded.current) setLoadRetryTick((t) => t + 1);
      // Only a save reports "saved", and a blip with nothing to save runs no
      // save — so the pill said Offline for the rest of the night, and the
      // browser asked about unsaved changes on every close. Say where the work
      // is: on the account if nothing was waiting, held here if something was.
      // With no account loaded there is no work to be anywhere — see onOffline.
      if (!dataLoaded.current) return;
      setSyncState((prev) => {
        if (prev !== 'offline') return prev;
        const clean = latestShowsRef.current === savedShowsRef.current && !settingsSaveFailedRef.current;
        return clean ? 'saved' : 'retrying';
      });
    }
    // Losing signal isn't a failure — say so plainly rather than waiting for a
    // request to time out and reporting it as an error.
    function onOffline() {
      // Only while an account is loaded. On the sign-in screen, a sent link
      // or a launch still fetching, a blip left the state 'retrying' with
      // nothing held — nothing resets it but a save — and the page then
      // asked about unsaved changes on close, and the pill said Holding.
      if (!dataLoaded.current) return;
      setSyncState((prev) => (prev === 'blocked' ? prev : 'offline'));
    }
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [coproduce]);

  // Park every edit on this device as soon as it happens, not only after a
  // save fails. The save is debounced and then takes a round-trip; closing the
  // tab inside that window used to drop the edit on the floor. Writing the
  // local copy first narrows the window before the network confirms the save.
  useEffect(() => {
    if (!session || !dataLoaded.current || reviewing) return;
    if (latestShowsRef.current === savedShowsRef.current) return;
    setHasLocalCopy(writePending(PENDING_SHOWS_KEY, session.username, latestShowsRef.current));
  }, [shows, session, reviewing, writePending]);

  /**
   * Write the local copy the instant the app is put away.
   *
   * Every edit is held in memory for up to a second before anything durable
   * happens to it: the server save is on a
   * 1000ms debounce, and the save then takes a round trip on top. Close the
   * app inside that window and the edit is gone from everywhere — which is
   * exactly what a phone does. Backgrounding a PWA freezes its timers, and iOS
   * will discard the page outright rather than let them run later, so a delete
   * followed by switching away could simply un-happen.
   *
   * localStorage is synchronous, so a write here always lands, even on the way
   * out. The next launch restores it and re-saves it.
   *
   * Only when there is something unsaved: writing unconditionally would leave a
   * local copy sitting in front of every launch, and a stale one would win over
   * newer work done on another device.
   */
  useEffect(() => {
    if (!session || reviewing) return;
    const currentSession = session;
    function flush() {
      if (!dataLoaded.current || latestShowsRef.current === savedShowsRef.current) return;
      setHasLocalCopy(writePending(PENDING_SHOWS_KEY, currentSession.username, latestShowsRef.current));
    }
    function onVisibility() {
      if (document.visibilityState === 'hidden') flush();
    }
    document.addEventListener('visibilitychange', onVisibility);
    // pagehide fires where unload doesn't on iOS, including into the back/forward cache.
    window.addEventListener('pagehide', flush);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', flush);
    };
  }, [session, reviewing, writePending]);

  // If work exists only on this device, closing the tab risks it being the
  // only copy — worth one confirm. Deliberately not shown while a normal save
  // is simply in flight: that case is already covered by the local copy above
  // and re-sends itself on the next launch.
  useEffect(() => {
    // In co-producer view, only changes not yet sent are worth the question.
    const unsaved = reviewing
      ? capture.dirty
      : localBackupFailed || syncState === 'retrying' || syncState === 'offline' || syncState === 'blocked';
    if (!unsaved) return;
    function onBeforeUnload(e: BeforeUnloadEvent) {
      e.preventDefault();
      e.returnValue = '';
    }
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [syncState, localBackupFailed, reviewing, capture.dirty]);

  // Save shows when changed
  useEffect(() => {
    // Co-producer view's edits are sent for approval instead (useProposalCapture).
    if (!session || !dataLoaded.current || reviewing) return;
    const currentSession = session;

    const timeout = setTimeout(() => {
      // A save is already running; it will pick up the latest shows before it
      // finishes, so we don't need to start a second one. This pass is spent
      // either way — see the re-check once that save settles.
      if (savingRef.current || latestShowsRef.current === savedShowsRef.current) return;

      void (async () => {
        savingRef.current = true;
        setSyncState((prev) => (prev === 'blocked' ? prev : 'saving'));
        let settledClean = false;
        try {
          // Re-save until the data stops changing mid-flight, so the last edit
          // always wins and is never lost to an overlapping request.
          let saved: Show[] | null = null;
          while (latestShowsRef.current !== saved) {
            if (activeSessionRef.current !== currentSession) return;
            saved = latestShowsRef.current;
            const acknowledge = pendingStore.capture(PENDING_SHOWS_KEY, currentSession.username);
            await saveEncryptedShows(saved, currentSession, unreadableRowsRef.current);
            acknowledge();
            if (activeSessionRef.current !== currentSession) return;
          }
          showSaveConflictRef.current = false;
          settledClean = true;
          savedShowsRef.current = saved;
          // The shows' copy is let go of; a settings edit still retrying
          // keeps its own.
          setHasLocalCopy(settingsSaveFailedRef.current);
          retryDelayRef.current = 5000;
          if (!settingsSaveFailedRef.current) setSaveError(null);
          markSynced(currentSession.username);
        } catch (error) {
          if (activeSessionRef.current !== currentSession) return;
          console.error('Failed to save shows:', error);
          // Park the unsaved data locally so even closing the tab can't lose it.
          setHasLocalCopy(writePending(PENDING_SHOWS_KEY, currentSession.username, latestShowsRef.current));
          // A too-large payload (client-side guard or a 413 from the server) can
          // never succeed by retrying — the data has to get smaller first. Show
          // an actionable message and skip the backoff loop; the save effect
          // re-runs on its own when the user trims a file, so it recovers then.
          if ((error as { code?: string })?.code === 'save_conflict') {
            showSaveConflictRef.current = true;
            setSyncState('blocked');
            // Every later save on this device is measured against the same
            // version and fails the same way. The way out is a reload, and
            // the held copy is what the reload recovers — so say both.
            setSaveError('This show changed in another tab or device. Your edits are kept on this device and the newer saved version has not been overwritten. Nothing more will save until you reload this page: download a backup first, then reload, and your edits come back as a recovered copy of the show.');
            return;
          }
          const tooLarge =
            error instanceof PayloadTooLargeError ||
            (error as { status?: number })?.status === 413;
          if (tooLarge) {
            setSyncState('blocked');
            setSaveError(
              error instanceof PayloadTooLargeError
                ? error.message
                : "Your show data is too large to save. Remove or shrink a big uploaded walk-on track.",
            );
          } else {
            // No banner: the retry is already running and the work is already
            // held on this device, so there's nothing for the user to do. The
            // status pill reports it quietly and explains it on tap.
            setSyncState(navigator.onLine ? 'retrying' : 'offline');
            const delay = retryDelayRef.current;
            retryDelayRef.current = Math.min(delay * 2, 60_000);
            setTimeout(() => setSaveRetryTick((t) => t + 1), delay);
          }
        } finally {
          savingRef.current = false;
          // One more look before letting go.
          //
          // The loop above decides it is done by comparing latestShowsRef
          // against what it just wrote — but that ref is assigned in an
          // effect, and effects are flushed after paint. An edit that lands
          // while a save is in flight can therefore still be invisible to the
          // loop's last check, and the debounced pass that would have caught
          // it has already fired and returned because a save was running. The
          // change then belongs to nobody.
          //
          // Deleting is where that goes from an unsaved edit to a resurrected
          // row: a show only leaves the server when a save actually runs, so a
          // deletion dropped here comes back on the next load.
          if ((settledClean || activeSessionRef.current !== currentSession) && activeSessionRef.current && latestShowsRef.current !== savedShowsRef.current) {
            setSaveRetryTick((t) => t + 1);
          }
        }
      })();
    }, 1000); // Debounce saves

    return () => clearTimeout(timeout);
  }, [shows, session, reviewing, saveRetryTick, writePending]);

  /**
   * Take a freshly entered password and turn it into a stored session.
   *
   * This is the only place the raw password exists, and it does not outlive
   * this call: the keys and the auth hash are derived here, and those derived
   * values are what get held in memory and written to disk.
   */
  async function beginSession(username: string, password: string) {
    const creds = await credentialsFrom(username, password);
    await saveSession(creds);
    // Loading before the session, in the same render: the load effect only
    // flips the skeleton on after the first paint with a session, and that
    // paint showed onboarding — which then unmounted for the skeleton and came
    // back at step one, with whatever a producer had clicked or typed gone.
    setLoadingData(true);
    setSession(creds);
  }

  // Ask the browser not to evict what this device holds. Without it, storage
  // is "best effort": Safari clears a site's data after a week unopened and
  // Chrome sheds it under disk pressure — and the held copy of unsaved work
  // is exactly what goes. Granted silently for an installed app; a no-op
  // where unsupported.
  useEffect(() => {
    if (!session) return;
    void navigator.storage?.persist?.().catch(() => undefined);
  }, [session]);

  /**
   * Bring back a whole earlier save. A restore is itself a save, so the
   * version being replaced is snapshotted first — there is always a way back
   * from a restore, including from a wrong one.
   */
  async function handleListSnapshots(): Promise<Snapshot[]> {
    if (!session) return [];
    return listSnapshots(session);
  }

  async function handleRestoreSnapshot(snapshot: Snapshot): Promise<void> {
    if (!session) return;
    if (snapshot.kind === 'shows') {
      const loaded = await loadShowsSnapshot(session, snapshot.at);
      unreadableRowsRef.current = loaded.unreadable;
      setUnreadableCount(loaded.unreadable.length);
      const shared = reconcileRolodexProfiles(latestSettingsRef.current.potentialComics, loaded.shows.map(show => stripLegacyShowMedia(show)));
      const restored = shared.shows;
      if (shared.comics !== latestSettingsRef.current.potentialComics) {
        const updated = { ...latestSettingsRef.current, potentialComics: shared.comics };
        setSettings(updated);
        saveSettings(updated);
      }
      latestShowsRef.current = restored;
      setShows(restored);
      writePending(PENDING_SHOWS_KEY, session.username, restored);
      setHasLocalCopy(true);
      // Bringing a version back retracts every deletion it undoes. A show in
      // the restored list that is still on the deleted record would be read
      // as deliberately deleted and dropped again on the next launch.
      const back = new Set(restored.map((show) => show.id));
      const record = settings.deletedShowIds ?? [];
      if (record.some((id) => back.has(id))) {
        const updated = { ...latestSettingsRef.current, deletedShowIds: record.filter((id) => !back.has(id)) };
        setSettings(updated);
        saveSettings(updated);
      }
      return;
    }
    const restored = stripLegacySettingsMedia(await loadSettingsSnapshot(session, snapshot.at));
    setSettings(restored);
    saveSettings(restored);
  }

  async function handleSignIn(username: string, password: string) {
    setAuthError('');
    setAuthLoading(true);

    try {
      const isValid = await authenticateUser(username, password);

      if (!isValid) {
        setAuthError('Invalid username or password');
        return;
      }

      await beginSession(username, password);
    } catch (error) {
      console.error('Sign in failed:', error);
      setAuthError(
        error instanceof ServerNotConfiguredError
          ? "The server isn't connected to the database yet. Check the deployment's environment variables."
          // "Try again" is the one thing that does not help here, and the
          // password may well have been right.
          : (error as ApiError).status === 429
            ? 'Too many attempts. Wait a few minutes, then try again.'
            : 'Failed to sign in. Please try again.',
      );
    } finally {
      setAuthLoading(false);
    }
  }

  async function handleSignUp(username: string, password: string) {
    setAuthError('');
    setAuthLoading(true);

    try {
      await createAccount(username, password);
      await beginSession(username, password);
    } catch (error) {
      console.error('Sign up failed:', error);
      const message = error instanceof Error ? error.message : '';
      if (error instanceof ServerNotConfiguredError) {
        setAuthError(
          "The server isn't connected to the database yet. Check the deployment's environment variables.",
        );
      } else if (message === 'ACCOUNT_EXISTS') {
        setAuthError('Account already exists. Please sign in.');
      } else if ((error as ApiError).status === 429) {
        setAuthError('Too many attempts. Wait a few minutes, then try again.');
      } else {
        setAuthError('Failed to create account. Please try again.');
      }
    } finally {
      setAuthLoading(false);
    }
  }

  function handleLogout() {
    // Co-producer view never touches an account's session or drafts.
    if (isReviewMode()) {
      leaveCoproducerView();
      return;
    }
    if (session && dataLoaded.current) {
      if (latestShowsRef.current !== savedShowsRef.current) writePending(PENDING_SHOWS_KEY, session.username, latestShowsRef.current);
    }
    endSession();
  }

  /**
   * Delete the account for good, then leave nothing of it on this device:
   * the drafts held for it in every tab, its viewer-link keys, what was noted
   * about its saves and backups, and the session itself. Throws, with nothing
   * deleted anywhere, when the server refused — and when no answer came at
   * all, after which a refused credential is taken as the delete having gone
   * through (see unansweredDeletionRef).
   */
  async function handleDeleteAccount(): Promise<void> {
    if (!session) return;
    const deleting = session;
    const tokens = accountTokens(latestShowsRef.current, latestSettingsRef.current);
    try {
      await deleteAccount(session, tokens);
    } catch (error) {
      // Refused because an earlier delete, never answered, went through: the
      // credential listener has let go of the account already.
      if (activeSessionRef.current !== deleting) return;
      const status = (error as ApiError).status;
      unansweredDeletionRef.current = status === undefined ? { session: deleting, tokens } : null;
      throw error;
    }
    forgetDeletedAccount(deleting, tokens);
  }

  // An account this tab asked to delete and never heard back about, with the
  // links it named. On venue wifi the delete can commit and its answer be
  // lost; every request after that is refused, and the refusal signed out
  // with a promise that unsaved changes would save on signing back in — to
  // an account that no longer existed, its drafts and link keys left here.
  const unansweredDeletionRef = useRef<{ session: Session; tokens: string[] } | null>(null);

  function forgetDeletedAccount(gone: Session, tokens: string[]) {
    unansweredDeletionRef.current = null;
    // Ended first, so a save still in flight stands down rather than parking
    // a fresh draft for an account that is gone.
    endSession();
    pendingStore.clear(PENDING_SHOWS_KEY, gone.username);
    pendingStore.clear(PENDING_SETTINGS_KEY, gone.username);
    forgetAccountNotes(gone.username);
    forgetGuide(gone.username);
    for (const token of tokens) forgetViewerKey(token);
  }

  /** Back to the sign-in screen, holding nothing of the account that left. */
  function endSession() {
    ++settingsSaveSeqRef.current;
    activeSessionRef.current = null;
    setSession(null);
    clearSession();
    dataLoaded.current = false;
    setSettingsLoaded(false);
    setShows([]);
    // Straight to the defaults, not through setSettings, which applies only
    // what differs from this render's copy of the settings. Signed out by a
    // refused credential, that copy came from the render the session began
    // in — the defaults themselves — so nothing differed, and the account
    // that left stayed in state behind the sign-in screen, for the next
    // account signed in here to be merged into.
    resolvedSettingsRef.current = new WeakMap();
    latestSettingsRef.current = DEFAULT_SETTINGS;
    setSettingsState(DEFAULT_SETTINGS);
    setProfilePhotos({});
    setFreshLink(null);
    setShowsPeriod('upcoming');
    setShowsFocus(null);
    setSearchQuery('');
    setView('list');
    setSelectedShow(null);
    setShowForm(false);
    setAuthError('');
    setSignedOutAs('');
    // Everything the status rail knows belongs to the account that just left.
    // A conflict on one producer's show had the pill stuck on "Needs you" and
    // their banner on screen for the co-producer who signed in next, and
    // markSynced would not say "saved" for the new account until one of its
    // own saves happened to clear the flags.
    savedShowsRef.current = null;
    unreadableRowsRef.current = [];
    showSaveConflictRef.current = false;
    settingsSaveFailedRef.current = false;
    retryDelayRef.current = 5000;
    setUnreadableCount(0);
    setSaveError(null);
    setLoadError(null);
    setRecoveryNotice(null);
    setSyncState('saved');
    setHasLocalCopy(false);
    setLocalBackupFailed(false);
    // A save still on its way stands down for a session that is not its own,
    // busy flag included, so a session ended mid-save — its own PUT refused,
    // or Log out pressed — left Save and Finish disabled for the next one.
    setSettingsSaving(false);
    setOnboardingSaving(false);
  }

  /**
   * The server no longer accepts this session's credential.
   *
   * Usually a session saved by an earlier build, on an account that has since
   * signed in somewhere else and moved to the per-account credential. Nothing
   * this device can send fixes that without the password, and every save would
   * be refused until then. So it signs out, the same way as signing out by
   * hand: unsaved edits stay on this device, filed under the account, and the
   * next sign-in to it brings them back and saves them.
   */
  function handleCredentialRefused() {
    const username = session?.username ?? '';
    handleLogout();
    setSignedOutAs(username);
    setAuthError("You've been signed out on this device. Sign in again to carry on. Changes that hadn't saved yet are kept here and will save once you're back in.");
  }

  // Every producer route reports a refused credential through one listener.
  // Only this session's own credential counts: a refusal of an earlier
  // session's, from a request still in flight when it ended, must not sign
  // out the session that replaced it.
  //
  // Never while Run Show is open. The usual cause is the producer signing in
  // on a second device, and at a venue that happens during the show: signing
  // out here would take the board down with it, cue, clock and walk-ons. The
  // refused saves are held on this device as they always are, every one of
  // them is refused again on its next retry, and the first refusal after the
  // show is closed signs out.
  useEffect(() => {
    if (!session) return;
    const current = session;
    onCredentialRefused((credential) => {
      if (credential !== current.authHash || activeSessionRef.current !== current) return;
      // Refused after a delete this tab never heard back about: that delete
      // went through, and there is no account left to sign back in to.
      const deletion = unansweredDeletionRef.current;
      if (deletion?.session === current) {
        forgetDeletedAccount(current, deletion.tokens);
        return;
      }
      if (document.querySelector('.run-show')) return;
      handleCredentialRefused();
    });
    return () => onCredentialRefused(null);
    // handleCredentialRefused and forgetDeletedAccount are redeclared every
    // render, but they close over nothing mutable except `session`, this
    // effect's only dependency, and refs. Listing them would re-register the
    // listener on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session]);

  /**
   * Download a plain-JSON copy of everything. The one guarantee that doesn't
   * depend on this app, this device, or this server still being around — so
   * it's reachable from the status pill on every screen, not just Settings.
   */
  async function handleDownloadBackup() {
    if (isReviewMode()) {
      reviewValue.ask({ kind: 'download', action: { type: 'backup' } });
      return;
    }
    if (!session) return;
    try {
      const backup = await exportUserData(session, { shows: latestShowsRef.current, unreadable: unreadableRowsRef.current, settings,
        recoveryDrafts: [
          ...pendingStore.list(PENDING_SHOWS_KEY, session.username, heldCopyLock(session)).map(p => ({ kind: 'shows', at: p.at, data: p.data })),
          ...pendingStore.list(PENDING_SETTINGS_KEY, session.username, heldCopyLock(session)).map(p => ({ kind: 'settings', at: p.at, data: p.data })),
        ],
      });
      const outcome = await deliverFile(backup, `showrunner-backup-${new Date().toISOString().slice(0, 10)}.json`);
      const problem = deliveryProblem(outcome);
      if (problem) setSaveError(problem);
      // Recorded only once the file reached them. In the iOS app it goes
      // through the share sheet, and a sheet closed without saving leaves
      // them with no copy, whatever the settings page would then have said.
      if (!isDelivered(outcome)) return;
      const at = new Date().toISOString();
      writeLastExport(session.username, at);
      setLastBackupAt(at);
      setBackupNudgeDismissed(true);
    } catch (error) {
      console.error('Failed to export backup:', error);
      setSaveError("Couldn't build your backup file. Check your connection and try again.");
    }
  }

  async function handleCompleteOnboarding(data: { brandName: string; showTypes: string[] }) {
    // Never onto an account that has not been read: the merge below would
    // start from the defaults and save them over whatever is really there.
    if (!session || !dataLoaded.current || isReviewMode()) return;
    const savingSession = session;
    setOnboardingSaving(true);
    // A new account on this device: the Shows list offers the tour and the
    // setup page, once. Kept on the device, not in the account (guideStore).
    updateGuide(session.username, (guide) => (guide.offer === 'unset' ? { ...guide, offer: 'show' } : guide));
    // Merge onto whatever loaded for this account so we never clobber existing data.
    const updatedSettings: AppSettings = {
      ...settings,
      brandName: data.brandName || settings.brandName,
      showTypes: data.showTypes,
      onboarded: true,
    };
    try {
      writePending(PENDING_SETTINGS_KEY, session.username, updatedSettings);
      const acknowledge = pendingStore.capture(PENDING_SETTINGS_KEY, session.username);
      // This save supersedes any older one still retrying in the background,
      // as every saveSettings call does — otherwise that retry wakes after
      // this one lands and writes its older snapshot over it.
      ++settingsSaveSeqRef.current;
      await saveEncryptedSettings(updatedSettings, session);
      acknowledge();
      if (activeSessionRef.current !== savingSession) return;
      setSettings(updatedSettings);
    } catch (error) {
      if (activeSessionRef.current !== savingSession) return;
      console.error('Failed to save onboarding:', error);
      setSettings(updatedSettings);
      saveSettings(updatedSettings);
    } finally {
      if (activeSessionRef.current === savingSession) setOnboardingSaving(false);
    }
  }

  async function handleSaveSettings(updatedSettings: AppSettings) {
    // Never onto an account that has not been read, as for onboarding.
    if (!session || !dataLoaded.current) return;
    if (isReviewMode()) {
      // Into the working copy, then straight to the review: the dialog is
      // opened after this commit, so it describes these settings.
      setSettings(updatedSettings);
      capture.requestReview();
      setView('list');
      return;
    }
    const savingSession = session;

    setSettingsSaving(true);
    try {
      writePending(PENDING_SETTINGS_KEY, session.username, updatedSettings);
      const acknowledge = pendingStore.capture(PENDING_SETTINGS_KEY, session.username);
      // Supersede any older save still retrying in the background. Offline,
      // a Rolodex edit's retry slept a minute; wifi came back, the Settings
      // page saved a new brand name, and the retry then woke and wrote its
      // older snapshot over the top — with the pill saying saved.
      ++settingsSaveSeqRef.current;
      await saveEncryptedSettings(updatedSettings, session);
      acknowledge();
      if (activeSessionRef.current !== savingSession) return;
      settingsSaveFailedRef.current = false;
      setHasLocalCopy(latestShowsRef.current !== savedShowsRef.current);
      if (!showSaveConflictRef.current) setSaveError(null);
      setSettings(updatedSettings);
      markSynced(session.username);
      setView('list');
    } catch (error) {
      if (activeSessionRef.current !== savingSession) return;
      console.error('Failed to save settings:', error);
      // Never make someone retype what they just entered. Keep their edits in
      // the app and hand them to the retrying saver, which backs them up on
      // this device and keeps trying — the status pill reports where they are.
      setSettings(updatedSettings);
      saveSettings(updatedSettings);
      setView('list');
    } finally {
      if (activeSessionRef.current === savingSession) setSettingsSaving(false);
    }
  }

  function handleCreateShow(data: Omit<Show, 'id' | 'createdAt' | 'updatedAt'>): Show {
    const newShow: Show = {
      ...data,
      id: generateId(),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      // `scenes` comes through from the form and is undefined unless its box
      // was ticked. An undefined list is what marks a show as never having
      // asked for the section; seeding an empty array unconditionally made
      // every new show read as opted in, which is why it is the form's choice
      // to make and not this function's.
    };
    const shared = reconcileRolodexProfiles(latestSettingsRef.current.potentialComics, [newShow, ...latestShowsRef.current]);
    latestShowsRef.current = shared.shows;
    setShows(shared.shows);
    if (shared.comics !== latestSettingsRef.current.potentialComics) {
      const updated = { ...latestSettingsRef.current, potentialComics: shared.comics };
      setSettings(updated);
      saveSettings(updated);
    }
    setShowForm(false);
    // Drop the user straight into the new show so create → populate is continuous.
    setShowsPeriod('upcoming');
    setShowsFocus(null);
    setSearchQuery('');
    setSelectedShow(newShow);
    setView('detail');
    return newShow;
  }

  function handleDuplicateShow(id: string) {
    const original = shows.find((s) => s.id === id);
    if (!original) return;
    setShows((prev) => [duplicateShow(original), ...prev]);
  }

  /**
   * Book a run of the same show on the dates given.
   *
   * Real shows, not a stored rule: a booked night gets edited constantly —
   * someone drops out, the venue moves, a holiday shifts it a week — and each
   * of these can be edited like any other show. See utils/recurrence.ts.
   */
  function handleRepeatShow(id: string, dates: string[]) {
    const original = shows.find((s) => s.id === id);
    if (!original || dates.length === 0) return;
    const copies = dates.map((date) => duplicateShow(original, { name: original.name, date }));
    setShows((prev) => [...copies, ...prev]);
  }

  function handleDeleteShow(id: string) {
    const showToDelete = shows.find((s) => s.id === id);
    if (!showToDelete) return;

    const remaining = shows.filter((s) => s.id !== id);
    setShows(remaining);
    // Written now, synchronously, rather than left to the next local-copy
    // timer and the 1s save debounce.
    //
    // Deleting and then switching away is one gesture on a phone, and
    // backgrounding freezes both those timers — iOS discards the page rather
    // than running them later. Every other edit lost that way is an edit the
    // user can see is missing; a lost deletion is a show that comes back.
    // localStorage is synchronous, so this lands even on the way out, and the
    // next launch restores it and re-saves it.
    if (session) {
      writePending(PENDING_SHOWS_KEY, session.username, remaining);
      setHasLocalCopy(true);
      latestShowsRef.current = remaining;
    }

    // Move to trash instead of permanent deletion — but strip embedded media
    // first and cap the trash length. Trash lives in the settings blob, which
    // has a hard request-size ceiling; a full show copy (with base64 audio)
    // can make settings permanently unsavable.
    const deletedItem = makeTrashItem(showToDelete, shows, generateId(), new Date().toISOString());

    // Anything pushed past the cap is gone for good — it can no longer be
    // restored — so its uploads go with it rather than outliving every trace
    // of the show they belonged to.
    const nextTrash = [deletedItem, ...(settings.trash || [])];
    const evicted = nextTrash.slice(MAX_TRASH_ITEMS);
    const updatedSettings = {
      ...settings,
      trash: nextTrash.slice(0, MAX_TRASH_ITEMS),
      // The deletion outlives the restorable copy. A device's held copy of
      // unsaved work never expires now, so once this show fell off the end of
      // the trash there was nothing left to stop an old held copy putting it
      // back. An id costs 36 bytes; the show it stands for costs kilobytes.
      deletedShowIds: [id, ...(settings.deletedShowIds ?? []).filter((x) => x !== id)].slice(
        0,
        MAX_DELETED_SHOW_IDS,
      ),
    };
    setSettings(updatedSettings);
    if (session) {
      saveSettings(updatedSettings);
    }
    if (evicted.length > 0) {
      releaseShowMedia(evicted.map((t) => t.data), remaining, updatedSettings);
    }
  }


  /**
   * Free the uploads a permanently-removed show was the last owner of.
   *
   * Called with the state that will exist *after* the removal, so a file that
   * is about to become unreachable is seen as unreachable. Anything another
   * show, the music library, the Rolodex or a still-restorable trash item
   * points at is left alone — sharing is normal here, because duplicating a
   * show copies its media ids rather than the files.
   *
   * Best-effort by design: a failed delete leaves a file behind, which costs
   * storage, while blocking the removal on it would cost the user the thing
   * they asked for.
   */
  function releaseShowMedia(
    removed: Show[],
    remainingShows: Show[],
    remainingSettings: AppSettings,
  ) {
    const candidates = removed.flatMap(showMediaRefs);
    for (const ref of orphanedRefs(candidates, remainingShows, remainingSettings)) {
      deleteMedia(ref);
    }
    // The viewer link, and the soundboard audio published under it, live under
    // the show's token rather than in the media store, so they need their own
    // sweep. Withdrawing the link gives its place among the account's links
    // back — see api/_lib/linkStorage.ts. A show still here, or still in the
    // trash, under the same token is still using it.
    if (session) {
      const kept = new Set([
        ...remainingShows.map((show) => show.viewToken),
        ...(remainingSettings.trash ?? []).map((item) => item.data?.viewToken),
      ]);
      for (const show of removed) {
        if (show.viewToken && !kept.has(show.viewToken)) {
          void withdrawLiveView(show.viewToken, session).catch(() => {});
        }
      }
    }
  }

  /** Put a trashed show back in the list. */
  function handleRestoreShow(trashId: string) {
    const item = (settings.trash || []).find((t) => t.id === trashId);
    if (!item) return;

    // A show deleted on this device may already have been restored elsewhere —
    // don't create a duplicate if it's somehow back in the list.
    const current = latestSettingsRef.current;
    // Back where it sat in the list, not on top as if it were new.
    const candidates = restoreIntoList(item, latestShowsRef.current);
    const shared = reconcileRolodexProfiles(current.potentialComics, candidates);
    latestShowsRef.current = shared.shows;
    setShows(shared.shows);
    // Written now, as a deletion is: the trash entry is about to be saved
    // away, and a restore lost to a backgrounded tab would leave the show in
    // neither place.
    if (session) {
      writePending(PENDING_SHOWS_KEY, session.username, shared.shows);
      setHasLocalCopy(true);
    }
    const updatedSettings = {
      ...current,
      potentialComics: shared.comics,
      trash: (current.trash || []).filter(t => t.id !== trashId),
      deletedShowIds: (current.deletedShowIds ?? []).filter(id => id !== item.data.id),
    };
    setSettings(updatedSettings);
    saveSettings(updatedSettings);
  }

  /** Remove one item from the trash for good. */
  function handleDeleteForever(trashId: string) {
    const item = (settings.trash || []).find((t) => t.id === trashId);
    const updatedSettings = {
      ...settings,
      trash: (settings.trash || []).filter((t) => t.id !== trashId),
    };
    setSettings(updatedSettings);
    saveSettings(updatedSettings);
    if (item?.data) releaseShowMedia([item.data], shows, updatedSettings);
  }

  function handleUpdateMusicLibrary(musicLibrary: MusicTrack[]) {
    const updatedSettings = { ...settings, musicLibrary };
    setSettings(updatedSettings);
    saveSettings(updatedSettings);
  }

  function handleEmptyTrash() {
    const emptied = (settings.trash || []).map((t) => t.data).filter(Boolean);
    const updatedSettings = { ...settings, trash: [] };
    setSettings(updatedSettings);
    saveSettings(updatedSettings);
    if (emptied.length > 0) releaseShowMedia(emptied, shows, updatedSettings);
  }


  /**
   * Sweep files earlier versions of the app left behind.
   *
   * Deletion only started freeing uploads recently, so an account carries the
   * audio and headshots of every show deleted before that — unreachable, and
   * invisible to anything but a scan like this one. The server cannot do it
   * alone: what points at a file lives inside the user's encrypted blobs, so
   * only the browser can tell used from unused.
   *
   * Gated on `dataLoaded`, and that gate is the whole safety of it. A client
   * that failed to load would see no references at all and cheerfully delete
   * every file in the account.
   *
   * Judged against the account as the server holds it now, not against what
   * this tab loaded. A laptop left open since the afternoon has no idea about
   * the headshots the phone uploaded to a new show at three, and it called
   * them unused. Re-reading only works once this tab has nothing of its own
   * still on the way to the server, so the sweep waits for that; and a row
   * this device cannot read may point at anything, so it stops the sweep.
   */
  async function handleSweepMedia(dryRun: boolean): Promise<SweepReport> {
    if (!session || !dataLoaded.current) {
      throw new Error('Your shows are still loading. Try again in a moment.');
    }
    if (savingRef.current || latestShowsRef.current !== savedShowsRef.current || settingsSaveFailedRef.current) {
      throw new Error("Some of your changes haven't saved yet. Wait for the pill to say Saved, then try again.");
    }
    const [loaded, loadedSettings] = await Promise.all([
      loadEncryptedShows(session, false),
      loadEncryptedSettings(session, false),
    ]);
    if (loaded.unreadable.length > 0) {
      throw new Error("Some shows couldn't be opened on this device, so their files can't be told apart from unused ones. Nothing has been removed.");
    }
    return sweepUnusedMedia(loaded.shows, loadedSettings, session, { dryRun });
  }

  function saveSettings(updatedSettings: typeof settings) {
    // Settings that were never loaded are the defaults plus one edit, and the
    // settings request can succeed while the shows request fails — leaving a
    // baseline that lets that save through over the whole real account.
    if (!session || !dataLoaded.current || isReviewMode()) return;
    updatedSettings = resolvedSettingsRef.current.get(updatedSettings) ?? updatedSettings;
    const currentSession = session;
    // Each call supersedes any still-retrying older one, so a stale snapshot
    // can never land after (and clobber) a newer save.
    const seq = ++settingsSaveSeqRef.current;
    settingsSaveFailedRef.current = true;
    setHasLocalCopy(writePending(PENDING_SETTINGS_KEY, currentSession.username, updatedSettings));
    setSyncState(prev => prev === 'blocked' ? prev : 'saving');
    void (async () => {
      // Retry with backoff until the save lands; back the data up locally in
      // the meantime so a closed tab can't lose it.
      let delay = 5000;
      const toSave = updatedSettings;
      while (seq === settingsSaveSeqRef.current) {
        try {
          const acknowledge = pendingStore.capture(PENDING_SETTINGS_KEY, currentSession.username);
          await saveEncryptedSettings(toSave, currentSession);
          acknowledge();
          if (seq === settingsSaveSeqRef.current) {
            settingsSaveFailedRef.current = false;
            // The settings' copy is let go of; unsaved shows keep theirs.
            setHasLocalCopy(latestShowsRef.current !== savedShowsRef.current);
            if (!showSaveConflictRef.current) setSaveError(null);
            markSynced(currentSession.username);
          }
          return;
        } catch (err) {
          console.error('Failed to save settings:', err);
          if (seq !== settingsSaveSeqRef.current) return;
          const tooLarge =
            err instanceof PayloadTooLargeError ||
            (err as { status?: number })?.status === 413;
          if ((err as { code?: string })?.code === 'save_conflict') {
            setSyncState('blocked');
            // As with shows: the same version blocks every later settings
            // save on this device, and only a reload moves past it.
            setSaveError('Settings changed in another tab or device. Your edits are kept on this device. Nothing more will save until you reload this page: download a backup first, then reload, and your edits are kept under Earlier versions in Settings.');
            return;
          }
          if (tooLarge) {
            setHasLocalCopy(writePending(PENDING_SETTINGS_KEY, currentSession.username, toSave));
            setSyncState('blocked');
            setSaveError(
              err instanceof PayloadTooLargeError
                ? err.message
                : 'Your settings are too large to save — usually an over-full trash. Empty the trash to fix it.',
            );
            return;
          }
          setHasLocalCopy(writePending(PENDING_SETTINGS_KEY, currentSession.username, toSave));
          // Same as shows: a retry in progress is not an error to shout about.
          setSyncState(navigator.onLine ? 'retrying' : 'offline');
          await new Promise((resolve) => setTimeout(resolve, delay));
          delay = Math.min(delay * 2, 60_000);
        }
      }
    })();
  }

  function handleAddPotentialComic() {
    const trimmedName = newComicName.trim();
    const trimmedNotes = newComicNotes.trim();
    if (!trimmedName || !session) return;

    const newComic: PotentialComic = {
      id: generateId(),
      name: trimmedName,
      notes: trimmedNotes || undefined,
    };

    const updatedSettings = {
      ...settings,
      potentialComics: [newComic, ...settings.potentialComics],
    };

    setSettings(updatedSettings);
    saveSettings(updatedSettings);
    setNewComicName('');
    setNewComicNotes('');
  }

  /** Co-producer view: someone new for the Rolodex, with all a request may say about them (NewComicForm). */
  function handleProposeComic(entry: NewComicEntry) {
    if (!session) return;
    const updatedSettings = {
      ...settings,
      potentialComics: [{ id: generateId(), ...entry }, ...settings.potentialComics],
    };
    setSettings(updatedSettings);
    saveSettings(updatedSettings);
  }

  function handleAddEmailToList() {
    const trimmed = newListEmail.trim();
    if (!trimmed || !session) return;

    // Don't store the same address twice.
    const exists = settings.emailList.some(
      (entry) => entry.email.toLowerCase() === trimmed.toLowerCase()
    );
    if (exists) {
      setNewListEmail('');
      return;
    }

    const updatedSettings = {
      ...settings,
      emailList: [
        { id: generateId(), email: trimmed, addedAt: new Date().toISOString() },
        ...settings.emailList,
      ],
    };

    setSettings(updatedSettings);
    saveSettings(updatedSettings);
    setNewListEmail('');
  }

  function handleRemoveEmailFromList(id: string) {
    if (!session) return;

    const updatedSettings = {
      ...settings,
      emailList: settings.emailList.filter((entry) => entry.id !== id),
    };

    setSettings(updatedSettings);
    saveSettings(updatedSettings);
  }

  function handleSavePerformerToRolodex(comic: PotentialComic, fromSample = false) {
    if (!session) return;
    const current = latestSettingsRef.current;
    const next = { ...current, potentialComics: saveToRolodex(current.potentialComics, comic, fromSample) };
    setSettings(next);
    saveSettings(next);
  }

  // The profile link just made, shown on its row until the producer moves on.
  const [freshLink, setFreshLink] = useState<{ contactId: string; url: string } | null>(null);
  const [linkBusyFor, setLinkBusyFor] = useState<string | null>(null);
  const [linkErrorFor, setLinkErrorFor] = useState<string | null>(null);
  const [linkError, setLinkError] = useState<string | null>(null);
  // Headshots that came back with a reply, opened once and kept by token.
  // '' means "fetched, there was none", so a missing photo is not refetched
  // on every render.
  const [profilePhotos, setProfilePhotos] = useState<Record<string, string>>({});
  // Bumped to fetch again a headshot that failed to load — venue wifi — so
  // "there was none" is not the last word on it for the rest of the session.
  const [photoRetryTick, setPhotoRetryTick] = useState(0);
  function retryProfilePhoto(token: string) {
    setProfilePhotos(prev => {
      const next = { ...prev };
      delete next[token];
      return next;
    });
    setPhotoRetryTick(t => t + 1);
  }
  const photoTokens = (settings.profileRequests ?? [])
    .filter(r => r.submitted?.photoChunks)
    .map(r => r.token)
    .join('|');
  useEffect(() => {
    if (!session) return;
    let cancelled = false;
    (async () => {
      for (const r of settings.profileRequests ?? []) {
        if (!r.submitted?.photoChunks || profilePhotos[r.token] !== undefined) continue;
        const url = await fetchProfilePhoto(r, session);
        if (cancelled) return;
        setProfilePhotos(prev => ({ ...prev, [r.token]: url ?? '' }));
      }
    })();
    return () => { cancelled = true; };
    // Keyed on which replies carry a photo, not on the settings object.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [photoTokens, photoRetryTick, session]);

  /**
   * Ask someone for their own details.
   *
   * Makes the link, files the request, and copies the link where the clipboard
   * allows — the producer's next move is always to send it. Shown on the row
   * regardless, because a link you cannot see is a link you cannot paste.
   */
  async function handleRequestDetails(comic: PotentialComic) {
    if (!session) return;
    if (isReviewMode()) {
      // Asked for: the owner's app makes the link if the owner approves.
      reviewValue.ask({ kind: 'share', action: { type: 'profile-link', contactId: comic.id } });
      return;
    }
    setLinkBusyFor(comic.id);
    setLinkErrorFor(null);
    try {
      const request = await createProfileLink(
        { name: comic.name, contactId: comic.id },
        settings.brandName,
        session,
      );
      const url = profileUrl(window.location.origin, request.token, request.key);
      const updatedSettings = {
        ...settings,
        profileRequests: [request, ...(settings.profileRequests ?? [])],
      };
      setSettings(updatedSettings);
      saveSettings(updatedSettings);
      setFreshLink({ contactId: comic.id, url });
      try { await copyText(url); } catch { /* shown on the row anyway */ }
    } catch (err) {
      // Venue wifi, usually. Nothing was filed, so the row goes back to
      // offering the ask rather than pretending a link exists somewhere.
      setLinkErrorFor(comic.id);
      setLinkError(isLinkStorageFull(err)
        ? LINK_STORAGE_FULL_MESSAGE
        : 'That link could not be made. Check your connection and try again.');
    } finally {
      setLinkBusyFor(null);
    }
  }

  /** The link still out asking this person, as filed, if there is one. */
  function waitingProfileRequest(comic: PotentialComic) {
    return (settings.profileRequests ?? []).find(r => r.contactId === comic.id && !r.submitted);
  }

  /**
   * Take a link back before it is answered.
   *
   * The only way out of "Asked for details" used to be the answer arriving.
   * A link sent to the wrong number, or never sent at all, kept the ask off
   * the row for good. Withdrawing stops the link working and drops just that
   * one request — answered replies stay where they are — so the ask comes
   * back and a fresh link can be made.
   */
  async function handleWithdrawDetails(comic: PotentialComic) {
    if (!session) return;
    const request = waitingProfileRequest(comic);
    if (!request) return;
    setLinkErrorFor(null);
    try {
      await revokeProfileLink(request, session);
    } catch {
      // Still out asking: a link the server did not retire is a link that
      // still works, and the row must not pretend otherwise.
      setLinkErrorFor(comic.id);
      setLinkError('That link could not be withdrawn. Check your connection and try again.');
      return;
    }
    const current = latestSettingsRef.current;
    const updatedSettings = {
      ...current,
      profileRequests: (current.profileRequests ?? []).filter(r => r.token !== request.token),
    };
    setSettings(updatedSettings);
    saveSettings(updatedSettings);
    setFreshLink(link => (link?.contactId === comic.id ? null : link));
  }

  /**
   * What an answered link would change on its person's profile.
   *
   * Returned even when the answer changes nothing — every answer they gave
   * was blank or already on file — so the row can say so and let the link go.
   * Otherwise it sits "answered" forever with nothing to press and no way to
   * ask again.
   */
  function pendingProfileImport(comic: PotentialComic) {
    const request = (settings.profileRequests ?? []).find(
      r => r.contactId === comic.id && r.submitted,
    );
    if (!request?.submitted) return null;
    const changes = profileChanges(comic, profileFromAnswers(request.submitted.fields));
    // Always offered, never applied on its own. This used to be withheld
    // whenever the profile had any picture, so a headshot someone sent to
    // replace an old one was never shown and was thrown away on Skip. The
    // producer decides; the row says it replaces the current photo.
    const photo = profilePhotos[request.token] || undefined;
    return { request, changes, photo };
  }

  /** File their answers — and their photo, into the media store — and retire the link. */
  async function handleImportProfile(comic: PotentialComic) {
    const pending = pendingProfileImport(comic);
    if (!pending || !session) return;

    // The headshot arrives as a data URL under the link's key; filing it means
    // putting it into the producer's media store, where every other photo
    // lives. A photo that will not store is a failure said out loud, not a
    // silent absence — the producer would otherwise believe the flyer has a
    // face.
    let photoRef: string | undefined;
    let photoFailed = false;
    if (pending.photo) {
      try {
        const file = dataUrlToFile(pending.photo, `${comic.name.trim() || 'headshot'}.jpg`);
        if (!file) photoFailed = true;
        else photoRef = await uploadMedia(file);
      } catch {
        photoFailed = true;
      }
    } else if ((pending.request.submitted?.photoChunks ?? 0) > 0) {
      // They sent one, but it never loaded here — so the row said nothing
      // about a headshot, and importing went on to throw it away unseen.
      photoFailed = true;
      retryProfilePhoto(pending.request.token);
    }

    const next = applyProfileChanges(comic, pending.changes);
    // The link is retired, and its photo dropped from the server, only once
    // the headshot is filed or there was none. Retired after a photo that did
    // not load or store, the only copy of what the performer sent was gone,
    // and the sealed link could not be sent again. Kept, the import can be
    // tried again — or the reply skipped, on purpose.
    handleUpdateRolodexComic(photoRef ? { ...next, photo: photoRef } : next, photoFailed ? {} : {
      profileRequests: (settings.profileRequests ?? []).filter(r => r.token !== pending.request.token),
    });
    if (!photoFailed) retireProfileLink(pending.request, session);

    setLinkErrorFor(photoFailed ? comic.id : null);
    setLinkError(photoFailed
      ? `${comic.name}'s details were saved, but their headshot could not be ${pending.photo ? 'stored' : 'loaded'}. Try again, or skip it.`
      : null);
  }

  /**
   * Wave a reply off. The link is retired, not hidden: a skipped reply that
   * stayed on file would keep "Ask for details" off the row for good, when
   * declining an answer is the moment you most want to be able to ask again.
   */
  function handleSkipProfile(comic: PotentialComic) {
    const pending = pendingProfileImport(comic);
    if (!pending || !session) return;
    const updatedSettings = {
      ...settings,
      profileRequests: (settings.profileRequests ?? []).filter(r => r.token !== pending.request.token),
    };
    setSettings(updatedSettings);
    saveSettings(updatedSettings);
    retireProfileLink(pending.request, session);
  }

  /**
   * Withdraw a link that is coming off file, on the server too. Dropping it
   * from settings alone left the request, the performer's answers with it,
   * holding a place among the account's links for good: nothing on file
   * named it any more, so nothing could ever withdraw it. Best effort; the
   * photo goes even when the withdrawal does not.
   */
  function retireProfileLink(request: ProfileRequest, creds: Session) {
    void revokeProfileLink(request, creds).catch(() => deleteProfilePhoto(request, creds));
  }

  function handleUpdateRolodexComic(edited: PotentialComic, extra: Partial<AppSettings> = {}) {
    if (!session) return;
    // Edited in the Rolodex itself: theirs now, whichever show filed them.
    const updated = withoutSampleMark(edited);
    const current = latestSettingsRef.current;
    const before = current.potentialComics.find(c => c.id === updated.id);
    const updatedSettings = {
      ...current, ...extra,
      potentialComics: current.potentialComics.map(c => c.id === updated.id ? updated : c),
    };
    // "Remove photo" is the one edit that has to reach every booking as a
    // clear; a merely missing photo does not (see RolodexSyncOptions).
    const clearedPhotos = before?.photo && !updated.photo ? new Set([updated.id]) : undefined;
    setSettings(updatedSettings, { clearedPhotos });
    saveSettings(updatedSettings);
  }

  /** Save the current run-of-show as a reusable template (account-wide). */
  function handleSaveScheduleTemplate(name: string, items: ScheduleTemplateItem[]) {
    if (!session) return;
    const updatedSettings: AppSettings = {
      ...settings,
      scheduleTemplates: [
        { id: generateId(), name, items, createdAt: new Date().toISOString() },
        ...(settings.scheduleTemplates || []),
      ],
    };
    setSettings(updatedSettings);
    saveSettings(updatedSettings);
  }

  function handleDeleteScheduleTemplate(id: string) {
    if (!session) return;
    const updatedSettings: AppSettings = {
      ...settings,
      scheduleTemplates: (settings.scheduleTemplates || []).filter((t) => t.id !== id),
    };
    setSettings(updatedSettings);
    saveSettings(updatedSettings);
  }

  function handleRemovePotentialComic(id: string) {
    if (!session) return;

    const removed = settings.potentialComics.find((comic) => comic.id === id);
    // Their profile links go with them, answered or not. Kept, they belonged
    // to no row, so none could be withdrawn, and one still waiting was asked
    // about every time the Rolodex opened.
    const links = (settings.profileRequests ?? []).filter((r) => r.contactId === id);
    const updatedSettings = {
      ...settings,
      potentialComics: settings.potentialComics.filter((comic) => comic.id !== id),
      ...(links.length > 0
        ? { profileRequests: (settings.profileRequests ?? []).filter((r) => r.contactId !== id) }
        : {}),
    };

    setSettings(updatedSettings);
    saveSettings(updatedSettings);
    for (const link of links) retireProfileLink(link, session);

    // A Rolodex entry can carry a walk-on track. Filing someone onto a show
    // copies the reference rather than the audio, so this only frees it when
    // no show is still using it.
    if (removed?.walkOnMusic) {
      for (const ref of orphanedRefs([removed.walkOnMusic], shows, updatedSettings)) {
        deleteMedia(ref);
      }
    }
  }

  function handleUpdateShow(incoming: Show) {
    const currentShows = latestShowsRef.current;
    const currentSettings = latestSettingsRef.current;
    const previous = currentShows.find(s => s.id === incoming.id);
    if (!previous) return;
    const baseline = shows.find(s => s.id === incoming.id) ?? previous;
    const merged = mergeShowEdit(baseline, incoming, previous);
    let comics = currentSettings.potentialComics;
    // Comics whose headshot this edit removed on purpose, so the clear reaches
    // their other bookings too (see RolodexSyncOptions).
    const clearedPhotos = new Set<string>();
    // Existing rows edit their linked comic. Only changed personal fields go
    // upstream; a show's date, order, cues, and role stay on that show.
    if (baseline) {
      const before = new Map([...baseline.performers, ...baseline.artists].map(person => [person.id, person]));
      const currentPeople = new Set([...previous.performers, ...previous.artists].map(person => person.id));
      for (const person of [...incoming.performers, ...incoming.artists]) {
        const old = before.get(person.id);
        if (!old || !currentPeople.has(person.id)) continue;
        const comic = resolvePerformerComic(old, comics);
        if (!comic) continue;
        // A different name typed over the slot, and the drawer dropped the
        // link on the producer's say-so: a re-booking, not a rename. The old
        // entry keeps its name and its photo; reconciling below files the
        // new name on its own. Written back as a patch, this renamed the
        // entry and wiped its headshot. See reassignSlot.
        if (old.comicId && !person.comicId && slotReassigned(old, person)) continue;
        const patch = getComicProfilePatch(old, person);
        if (Object.hasOwn(patch, 'photo') && patch.photo === undefined) clearedPhotos.add(comic.id);
        if (Object.keys(patch).length) {
          comics = comics.map(c => c.id === comic.id ? { ...c, ...patch } : c);
        }
      }
      // A host picked from the Rolodex edits their entry the same way.
      comics = hostSocialEdits(baseline, incoming, comics);
    }
    // A vendor's cost is part of the recap's bottom line, so an edit to either
    // (or the two merged from different screens) brings the stored figure up
    // to date rather than leaving the one typed with the recap.
    const updated: Show = settleRecapProfit({ ...merged, updatedAt: new Date().toISOString() });
    const shared = reconcileRolodexProfiles(comics, currentShows.map(s => s.id === updated.id ? updated : s), { clearedPhotos, renamedFrom: currentSettings.potentialComics });
    const nextSettings = shared.comics === currentSettings.potentialComics
      ? currentSettings : { ...currentSettings, potentialComics: shared.comics };
    latestShowsRef.current = shared.shows;
    setShows(shared.shows);
    setSelectedShow(shared.shows.find(s => s.id === updated.id) ?? updated);
    if (nextSettings !== currentSettings) {
      setSettings(nextSettings);
      saveSettings(nextSettings);
    }
    if (previous) {
      const before = showMediaRefs(previous);
      const after = new Set(showMediaRefs(shared.shows.find(s => s.id === updated.id) ?? updated));
      const dropped = before.filter(ref => !after.has(ref));
      for (const ref of orphanedRefs(dropped, shared.shows, nextSettings)) deleteMedia(ref);
    }
  }

  function handleSelectShow(show: Show, e?: React.MouseEvent, runShow = false) {
    // Remember where the list was, so Back returns you to the show you tapped
    // rather than the top of a long grid.
    listScrollRef.current = window.scrollY;
    // Set on every selection, not just the Run Show one: leaving a show by the
    // bottom nav rather than Back doesn't clear it, and a stale flag would
    // drop the *next* show you tapped straight into live mode.
    setStartInRunShow(runShow);
    setGuideSection(null);
    // Open the show first. Measuring the card to set the expand animation's
    // origin is decoration, and it used to run ahead of the navigation it
    // decorates — so anything it touched (a missing .app-main, an element
    // already detached from the DOM) threw inside the click handler and the
    // show simply never opened. React does not route event-handler errors to
    // an error boundary, which made that failure completely silent: no error
    // screen, no blank page, just a tap that did nothing.
    setSelectedShow(show);
    setView('detail');

    if (!e) return;
    try {
      const origin = expandOriginFrom(
        (e.currentTarget as HTMLElement | null)?.getBoundingClientRect(),
        document.querySelector('.app-main')?.getBoundingClientRect(),
      );
      if (origin) setExpandOrigin(origin);
    } catch {
      // The animation is the only thing that can be lost here.
    }
  }

  function handleBack() {
    setView('list');
    setSelectedShow(null);
    setStartInRunShow(false);
    setGuideSection(null);
  }

  /**
   * Go to one of the app's destinations, as the nav does.
   *
   * Nothing in Settings saves itself. Leaving it asks first, as its own Back
   * button does, rather than dropping a typed brand name or a paired remote.
   */
  function navigate(id: Exclude<View, 'detail'>) {
    // Tapping the tab you are on goes to the top of it, as a tab bar does.
    if (id === view) {
      const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      window.scrollTo({ top: 0, behavior: calm ? 'auto' : 'smooth' });
      return;
    }
    const go = () => {
      if (id === 'list') {
        handleBack();
      } else {
        setView(id);
        setSelectedShow(null);
      }
    };
    const leave = view === 'settings' && id !== 'settings' ? settingsLeaveRef.current : null;
    if (leave) leave(go);
    else go();
  }

  /**
   * Take the app where a tour or wizard step is about: the same state changes
   * the nav and a show card make, and nothing else. False when the step needs
   * a show the account does not have. `then` runs once the app is there, which
   * is after Settings has asked about unsaved changes, or never if the
   * producer chose to stay.
   */
  function guideGo(place: GuidePlace, then?: () => void): boolean {
    const show = place.view === 'detail' ? resolveShow(latestShowsRef.current, place.show) : null;
    if (place.view === 'detail' && !show) return false;
    if (place.view === 'contracts' && !session) return false;
    if (navigationRef.current?.matches(':popover-open')) navigationRef.current.hidePopover();
    const arrive = () => {
      setShowForm(opensNewShow(place));
      if (place.view === 'detail' && show) {
        setStartInRunShow(false);
        setSelectedShow(show);
        setView('detail');
        const section = place.section;
        setGuideSection((asked) => (section ? { showId: show.id, key: section, seq: (asked?.seq ?? 0) + 1 } : null));
      } else if (place.view === 'list') {
        handleBack();
      } else if (place.view !== 'detail') {
        setView(place.view);
        setSelectedShow(null);
      }
      then?.();
    };
    const leave = view === 'settings' && place.view !== 'settings' ? settingsLeaveRef.current : null;
    if (leave) leave(arrive);
    else arrive();
    return true;
  }

  /** The tour's sample show: the same one "Try a sample show" adds, opened the same way. */
  function guideCreateSample(then?: () => void) {
    const make = () => {
      handleCreateShow(buildSampleShow());
      then?.();
    };
    const leave = view === 'settings' ? settingsLeaveRef.current : null;
    if (leave) leave(make);
    else make();
  }

  /** "Delete the sample show" at the end of the tour: the ordinary delete, into Recently deleted. */
  function guideDeleteShow(id: string) {
    handleDeleteShow(id);
    if (selectedShow?.id === id) handleBack();
  }

  /**
   * Run Show, straight from the dashboard.
   *
   * The show page still mounts underneath — live mode is a layer over it, and
   * closing live mode should land on the show, not back on the list you came
   * from. Passing no event skips the expand animation, which has no card to
   * expand from here.
   */
  function handleRunShowFromDashboard(show: Show) {
    handleSelectShow(show, undefined, true);
  }

  /**
   * Opening something puts you at the top of it.
   *
   * Nothing reset the scroll position when the view changed, and the whole app
   * lives in one scrolling document — so tapping a show inherited wherever the
   * shows grid happened to be. On a phone the grid is a single very tall
   * column, so a show a few rows down opened with its title and its Back
   * button a thousand pixels above the viewport: you'd be looking at the
   * bottom of the show page, which reads exactly like the tap having done
   * nothing at all.
   *
   * Going back is the one direction that shouldn't jump — returning to the
   * list drops you where you left it, next to the show you just opened.
   */
  useEffect(() => {
    window.scrollTo(0, view === 'list' ? listScrollRef.current : 0);
  }, [view, selectedShow?.id]);

  // The phone's Back goes up one screen: a page behind More to More, anything
  // else to the show list, and from the show list out of the app. Through
  // navigate, so Settings still asks about unsaved changes.
  useSystemBack(view !== 'list', () => {
    const behindMore = view !== 'more' && NAV_ITEMS.some((item) => item.id === 'more' && item.views.includes(view));
    navigate(behindMore ? 'more' : 'list');
  }, BACK_LEVEL.screen);

  // totalSceneCount retained for future use

  // Search + status filtering for the shows list.
  const normalizedQuery = searchQuery.trim().toLowerCase();
  const periodShows = showsForPeriod(shows, showsPeriod, showsToday);
  // The at-a-glance row narrows this list; the ids come from the same
  // buildOverview the row counts with, so the count and the grid can't disagree.
  const focusIds = (() => {
    if (!showsFocus) return null;
    const overview = buildOverview(shows, showsToday);
    return new Set(overview.attention.map((item) => item.show.id));
  })();

  const filteredShows = periodShows.filter((show) => {
    if (focusIds && !focusIds.has(show.id)) return false;
    if (!normalizedQuery) return true;
    return [show.name, show.venueName, show.location]
      .some((field) => field?.toLowerCase().includes(normalizedQuery));
  });


  // Sort the visible shows. Undated shows always sort to the end for date sorts.
  const sortedShows = sortShows(filteredShows, sortBy);

  function clearFilters() {
    setSearchQuery('');
    setShowsFocus(null);
  }

  function changeShowsPeriod(period: ShowPeriod) {
    setShowsPeriod(period);
    clearFilters();
  }


  // What this producer calls the people in their Rolodex (Comics, Queens, …),
  // derived from their show types and overridable in Settings.
  const rolodexTerm = getRolodexTerm(settings);

  // Public read-only routes — no auth required.
  //
  // Decided on whether the parameter is there at all, never on whether its
  // token looks usable: everyone who arrives holding a link goes to the page
  // for that link, which can then tell them what is wrong with it. Anyone who
  // ends up past here is shown a login, and a performer has no account to log
  // in to. See sharedLinkRoute, and the session restore above, which the
  // same decision keeps away from these pages.
  const route = linkRoute;
  if (route) {
    // The key rides in the fragment, which browsers never send to a server.
    const linkKey = readSignKeyFromHash(window.location.hash);
    switch (route.kind) {
      case 'view':
        return <LiveViewer token={route.token} />;
      case 'profile':
        return <ProfilePage token={route.token} profileKey={linkKey} />;
      case 'sign':
        return <SigningPage token={route.token} signKey={linkKey} />;
    }
  }

  // The review origin opens co-producer links and nothing else: never the
  // sign-in, never anyone's own account.
  if (onReviewOrigin() && !coproduce) return <CoproduceGate state="wrong-place" />;
  if (coproduce && reviewBoot.state !== 'ready') {
    return (
      <CoproduceGate
        state={reviewBoot.state}
        onRetry={() => {
          setReviewBoot({ state: 'loading' });
          setReviewBootTick((tick) => tick + 1);
        }}
      />
    );
  }

  return (
    <>
      {!session ? (
        <Login
          onSignIn={handleSignIn}
          onSignUp={handleSignUp}
          loading={authLoading}
          errorMessage={authError}
          defaultUsername={signedOutAs}
        />
      ) : /^\/chatgpt\/authorize\/?$/.test(window.location.pathname) ? (
        <ChatGPTConnect session={session} search={window.location.search} onLogout={handleLogout} />
      ) : loadingData || !settingsLoaded ? (
        // Nothing of the account is on screen until it has been read. A
        // launch that could not read it used to open the whole app over the
        // defaults: a Rolodex entry added there saved those defaults over the
        // real settings, and a show made there was never saved and vanished
        // when the load was retried, with the pill saying Saved. A failed
        // load offers the retry instead, and a way to sign out.
        <div className="app">
          {loadError && !loadingData ? (
            <div className="app-loading">
              <div className="app-loading__skeletons">
                <div className="empty-state" role="alert">
                  <h2 className="empty-state__title">{loadError}</h2>
                  <p className="empty-state__text">
                    Nothing has been deleted — this is a connection problem, not a data problem.
                  </p>
                  <div className="empty-state__actions">
                    <button className="btn btn--primary" onClick={() => setLoadRetryTick((t) => t + 1)}>
                      Try again
                    </button>
                    <button className="btn btn--secondary" onClick={handleLogout}>
                      {reviewing ? 'Leave co-producer view' : 'Sign out'}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="app-loading" role="status" aria-live="polite" aria-label="Loading your shows">
              <div className="app-loading__skeletons" aria-hidden="true">
                <div className="skeleton-tile-row">
                  <div className="skeleton skeleton--tile" />
                  <div className="skeleton skeleton--tile" />
                </div>
                <div className="skeleton skeleton--bar" />
                <div className="skeleton skeleton--card" />
                <div className="skeleton skeleton--card" />
                <div className="skeleton skeleton--card" />
              </div>
            </div>
          )}
        </div>
      ) : !settings.onboarded && settingsLoaded && !reviewing ? (
        // Only once the account has actually loaded. Before, a launch that
        // could not reach the server left the defaults in place — and their
        // "not onboarded" walked a producer with a year of shows through the
        // welcome questions, whose Finish then saved those defaults over the
        // real account. The load error has its own screen instead, above.
        <Onboarding
          onComplete={handleCompleteOnboarding}
          saving={onboardingSaving}
        />
      ) : (
        <ProducerProvider value={producerAccess}>
        <ReviewProvider value={reviewValue}>
        <PendingOverlayProvider value={pendingOverlay}>
        <GuideProvider
          key={session.username}
          username={session.username}
          reviewing={reviewing || isReviewMode()}
          reviewLabel={review?.label}
          shows={shows}
          settings={settings}
          view={view}
          selectedShowId={view === 'detail' ? selectedShow?.id ?? null : null}
          runShowOpen={runShowOpen}
          desktop={desktopNavigation}
          locked={producerAccess.locked}
          go={guideGo}
          createSample={guideCreateSample}
          deleteShow={guideDeleteShow}
          links={ownerRequests.links}
          lastBackupAt={lastBackupAt}
          countConnections={ownerData ? async () => (await listChatGPTConnections(session)).length : undefined}
        >
        <div className="app">
          {/* Everything that reports on the state of your data, in one stack:
              problems that need you first, then the always-on sync pill. */}
          <div className="status-rail" ref={statusRailRef}>
            {/* Some rows came back but wouldn't decrypt on this device. Say so
                plainly — a short list with no explanation reads as lost data,
                and these shows are neither lost nor at risk: they're carried
                back to the server untouched on every save. */}
            {unreadableCount > 0 && (
              <div className="system-notice" role="alert">
                <Icon name="alert" size={16} className="system-notice__icon" aria-hidden />
                <div className="system-notice__body">
                  <span className="system-notice__text">
                    {reviewing
                      ? `${unreadableCount} ${unreadableCount === 1 ? "show couldn't" : "shows couldn't"} be opened in co-producer view.`
                      : unreadableCount === 1
                        ? "1 show couldn't be opened on this device, so it isn't in your shows list."
                        : `${unreadableCount} shows couldn't be opened on this device, so they aren't in your shows list.`}
                  </span>
                  <span className="system-notice__reassurance">
                    {reviewing
                      ? "They're still in the owner's account."
                      : "They're still on your account and nothing here will overwrite them. Try refreshing, or signing out and back in."}
                  </span>
                </div>
                <button
                  className="system-notice__close"
                  onClick={() => setUnreadableCount(0)}
                  aria-label="Dismiss"
                >
                  ×
                </button>
              </div>
            )}
            {loadError && (
              <div className="system-notice" role="alert">
                <Icon name="alert" size={16} className="system-notice__icon" aria-hidden />
                <div className="system-notice__body">
                  <span className="system-notice__text">{loadError}</span>
                  <span className="system-notice__reassurance">
                    Nothing has been deleted — this is a connection problem, not a data problem.
                  </span>
                </div>
                <button
                  className="system-notice__close"
                  onClick={() => setLoadError(null)}
                  aria-label="Dismiss"
                >
                  ×
                </button>
              </div>
            )}
            {recoveryNotice && (
              <div className="system-notice" role="alert">
                <Icon name="alert" size={16} className="system-notice__icon" aria-hidden />
                <div className="system-notice__body">
                  <span className="system-notice__text">{recoveryNotice}</span>
                  <span className="system-notice__reassurance">
                    Nothing has been lost — you can bring that version back from there.
                  </span>
                </div>
                <button
                  className="system-notice__close"
                  onClick={() => setRecoveryNotice(null)}
                  aria-label="Dismiss"
                >
                  ×
                </button>
              </div>
            )}
            {localBackupFailed && <div className="system-notice" role="alert">This browser could not store a backup. Keep this page open and download a backup of your work.</div>}
            {/* Offered, never taken: this row is hidden with the rest of the
                rail while Run Show is open, so a deploy can no longer restart
                the board mid-show. Everything is saved as usual either way.
                Reload in one tab reloads that tab only; the others show this
                row, and wait (see utils/appUpdate). */}
            {updateWaiting && (
              <div className="system-notice" role="status">
                <Icon name="alert" size={16} className="system-notice__icon" aria-hidden />
                <div className="system-notice__body">
                  <span className="system-notice__text">A new version of the app is ready.</span>
                  <span className="system-notice__reassurance">
                    Reload whenever suits you — between shows, not during one. Your work is saved as usual.
                  </span>
                </div>
                <button className="btn btn--sm btn--primary" onClick={applyUpdate}>
                  Reload
                </button>
              </div>
            )}
            {ownerData && requestsNotice && view !== 'requests' && !requestsNoticeHidden && (
              <div className="system-notice" role="status">
                <Icon name="mail" size={16} className="system-notice__icon" aria-hidden />
                <div className="system-notice__body">
                  <span className="system-notice__text">{requestsNotice}</span>
                  <span className="system-notice__reassurance">Nothing they asked for happens until you approve it.</span>
                </div>
                <button className="btn btn--sm btn--primary" onClick={() => setView('requests')}>
                  Review
                </button>
                <button
                  className="system-notice__close"
                  onClick={() => setRequestsNoticeHidden(true)}
                  aria-label="Dismiss"
                >
                  ×
                </button>
              </div>
            )}
            {saveError && (
              <div className="system-notice" role="alert">
                <Icon name="alert" size={16} className="system-notice__icon" aria-hidden />
                <div className="system-notice__body">
                  <span className="system-notice__text">{saveError}</span>
                  <span className="system-notice__reassurance">
                    Download a backup to keep a separate copy of your current work.
                  </span>
                </div>
                <button
                  className="system-notice__close"
                  onClick={() => setSaveError(null)}
                  aria-label="Dismiss"
                >
                  ×
                </button>
              </div>
            )}
            {/* Last of the notices, so on a desktop the rail measures it into
                the band and every sticky page header parks below it rather
                than over it. On a phone it is fixed above the bottom bar
                instead and takes no room up here (coproducer.css). */}
            {reviewing && capture.dirty && !runShowOpen && (
              <UnsentBar
                count={capture.count}
                staging={capture.staging}
                heldBackAt={heldBackAt}
                noTape={capture.noTape}
                onReview={capture.requestReview}
                onDiscard={capture.discard}
              />
            )}
            <div className="status-rail__pill-row">
              <button
                className="navigation-toggle"
                data-tour="nav-toggle"
                type="button"
                popoverTarget="primary-navigation"
                aria-label="Open navigation menu"
                aria-expanded={navigationOpen}
                aria-controls="primary-navigation"
              >
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <path d="M4 6h16M4 12h16M4 18h16" />
                </svg>
              </button>
              <span className="mobile-brand"><BrandMark /><span>I Can Run A Show</span></span>
              {reviewing ? (
                <ReviewBanner
                  pendingCount={reviewRequests.pendingCount}
                  offline={offline}
                  onOpenPending={openPending}
                  onLeave={leaveCoproducerView}
                />
              ) : (
                <SyncStatus
                  state={syncState}
                  lastSavedAt={lastSavedAt}
                  hasLocalCopy={hasLocalCopy}
                  lastBackupAt={lastBackupAt}
                  onDownloadBackup={handleDownloadBackup}
                />
              )}
            </div>
          </div>
          <main className="app-main">
            {/* In the flow, at the top. It used to be a fixed banner floating
                just above the bottom nav, and on iOS Safari it shows on every
                visit until dismissed — 121px of it, at z-index 200, sitting
                over the bottom of the shows list. Cards underneath took the
                tap and did nothing, which reads as the app being broken. A
                prompt to install is never worth covering the thing you came
                to use. */}
            <InstallPrompt onShownChange={setInstallPromptShown} />

            {view === 'list' && (
              <div className="shows-list">
                <PageHeader
                  title="Shows"
                  subtitle="Your production desk. From first booking to final bow."
                  actions={
                    // With no shows yet the empty state carries the call to
                    // action, so there's only ever one "New Show" button on
                    // screen at a time.
                    shows.length > 0 ? (
                      <button
                        className="btn btn--primary btn--sm page-header__new"
                        data-tour="shows-new"
                        onClick={() => setShowForm(true)}
                        // The noun below is hidden with display: none at phone
                        // width, which takes it out of the accessible name as
                        // well as off the screen — leaving the button called
                        // "+ New". Named explicitly so what it is called does
                        // not depend on how wide the screen is.
                        aria-label="New show"
                      >
                        {/* On a phone the filled button measured 153px against
                            a 98px page title — the loudest object on the
                            screen was the secondary action. The page is called
                            "Shows"; the button does not need to say it again,
                            so the noun drops away at phone width and the
                            button comes back to the title's size. */}
                        + New<span className="page-header__new-noun"> Show</span>
                      </button>
                    ) : undefined
                  }
                />
                <PendingNewShows />
                <GuideOffer showCount={shows.length} onOpenHelp={() => setView('help')} />
                {!reviewing && !backupNudgeDismissed && !installPromptShown
                  && shouldNudgeBackup(shows.length, lastBackupAt) && (
                  <div className="backup-nudge" role="status">
                    <Icon name="shield" size={16} className="backup-nudge__icon" aria-hidden />
                    <span className="backup-nudge__text">Keep your own copy</span>
                    <div className="backup-nudge__actions">
                      <button
                        className="btn btn--secondary btn--sm backup-nudge__btn"
                        onClick={handleDownloadBackup}
                        aria-label="Download a backup file of your shows"
                      >
                        Back up
                      </button>
                      <button
                        className="backup-nudge__close"
                        onClick={() => setBackupNudgeDismissed(true)}
                        aria-label="Dismiss backup reminder"
                      >
                        ×
                      </button>
                    </div>
                  </div>
                )}
                {shows.length > 0 && (
                  <div className="shows-period" data-tour="shows-period" role="group" aria-label="Show period">
                    <button
                      type="button"
                      className="shows-period__button"
                      aria-pressed={showsPeriod === 'upcoming'}
                      onClick={() => changeShowsPeriod('upcoming')}
                    >Upcoming</button>
                    <button
                      type="button"
                      className="shows-period__button"
                      aria-pressed={showsPeriod === 'history'}
                      onClick={() => changeShowsPeriod('history')}
                    >History</button>
                  </div>
                )}
                {shows.length > 0 && (
                  <div className="shows-toolbar" data-tour="shows-toolbar">
                    <input
                      className="shows-toolbar__search"
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      // One word, because on a phone this field is ~155px wide
                      // once the sort and view controls have taken theirs, and
                      // a placeholder does not ellipsize — the longer version
                      // rendered as "Search shov".
                      placeholder="Search"
                      aria-label="Search shows"
                    />
                    {showsView === 'grid' && (
                      <select
                        className="shows-toolbar__sort"
                        value={sortBy}
                        onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
                        aria-label="Sort shows"
                      >
                        <option value="added">Recent</option>
                        <option value="date-asc">Soonest</option>
                        <option value="date-desc">Latest</option>
                        <option value="name">A–Z</option>
                      </select>
                    )}
                    <div className="shows-toolbar__view" role="group" aria-label="View mode">
                      <button
                        className={`shows-toolbar__view-btn${showsView === 'grid' ? ' shows-toolbar__view-btn--active' : ''}`}
                        onClick={() => setShowsView('grid')}
                        aria-pressed={showsView === 'grid'}
                        aria-label="List view"
                        title="List view"
                      >
                        <Icon name="list" size={18} />
                      </button>
                      <button
                        className={`shows-toolbar__view-btn${showsView === 'calendar' ? ' shows-toolbar__view-btn--active' : ''}`}
                        onClick={() => setShowsView('calendar')}
                        aria-pressed={showsView === 'calendar'}
                        aria-label="Calendar view"
                        title="Calendar view"
                      >
                        <Icon name="calendar" size={18} />
                      </button>
                    </div>
                  </div>
                )}

                {showsPeriod === 'upcoming' && <ShowsDashboard
                  shows={periodShows}
                  focus={showsFocus}
                  onFocusChange={setShowsFocus}
                  onSelectShow={handleSelectShow}
                  onRunShow={handleRunShowFromDashboard}
                  today={showsToday}
                />}

                {shows.length === 0 ? (
                  <div className="empty-state">
                    <h2 className="empty-state__title">No shows yet</h2>
                    <p className="empty-state__text">
                      Create a show to build its lineup, run-of-show, and live mode —
                      or open a sample night and press Run Show to see it work.
                    </p>
                    <div className="empty-state__actions">
                      <button className="btn btn--primary" data-tour="shows-new" onClick={() => setShowForm(true)}>
                        + New Show
                      </button>
                      <button className="btn btn--secondary" onClick={() => handleCreateShow(buildSampleShow())}>
                        Try a sample show
                      </button>
                    </div>
                  </div>
                ) : periodShows.length === 0 ? (
                  <div className="empty-state">
                    <h2 className="empty-state__title">{showsPeriod === 'upcoming' ? 'No upcoming shows' : 'No show history yet'}</h2>
                    <p className="empty-state__text">
                      {showsPeriod === 'upcoming'
                        ? 'Your past, completed and cancelled shows are saved in History.'
                        : 'Past, completed and cancelled shows will appear here.'}
                    </p>
                    <button className="btn btn--secondary" onClick={() => changeShowsPeriod(showsPeriod === 'upcoming' ? 'history' : 'upcoming')}>
                      {showsPeriod === 'upcoming' ? 'View history' : 'View upcoming shows'}
                    </button>
                  </div>
                ) : filteredShows.length === 0 ? (
                  <div className="empty-state">
                    <h2 className="empty-state__title">No matches</h2>
                    <p className="empty-state__text">
                      {searchQuery.trim()
                        ? `No shows match “${searchQuery.trim()}”.`
                        : 'Nothing left in this list.'}
                    </p>
                    <button className="btn btn--secondary" onClick={clearFilters}>
                      {searchQuery.trim() ? 'Clear search' : 'Show all'}
                    </button>
                  </div>
                ) : showsPeriod === 'upcoming' && periodShows.length === 1 &&
                  buildOverview(periodShows, showsToday).nextShow?.id === periodShows[0].id &&
                  showsView === 'grid' &&
                  !showsFocus &&
                  !searchQuery.trim() ? (
                  // One show, printed twice: the panel above already gives its
                  // name, its date, what it still needs and a way into it, and
                  // then "ALL SHOWS 1" repeated the same show underneath. A
                  // list of one is not a list. The calendar still draws it,
                  // because a month with one show on it is a different answer —
                  // and a search or a filter is a question about the list, so
                  // the list comes back to answer it.
                  //
                  // Only when the panel is genuinely showing this show.
                  // Undated shows and the History view still need their cards.
                  null
                ) : (
                  <>
                    {/* Above both views: whichever one you're in, the question
                        "where are the rest of my shows?" is the same. */}
                    {/* Names the list now that panels sit above it — without
                        a heading the grid reads as a continuation of the
                        dashboard rather than as the full set of shows. */}
                    <div className="shows-list__heading">
                      <h2 className="shows-list__heading-text">{showsPeriod === 'upcoming' ? 'Upcoming shows' : 'Show history'}</h2>
                      <span className="shows-list__heading-count">{filteredShows.length}</span>
                    </div>
                    <NarrowedNotice
                      shown={filteredShows.length}
                      total={periodShows.length}
                      onClear={clearFilters}
                    />
                    {showsView === 'calendar' ? (
                      <ShowsCalendar shows={filteredShows} onSelectShow={handleSelectShow} />
                    ) : (
                      <div className="shows-grid">
                        {sortedShows.map((show) => (
                          <ShowCard
                            key={show.id}
                            show={show}
                            onSelect={handleSelectShow}
                            onDelete={handleDeleteShow}
                            onDuplicate={handleDuplicateShow}
                          />
                        ))}
                      </div>
                    )}
                  </>
                )}

              </div>
            )}

            {view === 'music' && (
              <MusicLibrary
                tracks={settings.musicLibrary ?? []}
                shows={shows}
                trash={settings.trash ?? []}
                onChange={handleUpdateMusicLibrary}
                onBack={handleBack}
              />
            )}

            {view === 'more' && (
              <MorePage
                onBack={handleBack}
                destinations={[
                  ...(ownerData && (ownerRequests.links > 0 || ownerRequests.open > 0) ? [{
                    key: 'requests',
                    label: 'Requests',
                    description: 'What co-producers asked for',
                    icon: 'mail' as const,
                    badge: ownerRequests.open || undefined,
                    onSelect: () => setView('requests'),
                  }] : []),
                  {
                    key: 'season',
                    label: 'Season report',
                    description: 'Audience, money and your regulars',
                    icon: 'calendar',
                    onSelect: () => setView('season'),
                  },
                  {
                    key: 'contracts',
                    label: 'Contracts',
                    description: signatureSummary(settings.signatureRequests ?? []).waiting > 0
                      ? `${signatureSummary(settings.signatureRequests ?? []).waiting} waiting to be signed`
                      : 'Signed venue and producer agreements',
                    icon: 'file',
                    badge: signatureSummary(settings.signatureRequests ?? []).waiting || undefined,
                    onSelect: () => setView('contracts'),
                  },
                  {
                    key: 'emails',
                    label: 'Email list',
                    description: 'Addresses you collect at shows',
                    icon: 'mail',
                    onSelect: () => setView('emails'),
                  },
                  {
                    key: 'expenses',
                    label: 'Expenses',
                    description: 'What the shows are costing you',
                    icon: 'dollar',
                    onSelect: () => setView('expenses'),
                  },
                  // Last, and in co-producer view too: it is how to find the
                  // tour again, and never the first thing on the page.
                  {
                    key: 'help',
                    label: 'Help & setup',
                    description: 'A guided tour and step-by-step setup',
                    icon: 'help',
                    onSelect: () => setView('help'),
                  },
                ]}
              />
            )}

            {view === 'help' && <HelpPage onBack={() => setView('more')} />}

            {view === 'emails' && (
              <div className="email-list-page">
                <PageHeader
                  title="Email List"
                  subtitle="Emails you collect at shows, kept in one place. Nothing is ever sent from here — they're only stored."
                  onBack={() => setView('more')}
                  backLabel="More"
                />
                <PendingInline groupKey="settings:emailList" />

                <form
                  className="email-list__form"
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleAddEmailToList();
                  }}
                >
                  <input
                    className="rolodex__input"
                    type="email"
                    inputMode="email"
                    autoComplete="off"
                    value={newListEmail}
                    onChange={(e) => setNewListEmail(e.target.value)}
                    placeholder="name@example.com"
                    aria-label="Email address"
                  />
                  <button
                    className="btn btn--secondary"
                    type="submit"
                    disabled={!newListEmail.trim()}
                  >
                    Add
                  </button>
                </form>

                {settings.emailList.length === 0 ? (
                  <div className="empty-state">
                    <h2 className="empty-state__title">No emails yet</h2>
                    <p className="empty-state__text">
                      Add an address above to start building your list.
                    </p>
                  </div>
                ) : (
                  <>
                    <p className="email-list__count">
                      {settings.emailList.length} {settings.emailList.length === 1 ? 'email' : 'emails'} collected
                    </p>
                    <ul className="email-list__entries">
                      {settings.emailList.map((entry) => (
                        <li key={entry.id} className="email-list__entry">
                          <span className="email-list__address">{entry.email}</span>
                          <button
                            className="email-list__remove"
                            type="button"
                            onClick={() => handleRemoveEmailFromList(entry.id)}
                            aria-label={`Remove ${entry.email}`}
                          >
                            ×
                          </button>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </div>
            )}

            {view === 'detail' && selectedShow && (
              <div
                key={selectedShow.id}
                className="show-detail-expand"
                style={{ '--expand-origin-x': `${expandOrigin.x}%`, '--expand-origin-y': `${expandOrigin.y}%` } as React.CSSProperties}
              >
                <ShowDetail
                  show={shows.find(show => show.id === selectedShow.id) ?? selectedShow}
                  settings={settings}
                  startInRunShow={startInRunShow}
                  openSection={guideSection && guideSection.showId === selectedShow.id ? guideSection : undefined}
                  onBack={handleBack}
                  onUpdate={handleUpdateShow}
                  session={session ?? undefined}
                  onUpdateSettings={(updated) => {
                    setSettings(updated);
                    saveSettings(updated);
                  }}
                  onSaveToRolodex={(comic) => handleSavePerformerToRolodex(comic, !!(shows.find(show => show.id === selectedShow.id) ?? selectedShow).sample)}
                  onSaveScheduleTemplate={handleSaveScheduleTemplate}
                  onDeleteScheduleTemplate={handleDeleteScheduleTemplate}
                  onDuplicate={handleDuplicateShow}
                  onRepeat={handleRepeatShow}
                  onDelete={handleDeleteShow}
                  onRunShowChange={setRunShowOpen}
                />
              </div>
            )}

            {view === 'contracts' && session && (
              <Contracts
                settings={settings}
                session={session}
                shows={shows}
                onBack={() => setView('more')}
                backLabel="More"
                onUpdateSettings={(updated) => {
                  setSettings(updated);
                  saveSettings(updated);
                }}
              />
            )}

            {view === 'season' && producerAccess.locked && (
              <div className="season-page">
                <PageHeader
                  title="Season report"
                  subtitle="Every show added up — audience, money, your regulars and rooms, and a venue pitch ready to paste."
                  onBack={() => setView('more')}
                  backLabel="More"
                />
                <ProducerLock feature="The Season report" />
              </div>
            )}

            {view === 'season' && !producerAccess.locked && (
              <SeasonReport
                shows={shows}
                brandExpenses={settings.expenses ?? []}
                brandName={settings.brandName}
                onBack={() => setView('more')}
              />
            )}

            {view === 'expenses' && (
              <Expenses
                settings={settings}
                onBack={() => setView('more')}
                backLabel="More"
                onUpdateSettings={(updated) => {
                  // Persist through the retrying saver (with local backup),
                  // and stay on this page — handleSaveSettings is the Settings
                  // form's submit (it navigates away and drops edits on error).
                  setSettings(updated);
                  saveSettings(updated);
                }}
              />
            )}

            {view === 'rolodex' && (
              <div className="rolodex-page">
                {!reviewing && <RolodexRefresh
                  requests={settings.profileRequests ?? []}
                  onFound={(updated) => {
                    // Merge by token rather than replace: `updated` is the list
                    // as it stood when the check began, and a link made since
                    // then is not in it. Merged into the settings as they are
                    // now, not as they were when the check began: a request
                    // withdrawn while the check ran is gone from the current
                    // list, and rebuilding from the old one put it back.
                    const current = latestSettingsRef.current;
                    const found = new Map(updated.filter(r => r.submitted).map(r => [r.token, r]));
                    const merged = (current.profileRequests ?? []).map(r => found.get(r.token) ?? r);
                    const updatedSettings = { ...current, profileRequests: merged };
                    setSettings(updatedSettings);
                    saveSettings(updatedSettings);
                  }}
                />}
                <PageHeader
                  title={`${rolodexTerm.singular} Rolodex`}
                  subtitle={`Everyone you might book. Save a ${rolodexTerm.singular.toLowerCase()} once and reuse them across shows — edits sync everywhere.`}
                  onBack={handleBack}
                  backLabel="Shows"
                  tabRoot
                  actions={(() => {
                    // Everybody filed here who left an address. One message to
                    // the whole book — an availability ask, a new room — is the
                    // thing a producer does with a rolodex that the app had no
                    // way to start.
                    const href = bulkMailto(
                      settings.potentialComics.map(c => c.email),
                      { subject: 'Are you around?' },
                    );
                    return href ? (
                      <ContactLink className="btn btn--secondary btn--sm" href={href} source="rolodex-all">Email all</ContactLink>
                    ) : null;
                  })()}
                />
                <PendingInline groupKey="settings:potentialComics" />

                {/* A form rather than a div: a name box beside an Add button
                    should take Enter, which is how everyone tries it first. */}
                {reviewing && (
                  <div className="rolodex__propose">
                    <NewComicForm who={rolodexTerm.singular} onAdd={handleProposeComic} />
                  </div>
                )}
                {!reviewing && <form
                  className="rolodex__form"
                  data-tour="rolodex-add"
                  onSubmit={(e) => { e.preventDefault(); handleAddPotentialComic(); }}
                >
                  <input
                    className="rolodex__input"
                    value={newComicName}
                    onChange={(e) => setNewComicName(e.target.value)}
                    placeholder={`${rolodexTerm.singular} name`}
                    aria-label={`${rolodexTerm.singular} name`}
                  />
                  {/* Only once there is a name to attach them to. A second
                      full-width box for optional notes sat above the list
                      permanently, and filing someone in a rolodex is a name —
                      the notes are something you have or you don't. */}
                  {newComicName.trim() !== '' && (
                    <input
                      className="rolodex__input rolodex__input--notes"
                      value={newComicNotes}
                      onChange={(e) => setNewComicNotes(e.target.value)}
                      placeholder="Notes (style, contact, socials, etc.)"
                      aria-label="Notes"
                    />
                  )}
                  <button
                    className="btn btn--secondary rolodex__add"
                    type="submit"
                    disabled={!newComicName.trim()}
                  >
                    Add
                  </button>
                </form>}

                {settings.potentialComics.length === 0 ? (
                  <div className="empty-state rolodex__empty-state">
                    <h2 className="empty-state__title">No {rolodexTerm.plural.toLowerCase()} yet</h2>
                    <p className="empty-state__text">
                      Add someone above, or save a performer from a show to keep their details here.
                    </p>
                  </div>
                ) : (
                  <>
                  <p className="rolodex__summary">{rolodexSummary(settings.potentialComics, rolodexTerm)}</p>
                  <div className="rolodex__list">
                    {settings.potentialComics.map((comic) => {
                      const pending = pendingProfileImport(comic);
                      return (
                        <RolodexRow
                          key={comic.id}
                          comic={comic}
                          onEdit={() => setSelectedComicId(comic.id)}
                          linkStatus={profileLinkStatus(settings.profileRequests, comic.id)}
                          linkUrl={freshLink?.contactId === comic.id ? freshLink.url : undefined}
                          linkBusy={linkBusyFor === comic.id}
                          onRequestDetails={() => void handleRequestDetails(comic)}
                          request={waitingProfileRequest(comic)}
                          onWithdraw={() => handleWithdrawDetails(comic)}
                          pending={pending?.changes}
                          onImport={() => void handleImportProfile(comic)}
                          pendingPhoto={pending?.photo}
                          onSkipImport={() => handleSkipProfile(comic)}
                          linkError={linkErrorFor === comic.id ? (linkError ?? undefined) : undefined}
                          selected={selectedComicId === comic.id}
                        />
                      );
                    })}
                  </div>
                  </>
                )}

                {/* Rolodex edit drawer. A dialog, like the show page's: as two
                    bare divs, focus stayed on the row's Edit button under the
                    backdrop, Tab walked the rows behind it and Escape did
                    nothing. */}
                {selectedComicId && (() => {
                  const comic = settings.potentialComics.find(c => c.id === selectedComicId);
                  if (!comic) return null;
                  return (
                    <ProfileDrawer
                      label={`${comic.name.trim() || rolodexTerm.singular}'s profile`}
                      onClose={closeRolodexProfile}
                    >
                      <RolodexProfile
                        comic={comic}
                        onBack={closeRolodexProfile}
                        onChange={handleUpdateRolodexComic}
                        onDelete={id => { handleRemovePotentialComic(id); setSelectedComicId(null); }}
                      />
                    </ProfileDrawer>
                  );
                })()}
              </div>
            )}

            {view === 'requests' && ownerData && (
              <RequestsInbox data={ownerData} requests={ownerRequests} onBack={() => setView('more')} />
            )}

            {view === 'settings' && (
              <Settings
                settings={settings}
                onSave={handleSaveSettings}
                onBack={handleBack}
                saving={settingsSaving}
                colorScheme={colorScheme}
                onColorSchemeChange={setColorScheme}
                username={reviewing ? undefined : session.username}
                session={reviewing ? undefined : session}
                onLogout={handleLogout}
                onDeleteAccount={reviewing ? undefined : handleDeleteAccount}
                onRestoreShow={handleRestoreShow}
                onDeleteForever={handleDeleteForever}
                onEmptyTrash={handleEmptyTrash}
                onSweepMedia={loadError || reviewing ? undefined : handleSweepMedia}
                onExport={handleDownloadBackup}
                onListSnapshots={loadError || reviewing ? undefined : handleListSnapshots}
                onRestoreSnapshot={handleRestoreSnapshot}
                lastBackupAt={lastBackupAt}
                lastSavedAt={lastSavedAt}
                billing={billingActions ?? undefined}
                leaveRef={settingsLeaveRef}
                review={review ? { label: review.label, expiresAt: review.expiresAt } : undefined}
                onOpenRequests={() => setView('requests')}
                ownerData={ownerData}
                onCoproducerLinksChanged={() => void ownerRequests.refreshCount()}
              />
            )}
          </main>

          {/* The tour's card, and a wizard step's: a region, not a dialog. Just
              before the nav, so it is next to last in the tab order. */}
          <GuideDock where="app" />

          {/* Desktop uses a native popover for outside-click and Escape dismissal;
              the same destinations remain in the phone's bottom bar. */}
          <nav
            ref={navigationRef}
            id="primary-navigation"
            className="bottom-nav"
            popover={desktopNavigation ? 'auto' : undefined}
            aria-label="Primary navigation"
            onToggle={(event) => {
              const open = event.newState === 'open';
              setNavigationOpen(open);
              if (open) navigationRef.current?.querySelector<HTMLButtonElement>('[aria-current="page"]')?.focus();
            }}
          >
            <div className="bottom-nav__brand">
              <BrandMark />
              <span className="bottom-nav__brand-text">I Can Run A Show</span>
            </div>

            <div className="bottom-nav__items">
              {NAV_ITEMS.map((item) => {
                const active = item.views.includes(view);
                const waiting = item.id === 'more' && ownerData ? ownerRequests.open : 0;
                return (
                  <button
                    key={item.id}
                    className={`bottom-nav__item${active ? ' bottom-nav__item--active' : ''}`}
                    data-tour={`nav-${item.id}`}
                    aria-current={active ? 'page' : undefined}
                    aria-label={waiting > 0 ? `${item.label}, ${waiting} ${waiting === 1 ? 'request' : 'requests'} waiting` : undefined}
                    onClick={() => {
                      if (desktopNavigation) navigationRef.current?.hidePopover();
                      navigate(item.id);
                    }}
                  >
                    <Icon name={item.icon} size={20} className="bottom-nav__item-icon" />
                    <span>{item.label}</span>
                    {waiting > 0 && <span className="bottom-nav__badge" aria-hidden="true">{waiting}</span>}
                  </button>
                );
              })}
            </div>
          </nav>

          {reviewing && proposalDialog && (
            <ProposalDialog
              state={proposalDialog}
              onClose={closeProposalDialog}
              onSeePending={() => {
                closeProposalDialog();
                setPendingOpen(true);
              }}
            />
          )}
          {review && pendingOpen && reviewTruth && (
            <PendingDrawer
              requests={reviewRequests.requests}
              details={reviewRequests.details}
              context={reviewDiffContext(reviewTruth)}
              onClose={() => setPendingOpen(false)}
              onWithdraw={async (id) => {
                await review.client.withdraw(id);
                reviewRequests.refresh();
              }}
            />
          )}

          {showForm && (
            <Modal onClose={() => setShowForm(false)} labelledBy="show-form-title">
              <ShowForm
                onSave={handleCreateShow}
                onCancel={() => setShowForm(false)}
              />
            </Modal>
          )}

        </div>
        </GuideProvider>
        </PendingOverlayProvider>
        </ReviewProvider>
        </ProducerProvider>
      )}
    </>
  );
}
