import { useState, useEffect, useRef } from 'react';
import { describeKey, explainFailure, keyFromEvent } from '../utils/stageRemote';
import type { AppSettings, Producer } from '../types';
import { SHOW_TYPES } from '../types';
import { COLOR_SCHEMES, type ColorScheme } from '../utils/theme';
import { defaultRolodexTerm } from '../utils/terminology';
import { generateId } from '../utils/id';
import { PageHeader } from './PageHeader';
import { Icon } from './Icon';
import { PlanCard, type BillingActions } from './PlanCard';
import { ProducerLock } from './ProducerLock';
import { useProducerAccess } from '../utils/producerAccess';
import './Settings.css';
import { useConfirm } from './useConfirm';
import { localConfirm } from './coproducer/localConfirm';
import type { Snapshot } from '../utils/secure-storage';
import { normalizeUsername } from '../utils/session-vault';
import type { ApiError } from '../utils/api';
import type { SessionCredentials } from '../utils/session-vault';
import { ChatGPTSettings } from './ChatGPTConnect';
import { AskButton } from './coproducer/AskButton';
import { PendingInline } from './coproducer/PendingMarks';
import { CoproducersCard } from './coproducer/CoproducersCard';
import type { OwnerDataApi } from '../coproducer/useOwnerRequests';

interface SettingsProps {
  settings: AppSettings;
  onSave: (settings: AppSettings) => void;
  onBack: () => void;
  saving?: boolean;
  colorScheme?: ColorScheme;
  onColorSchemeChange?: (scheme: ColorScheme) => void;
  onExport?: () => Promise<void>;
  /** ISO date of the last downloaded backup file, or null if never. */
  lastBackupAt?: string | null;
  /** Epoch ms of the last save confirmed by the server. */
  lastSavedAt?: number | null;
  /** Who's signed in — shown in the account card. */
  username?: string;
  /** Present for the signed-in account's optional AI assistant connections. */
  session?: SessionCredentials;
  onLogout?: () => void;
  /**
   * Delete the account and everything stored under it, then sign out.
   * Rejects, with nothing deleted, when the server refused.
   */
  onDeleteAccount?: () => Promise<void>;
  onRestoreShow?: (trashId: string) => void;
  onDeleteForever?: (trashId: string) => void;
  onEmptyTrash?: () => void;
  /**
   * Scan for stored files nothing points at any more, and optionally delete
   * them. Absent when the account's data hasn't loaded — sweeping against a
   * half-loaded client would delete everything.
   */
  onSweepMedia?: (dryRun: boolean) => Promise<{ scanned: number; removed: number; bytes: number; failed: number }>;
  /**
   * Every earlier save the account still holds. Absent, like the sweep, until
   * the account has loaded — offering a restore over a half-loaded client
   * would be offering to replace data with data.
   */
  onListSnapshots?: () => Promise<Snapshot[]>;
  onRestoreSnapshot?: (snapshot: Snapshot) => Promise<void>;
  /** The Stripe plan card's calls, made as the signed-in account. */
  billing?: BillingActions;
  /**
   * Where the page lends out its "Leave without saving?" question while it is
   * open, so the app's nav can ask it too. The nav stays on screen under this
   * page, and its tabs used to unmount it, draft and all, with the "Unsaved
   * changes" dock still showing.
   */
  leaveRef?: React.RefObject<((go: () => void) => void) | null>;
  /**
   * Set in co-producer view: who is looking and until when. The account card
   * then says so and offers only the way out; saving asks the owner.
   */
  review?: { label: string; expiresAt: string };
  /** Opens the Requests page, from the Co-producers card. */
  onOpenRequests?: () => void;
  /** The owner's data for the Co-producers card, to describe and withdraw the links co-producers were given. */
  ownerData?: OwnerDataApi | null;
  /** A co-producer link was made or withdrawn, so the Requests count is looked at again. */
  onCoproducerLinksChanged?: () => void;
}

/** The server stamps snapshots in UTC without a zone marker. */
function snapshotDate(at: string): Date {
  return new Date(at.replace(' ', 'T') + 'Z');
}

function snapshotLabel(at: string): string {
  return snapshotDate(at).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function snapshotWhat(snapshot: Snapshot): string {
  // Said as what it is: not a save, but edits a device could not save. Read
  // as one more version it would be passed over as the one that "saved
  // anyway", and its edits — the only copy — never looked for.
  if (snapshot.kind === 'settings' && snapshot.parked) return 'Rolodex, contracts and settings — unsaved edits from one device';
  if (snapshot.kind === 'settings') return 'Rolodex, contracts and settings';
  const n = snapshot.count ?? 0;
  return `${n} show${n === 1 ? '' : 's'}`;
}

/** Why deleting the account did not happen, said so the reader knows what to do next. */
function deleteFailure(err: unknown): string {
  const code = (err as ApiError)?.code;
  if (code === 'stripe_error' || code === 'billing_not_configured') {
    return 'Your Producer subscription couldn’t be cancelled, so nothing was deleted. Try again in a few minutes.';
  }
  return 'Your account couldn’t be deleted just now. Check your connection and try again.';
}

/** Bytes as something a person reads, for the storage card. */
function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function Settings({
  settings: initialSettings,
  onSave,
  onBack,
  saving = false,
  colorScheme,
  onColorSchemeChange,
  onExport,
  lastBackupAt = null,
  lastSavedAt = null,
  username,
  session,
  onLogout,
  onDeleteAccount,
  onRestoreShow,
  onDeleteForever,
  onEmptyTrash,
  onSweepMedia,
  onListSnapshots,
  onRestoreSnapshot,
  billing,
  leaveRef,
  review,
  onOpenRequests,
  ownerData,
  onCoproducerLinksChanged,
}: SettingsProps) {
  const { confirm, confirmDialog } = useConfirm();
  // A remote already paired keeps working on the free plan, so nobody's show
  // breaks mid-set; pairing a new one is Producer.
  const { locked: producerLocked } = useProducerAccess();
  const [settings, setSettings] = useState<AppSettings>(initialSettings);
  // Listening for the remote's button. While true, the next keypress is the
  // remote telling us what it sends.
  const [pairing, setPairing] = useState(false);
  const [pairError, setPairError] = useState<string | null>(null);
  const [sweepBusy, setSweepBusy] = useState(false);
  const [sweepError, setSweepError] = useState<string | null>(null);
  type Sweep = { scanned: number; removed: number; bytes: number; failed: number };
  // What the scan found, then what the cleanup actually did.
  const [sweepFound, setSweepFound] = useState<Sweep | null>(null);
  const [sweepDone, setSweepDone] = useState<Sweep | null>(null);
  // Earlier versions are fetched on request, not on open: it is two requests
  // that most visits to this page never need.
  const [snapshots, setSnapshots] = useState<Snapshot[] | null>(null);
  const [snapshotsBusy, setSnapshotsBusy] = useState(false);
  const [snapshotsError, setSnapshotsError] = useState<string | null>(null);
  const [restoredAt, setRestoredAt] = useState<string | null>(null);
  const [newProducerName, setNewProducerName] = useState('');
  const [newProducerRole, setNewProducerRole] = useState('');
  // Deleting the account is armed by typing its name, not by one more tap on
  // a dialog: there is no undo, and a tap is easy to make without reading.
  const [deleteTyped, setDeleteTyped] = useState('');
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const deleteArmed = !!username && normalizeUsername(deleteTyped) === normalizeUsername(username);

  const totalSpent = (settings.expenses || []).reduce((sum, e) => sum + (Number(e.cost) || 0), 0);
  const remaining = (settings.brandBudget || 0) - totalSpent;

  // What the page was last handed, so an incoming change can be told apart
  // from the page's own unsaved edits.
  const handedRef = useRef(initialSettings);
  useEffect(() => {
    const handed = handedRef.current;
    handedRef.current = initialSettings;
    // Take the new settings, but carry the draft's edits over them. Restoring
    // a show from the trash on this very page hands in new settings, and
    // replacing the draft with them threw away a brand name half-typed and a
    // remote just paired, with the dock that said "Unsaved changes" vanishing
    // rather than explaining.
    setSettings((draft) => {
      const next: AppSettings = { ...initialSettings };
      for (const key of Object.keys(draft) as (keyof AppSettings)[]) {
        if (JSON.stringify(draft[key]) !== JSON.stringify(handed[key])) {
          (next as unknown as Record<string, unknown>)[key] = draft[key];
        }
      }
      return next;
    });
  }, [initialSettings]);

  useEffect(() => {
    if (!pairing) return;
    function onKey(e: KeyboardEvent) {
      // Swallow it: the operator is pressing a remote, not typing, and Space
      // or Enter would otherwise also activate whatever has focus.
      e.preventDefault();
      e.stopPropagation();
      const result = keyFromEvent(e.key);
      if (!result.ok) {
        setPairError(explainFailure(result.reason));
        setPairing(false);
        return;
      }
      setPairError(null);
      setPairing(false);
      setSettings((s) => ({ ...s, remoteMusicKey: result.key }));
    }
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [pairing]);

  function handleSave() {
    onSave(settings);
  }

  function addProducer() {
    if (!newProducerName.trim() || !newProducerRole.trim()) return;
    const producer: Producer = {
      id: generateId(),
      name: newProducerName.trim(),
      role: newProducerRole.trim(),
    };
    setSettings((s) => ({ ...s, producers: [...s.producers, producer] }));
    setNewProducerName('');
    setNewProducerRole('');
  }

  function removeProducer(id: string) {
    setSettings((s) => ({
      ...s,
      producers: s.producers.filter((p) => p.id !== id),
    }));
  }

  function toggleShowType(type: string) {
    setSettings((s) => {
      const current = s.showTypes ?? [];
      return {
        ...s,
        showTypes: current.includes(type)
          ? current.filter((t) => t !== type)
          : [...current, type],
      };
    });
  }

  const trash = settings.trash || [];
  // Nothing on this page saves itself, unlike the rest of the app — so the
  // page has to say when something is waiting. Comparing against what was
  // handed in is the whole test: equal means there is nothing to save, and
  // nothing worth putting a button in front of the reader for.
  const dirty = JSON.stringify(settings) !== JSON.stringify(initialSettings);

  /**
   * Leave the page — after one question, if something here is unsaved.
   * Nothing on this page saves itself, so Back and Log out used to walk off
   * with a brand name typed and a remote paired and no word about either.
   */
  async function leave(go: () => void) {
    if (dirty) {
      // About this page's form, not the account: in co-producer view "Leave"
      // still throws the form's edits away, so it must still say so.
      const ok = await confirm(localConfirm({
        title: 'Leave without saving?',
        message: 'The changes on this page have not been saved. Leave now and they are gone.',
        confirmLabel: 'Leave',
        cancelLabel: 'Stay',
        danger: false,
      }));
      if (!ok) return;
    }
    go();
  }

  // Lent again after every render, so the nav asks about the edits as they
  // stand now, and taken back when the page closes.
  useEffect(() => {
    if (!leaveRef) return;
    leaveRef.current = (go) => { void leave(go); };
    return () => { leaveRef.current = null; };
  });

  return (
    <div className={`settings${dirty ? ' settings--dirty' : ''}`}>
      <PageHeader title="Settings" onBack={() => { void leave(onBack); }} backLabel="Shows" tabRoot />

      {onColorSchemeChange && (
        <div className="settings__card" data-tour="settings-appearance">
          <h2 className="settings__card-title">Appearance</h2>
          <div className="section-field">
            <span className="section-field__label">Color scheme</span>
            <p className="settings__hint">Pick the look that fits you. Applies across the whole app instantly.</p>
            <div className="settings__themes">
              {COLOR_SCHEMES.map((scheme) => (
                <button
                  key={scheme.id}
                  type="button"
                  className={`settings__theme ${colorScheme === scheme.id ? 'settings__theme--active' : ''}`}
                  onClick={() => onColorSchemeChange(scheme.id)}
                  aria-pressed={colorScheme === scheme.id}
                  title={scheme.description}
                >
                  <span
                    className="settings__theme-swatch"
                    style={{ background: scheme.bg }}
                    aria-hidden="true"
                  >
                    <span className="settings__theme-dot" style={{ background: scheme.swatch }} />
                  </span>
                  <span className="settings__theme-label">{scheme.label}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      <div className="settings__card" data-tour="settings-workspace">
        <h2 className="settings__card-title">Your workspace</h2>
        <PendingInline groupKey="settings:workspace" />
        <label className="section-field">
          <span className="section-field__label">Brand name</span>
          <input
            className="section-field__input"
            value={settings.brandName}
            onChange={(e) => setSettings((s) => ({ ...s, brandName: e.target.value }))}
            placeholder="e.g. Show Producer"
          />
        </label>

        {/* Set once, then rarely touched: the show types that pick your
            vocabulary, what you call the people you book, your producers,
            budget and house rules. Left open they made Settings a form you
            scrolled past rather than a page you could scan — it ran to five
            phone screens, which is why a card near the bottom was effectively
            unfindable. Folded away, all of it is still one tap from where it
            has always been. */}
        <details className="settings__details">
          <summary className="settings__details-summary">
            <span className="settings__details-title">Workspace details</span>
            <span className="settings__details-hint">
              Show types, wording, producers, budget, rules
            </span>
          </summary>
          <div className="settings__details-body">
          <div className="section-field">
            <span className="section-field__label">Show types</span>
            <p className="settings__hint">The kinds of shows you produce. Used to tailor your workspace.</p>
            <div className="settings__show-types">
              {/* Saved custom types (e.g. an "Other" value) that aren't in the preset list. */}
              {Array.from(new Set([...SHOW_TYPES, ...(settings.showTypes ?? [])])).map((type) => (
                <button
                  key={type}
                  type="button"
                  className={`settings__chip ${(settings.showTypes ?? []).includes(type) ? 'settings__chip--active' : ''}`}
                  onClick={() => toggleShowType(type)}
                  aria-pressed={(settings.showTypes ?? []).includes(type)}
                >
                  {type}
                </button>
              ))}
            </div>
          </div>

          <div className="section-field">
            <span className="section-field__label">Rolodex wording</span>
            <p className="settings__hint">
              What you call the people you book. Defaults to{' '}
              <strong>{defaultRolodexTerm(settings.showTypes).singular} Rolodex</strong> based on your show types — override it here.
            </p>
            <div className="settings__term-grid">
              <label className="settings__term-field">
                <span className="settings__term-label">Singular</span>
                <input
                  className="section-field__input"
                  value={settings.rolodexTermSingular ?? ''}
                  onChange={(e) => setSettings((s) => ({ ...s, rolodexTermSingular: e.target.value || undefined }))}
                  placeholder={defaultRolodexTerm(settings.showTypes).singular}
                />
              </label>
              <label className="settings__term-field">
                <span className="settings__term-label">Plural</span>
                <input
                  className="section-field__input"
                  value={settings.rolodexTermPlural ?? ''}
                  onChange={(e) => setSettings((s) => ({ ...s, rolodexTermPlural: e.target.value || undefined }))}
                  placeholder={defaultRolodexTerm(settings.showTypes).plural}
                />
              </label>
            </div>
          </div>

          <div className="section-field">
            <span className="section-field__label">Producers</span>
            <div className="settings__producer-block">
              {settings.producers.length === 0 && (
                <p className="settings__empty">No producers added yet.</p>
              )}
              {settings.producers.map((producer) => (
                <div key={producer.id} className="settings__producer-row">
                  <div className="settings__producer-content">
                    <span className="settings__producer-name">{producer.name}</span>
                    <span className="settings__producer-role">{producer.role}</span>
                  </div>
                  <button
                    className="btn btn--danger btn--sm"
                    onClick={() => removeProducer(producer.id)}
                  >
                    Remove
                  </button>
                </div>
              ))}
              <div className="settings__producer-add">
                <input
                  className="section-field__input settings__producer-input"
                  value={newProducerName}
                  onChange={(e) => setNewProducerName(e.target.value)}
                  placeholder="Producer name"
                  aria-label="Producer name"
                />
                <input
                  className="section-field__input settings__producer-input"
                  value={newProducerRole}
                  onChange={(e) => setNewProducerRole(e.target.value)}
                  placeholder="Role (e.g., Executive Producer)"
                  aria-label="Producer role"
                />
                <button className="btn btn--secondary settings__producer-add-btn" onClick={addProducer}>
                  Add
                </button>
              </div>
            </div>
          </div>

          <label className="section-field">
            <span className="section-field__label">Brand budget (Starting Amount)</span>
            <input
              className="section-field__input"
              type="number"
              value={settings.brandBudget}
              onChange={(e) => setSettings((s) => ({ ...s, brandBudget: Number(e.target.value) || 0 }))}
              placeholder="0.00"
              step="0.01"
            />
            <small className="settings__budget-hint">
              Total spent: ${totalSpent.toFixed(2)} | Remaining: ${remaining.toFixed(2)}
            </small>
          </label>

          <label className="section-field">
            <span className="section-field__label">Rules / Notes</span>
            <textarea
              className="section-field__textarea"
              value={settings.rules}
              onChange={(e) => setSettings((s) => ({ ...s, rules: e.target.value }))}
              placeholder="Enter rules, guidelines, or important notes..."
              rows={6}
            />
          </label>
          </div>
        </details>
      </div>


      {/* Running the show from the stage. The operator is often on the bill
          too, and once they are up there the laptop may as well be in another
          room — but the music still has to start and stop. A Bluetooth clicker
          in a pocket does that, and since no two clickers agree on what they
          send, the app learns this one rather than guessing. */}
      <div className="settings__card" data-tour="settings-remote">
        <h2 className="settings__card-title">Stage remote</h2>
        <p className="settings__hint">
          Pair a Bluetooth clicker to this computer, then teach the app its
          button. Pressing it during a show starts and stops the music, so you
          can run the sound from the stage.
        </p>

        {pairError && <p className="settings__sweep-error" role="alert">{pairError}</p>}

        <p className="settings__remote-state">
          {settings.remoteMusicKey
            ? `Paired to ${describeKey(settings.remoteMusicKey)}`
            : 'No remote paired'}
        </p>

        {producerLocked && <ProducerLock feature="Pairing a stage remote" compact />}
        <div className="settings__remote-actions">
          {!producerLocked && <button
            className="btn btn--secondary btn--sm"
            onClick={() => { setPairError(null); setPairing(true); }}
            disabled={pairing}
          >
            {pairing ? 'Press the button now\u2026' : settings.remoteMusicKey ? 'Pair a different one' : 'Pair a remote'}
          </button>}
          {settings.remoteMusicKey && !pairing && (
            <button
              className="btn btn--ghost btn--sm"
              onClick={() => setSettings((s) => ({ ...s, remoteMusicKey: undefined }))}
            >
              Forget
            </button>
          )}
        </div>

        <p className="settings__hint">
          The space bar, arrow keys and S do the same jobs on the laptop itself.
          Keep this window in front during the show — a remote can only reach an
          app the computer is actually looking at.
        </p>
      </div>


      {/* Four cards became one. "Recently deleted", "Earlier versions",
          "Storage" and the safety story are all one topic — where your work
          is and how to get it back — and splitting them across four equal
          cards, with the stage remote wedged between them, made the page
          four screens longer while saying none of them mattered more than
          the others. One card now, whose parts open when you need them,
          which is almost never. */}
      <div className="settings__card" data-tour="settings-data">
        <h2 className="settings__card-title">Your data</h2>
        {/* Reassurance, not instructions. It earns its place — careful work
            feels like a gamble when nothing says the work is safe — but four
            paragraphs of it sat between the reader and the backup button, and
            between them and every card below. Read once, then folded. */}
        <p className="settings__hint settings__data-line">
          Encrypted before it leaves your device, saved as you work, with a
          spare copy kept here.
        </p>
        <details className="settings__details">
          <summary className="settings__details-summary">
            <span className="settings__details-title">How your data is kept safe</span>
          </summary>
          <div className="settings__details-body">
          <ul className="settings__assurances">
            <li className="settings__assurance">
              <Icon name="lock" size={16} aria-hidden />
              <div>
                <strong>Encrypted before it leaves your device</strong>
                <span>
                  Your password is the encryption key. It's used the moment you sign in and then
                  discarded — never sent to us, and never written to this browser. What's stored
                  is unreadable without it. If you choose to connect Claude or ChatGPT, you separately
                  allow the server to decrypt your data for that connection until you disconnect it or it expires.
                </span>
              </div>
            </li>
            <li className="settings__assurance">
              <Icon name="cloud" size={16} aria-hidden />
              <div>
                <strong>Saved as you work</strong>
                <span>
                  {lastSavedAt
                    ? `Last confirmed save ${new Date(lastSavedAt).toLocaleString(undefined, {
                        month: 'short',
                        day: 'numeric',
                        hour: 'numeric',
                        minute: '2-digit',
                      })}. `
                    : 'Every change saves on its own. '}
                  There's no save button to forget, and a failed save keeps retrying instead of
                  giving up.
                </span>
              </div>
            </li>
            <li className="settings__assurance">
              <Icon name="shield" size={16} aria-hidden />
              <div>
                <strong>A spare copy on this device, and earlier versions on the account</strong>
                <span>
                  If a save can't get through, your edits are held here and re-sent next time the
                  app opens. Closing the app mid-edit doesn't lose anything. And every save keeps
                  the version it replaced, so a wrong edit can be undone from the list below.
                </span>
              </div>
            </li>
            <li className="settings__assurance">
              <Icon name="download" size={16} aria-hidden />
              <div>
                <strong>A copy you own outright</strong>
                <span>
                  {lastBackupAt
                    ? `You last downloaded a backup on ${new Date(lastBackupAt).toLocaleDateString(
                        undefined,
                        { month: 'long', day: 'numeric', year: 'numeric' },
                      )}.`
                    : "You haven't downloaded a backup yet — worth doing once your shows matter."}{' '}
                  It's a plain file with every show, contact, and expense in it, readable without
                  this app.
                </span>
              </div>
            </li>
          </ul>
          </div>
        </details>
        {onExport && !review && (
          <button className="btn btn--secondary settings__backup-btn" onClick={onExport}>
            Download a backup
          </button>
        )}
        {review && (
          <AskButton kind="download" action={{ type: 'backup' }} className="btn btn--secondary settings__backup-btn">
            Download a backup
          </AskButton>
        )}
        {onRestoreShow && onDeleteForever && (
          <details className="settings__details">
            <summary className="settings__details-summary">
              <span className="settings__details-title">Recently deleted</span>
              <span className="settings__details-hint">{trash.length === 0 ? 'Nothing deleted' : `${trash.length} item${trash.length === 1 ? '' : 's'}`}</span>
            </summary>
            <div className="settings__details-body">
              <PendingInline groupKey="settings:trash" />
              <p className="settings__hint">
                Deleted shows are kept here so you can put them back. A restored show comes back
                exactly as it was, in the same place in your list.
              </p>

              {trash.length === 0 ? (
                <p className="settings__empty">Nothing deleted.</p>
              ) : (
                <>
                  <ul className="settings__trash-list">
                    {trash.map((item) => (
                      <li key={item.id} className="settings__trash-row">
                        <div className="settings__trash-info">
                          <span className="settings__trash-name">{item.data.name || 'Untitled show'}</span>
                          <span className="settings__trash-date">
                            Deleted {new Date(item.deletedAt).toLocaleDateString()}
                          </span>
                        </div>
                        <div className="settings__trash-actions">
                          <button className="btn btn--secondary btn--sm" onClick={() => onRestoreShow(item.id)}>
                            Restore
                          </button>
                          <button
                            className="btn btn--danger btn--sm"
                            onClick={async () => {
                              if (await confirm(`Permanently delete "${item.data.name}"? This can't be undone.`)) {
                                onDeleteForever(item.id);
                              }
                            }}
                          >
                            Delete
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                  {onEmptyTrash && (
                    <button
                      className="btn btn--ghost btn--sm settings__trash-empty"
                      onClick={async () => {
                        if (await confirm(`Permanently delete all ${trash.length} item(s)? This can't be undone.`)) {
                          onEmptyTrash();
                        }
                      }}
                    >
                      Empty trash
                    </button>
                  )}
                </>
              )}
            </div>
          </details>
        )}
        {onListSnapshots && onRestoreSnapshot && (
          <details className="settings__details">
            <summary className="settings__details-summary">
              <span className="settings__details-title">Earlier versions</span>
              <span className="settings__details-hint">Roll back to how it was</span>
            </summary>
            <div className="settings__details-body">
              <p className="settings__hint">
                A copy is kept before every save: the latest dozen, then one a day for a month.
                Restoring one is a save like any other, so the version you replace is kept too.
              </p>

              {snapshotsError && <p className="settings__sweep-error" role="alert">{snapshotsError}</p>}
              {restoredAt && (
                <p className="settings__sweep-result" role="status">
                  Restored the version from {snapshotLabel(restoredAt)}.
                </p>
              )}

              {snapshots === null ? (
                <button
                  className="btn btn--secondary btn--sm"
                  disabled={snapshotsBusy}
                  onClick={async () => {
                    setSnapshotsBusy(true);
                    setSnapshotsError(null);
                    try {
                      setSnapshots(await onListSnapshots());
                    } catch (err) {
                      setSnapshotsError(err instanceof Error ? err.message : 'Could not fetch earlier versions.');
                    } finally {
                      setSnapshotsBusy(false);
                    }
                  }}
                >
                  {snapshotsBusy ? 'Looking\u2026' : 'Show earlier versions'}
                </button>
              ) : snapshots.length === 0 ? (
                <p className="settings__empty">No earlier versions yet — one is kept from your next save.</p>
              ) : (
                <ul className="settings__versions">
                  {snapshots.map((snapshot) => (
                    <li key={`${snapshot.kind}-${snapshot.at}`} className="settings__version">
                      <div className="settings__version-info">
                        <span className="settings__version-when">{snapshotLabel(snapshot.at)}</span>
                        <span className="settings__version-what">{snapshotWhat(snapshot)}</span>
                      </div>
                      <button
                        className="btn btn--secondary btn--sm"
                        disabled={snapshotsBusy}
                        onClick={async () => {
                          const ok = await confirm({
                            message:
                              snapshot.kind === 'shows'
                                ? `Replace your shows with the ${snapshotWhat(snapshot)} saved ${snapshotLabel(snapshot.at)}? What you have now is kept as an earlier version.`
                                : `Replace your Rolodex, contracts and settings with the version saved ${snapshotLabel(snapshot.at)}? What you have now is kept as an earlier version.`,
                            confirmLabel: 'Restore',
                          });
                          if (!ok) return;
                          setSnapshotsBusy(true);
                          setSnapshotsError(null);
                          try {
                            await onRestoreSnapshot(snapshot);
                            setRestoredAt(snapshot.at);
                            // The list is stale the moment a restore saves.
                            setSnapshots(null);
                          } catch (err) {
                            setSnapshotsError(err instanceof Error ? err.message : 'That restore did not finish.');
                          } finally {
                            setSnapshotsBusy(false);
                          }
                        }}
                      >
                        Restore
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </details>
        )}
        {onSweepMedia && (
          <details className="settings__details">
            <summary className="settings__details-summary">
              <span className="settings__details-title">Unused files</span>
              <span className="settings__details-hint">Free space left by deleted shows</span>
            </summary>
            <div className="settings__details-body">
              <p className="settings__hint">
                Deleting a show now removes its photos and audio too. Shows deleted
                before that left their files behind, where nothing can reach them.
                This finds those and clears them out.
              </p>

              {sweepError && <p className="settings__sweep-error" role="alert">{sweepError}</p>}

              {sweepFound === null ? (
                <button
                  className="btn btn--secondary btn--sm"
                  disabled={sweepBusy}
                  onClick={async () => {
                    setSweepBusy(true);
                    setSweepError(null);
                    try {
                      const report = await onSweepMedia(true);
                      setSweepFound(report);
                    } catch (err) {
                      setSweepError(err instanceof Error ? err.message : 'That scan did not finish.');
                    } finally {
                      setSweepBusy(false);
                    }
                  }}
                >
                  {sweepBusy ? 'Scanning\u2026' : 'Find unused files'}
                </button>
              ) : sweepDone ? (
                <p className="settings__sweep-result">
                  {sweepDone.removed === 0
                    ? 'Nothing to clear \u2014 every stored file is in use.'
                    : `Cleared ${sweepDone.removed} file${sweepDone.removed === 1 ? '' : 's'}, freeing ${formatBytes(sweepDone.bytes)}.`}
                  {sweepDone.failed > 0 && ` ${sweepDone.failed} could not be removed; try again later.`}
                </p>
              ) : sweepFound.removed === 0 ? (
                <p className="settings__sweep-result">
                  Nothing to clear \u2014 all {sweepFound.scanned} stored file
                  {sweepFound.scanned === 1 ? '' : 's'} are in use.
                </p>
              ) : (
                <>
                  <p className="settings__sweep-result">
                    {sweepFound.removed} unused file{sweepFound.removed === 1 ? '' : 's'},
                    {' '}{formatBytes(sweepFound.bytes)} of {sweepFound.scanned} stored.
                  </p>
                  <button
                    className="btn btn--danger btn--sm"
                    disabled={sweepBusy}
                    onClick={async () => {
                      const ok = await confirm({
                        message: `Delete ${sweepFound.removed} unused file(s) and free ${formatBytes(sweepFound.bytes)}? Nothing in your shows points at them, and this can't be undone.`,
                        confirmLabel: 'Delete them',
                      });
                      if (!ok) return;
                      setSweepBusy(true);
                      setSweepError(null);
                      try {
                        setSweepDone(await onSweepMedia(false));
                      } catch (err) {
                        setSweepError(err instanceof Error ? err.message : 'That cleanup did not finish.');
                      } finally {
                        setSweepBusy(false);
                      }
                    }}
                  >
                    {sweepBusy ? 'Clearing\u2026' : 'Delete them'}
                  </button>
                </>
              )}
            </div>
          </details>
        )}
      </div>

      {billing && <PlanCard {...billing} />}

      {session && <ChatGPTSettings key={session.userId} session={session} />}
      {session && (
        <CoproducersCard
          key={session.userId}
          session={session}
          data={ownerData}
          onOpenRequests={onOpenRequests}
          onLinksChanged={onCoproducerLinksChanged}
        />
      )}

      {review && (
        <div className="settings__card" data-tour="settings-account">
          <h2 className="settings__card-title">Account</h2>
          <p className="settings__hint">
            You're viewing this account as a co-producer ({review.label}). Your access ends{' '}
            {new Date(review.expiresAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}{' '}
            unless the owner withdraws it sooner.
          </p>
          <div className="settings__account-actions">
            {onLogout && (
              <button className="btn btn--ghost" onClick={() => { void leave(onLogout); }}>
                Leave co-producer view
              </button>
            )}
          </div>
        </div>
      )}

      {!review && <div className="settings__card" data-tour="settings-account">
        <h2 className="settings__card-title">Account</h2>
        {username && (
          <p className="settings__hint">
            Signed in as <strong>{username}</strong>.
          </p>
        )}
        <p className="settings__hint">
          There's no password reset — your password is the key to your own encryption, so nobody
          can restore it for you. Keep it somewhere safe.
        </p>
        <div className="settings__account-actions">
          {onLogout && (
            <button className="btn btn--ghost" onClick={() => { void leave(onLogout); }}>
              Log out
            </button>
          )}
        </div>
        {onDeleteAccount && username && (
          <details className="settings__details">
            <summary className="settings__details-summary">
              <span className="settings__details-title">Delete account</span>
              <span className="settings__details-hint">Remove it and everything in it, for good</span>
            </summary>
            <div className="settings__details-body">
              <p className="settings__hint">
                This deletes your account and everything stored with it: shows, Rolodex, contracts
                and signed agreements, files, and earlier versions. Links you’ve sent stop working,
                and a Producer subscription is cancelled straight away. It can’t be undone —
                download a backup first if you want to keep anything.
              </p>
              <label className="section-field">
                <span className="section-field__label">
                  Type your username, <strong>{username}</strong>, to confirm
                </span>
                <input
                  className="section-field__input"
                  value={deleteTyped}
                  onChange={(e) => setDeleteTyped(e.target.value)}
                  autoComplete="off"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  disabled={deleteBusy}
                />
              </label>
              {deleteError && <p className="settings__sweep-error" role="alert">{deleteError}</p>}
              <button
                className="btn btn--danger btn--sm"
                disabled={!deleteArmed || deleteBusy}
                onClick={async () => {
                  setDeleteBusy(true);
                  setDeleteError(null);
                  try {
                    // On success the app signs out and this page goes with it.
                    await onDeleteAccount();
                  } catch (err) {
                    setDeleteError(deleteFailure(err));
                    setDeleteBusy(false);
                  }
                }}
              >
                {deleteBusy ? 'Deleting\u2026' : 'Delete my account'}
              </button>
            </div>
          </details>
        )}
      </div>}
      {/* Every other screen in this app saves itself, so a red button sitting
          permanently mid-page here asked to be pressed for no reason and gave
          the page a second thing shouting for attention. It is a bar now, on
          screen only while something is genuinely unsaved.

          Last in the page, because that is the only place a bottom-sticky
          element stays put: placed mid-page it pins for the first screen and
          then scrolls away exactly when you have gone far enough to need it. */}
      {dirty && (
        <div className="settings__dock">
          <span className="settings__dock-text">Unsaved changes</span>
          <button className="btn btn--primary settings__dock-save" onClick={handleSave} disabled={saving}>
            {saving ? 'Saving\u2026' : 'Save'}
          </button>
        </div>
      )}
      {confirmDialog}
    </div>
  );
}
