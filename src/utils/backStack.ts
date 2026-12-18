import { useEffect, useRef } from 'react';

/**
 * The system Back, wired to the app's own screens.
 *
 * The app is one document with no routes: a show, a sheet, Run Show are all
 * state. So the phone's Back (the Android button or gesture, the edge swipe
 * in a browser) had nothing of the app's to go back through, and left it:
 * out of the installed app to the home screen, or to the page before it in a
 * tab. An app goes up one screen instead.
 *
 * Each thing that can be backed out of registers while it is open. The stack
 * keeps a history entry for each registered thing, so a Back lands on an entry
 * of the app's own and arrives here as a popstate; the thing on top is asked
 * to close, the same way its own Back or X button asks it.
 *
 * Closing is the owner's decision, not this module's. Settings with unsaved
 * changes and a show that is under way both ask first and may stay. So a Back
 * never removes anything itself: it calls `onBack`, and the entry it used up
 * is put back if the thing is still open afterwards.
 */

/** Higher levels sit over lower ones, whichever registered first. */
export const BACK_LEVEL = { screen: 0, overlay: 1, drawer: 2, dialog: 3 } as const;

interface Entry {
  level: number;
  seq: number;
  onBack: () => void;
}

/** The parts of `window` this needs, so the tests can stand in for it. */
export interface BackStackHost {
  history: {
    readonly state: unknown;
    pushState(data: unknown, unused: string): void;
    replaceState(data: unknown, unused: string): void;
    go(delta: number): void;
  };
  addEventListener(type: string, listener: (event: { state?: unknown }) => void): void;
  setTimeout(handler: () => void, ms: number): unknown;
  clearTimeout(handle: never): void;
}

const DEPTH = 'appBackDepth';
const LOAD = 'appBackLoad';

/**
 * How long after something closes by its own button its spare entry is
 * dropped. Not at once: see `tidy`.
 */
export const TIDY_DELAY_MS = 300;
/** How long a traversal this module asked for may take before it is given up on. */
const TRAVERSAL_TIMEOUT_MS = 1500;
/** How long a page that said it was leaving is believed. */
const LEAVING_MS = 3000;

export function createBackStack(host: BackStackHost, loadId: string = Math.random().toString(36).slice(2)) {
  const entries: Entry[] = [];
  let seq = 0;
  // Entries of this load's own behind the current one. It can run ahead of
  // the stack: something closed by its own button leaves its entry spare,
  // and the next thing to open takes it over.
  let depth = 0;
  // A traversal this module started and has not yet seen land.
  let traversing: unknown = null;
  let syncing = false;
  let tidying: unknown = null;
  let leaving = false;

  function markOf(state: unknown): { depth: number; own: boolean } {
    const record = (state ?? {}) as Record<string, unknown>;
    const value = record[DEPTH];
    // An entry with no mark at all is this load's first: something else
    // (the return from checkout) replaced its state.
    const own = record[LOAD] === loadId || record[LOAD] === undefined;
    return { depth: typeof value === 'number' && value > 0 ? value : 0, own };
  }

  /** Call the current entry `at` deep, whatever it was. */
  function rebase(at: number) {
    depth = at;
    host.history.replaceState({ [DEPTH]: at, [LOAD]: loadId }, '');
  }

  function top(): Entry | undefined {
    let best: Entry | undefined;
    for (const entry of entries) {
      if (!best || entry.level > best.level || (entry.level === best.level && entry.seq > best.seq)) best = entry;
    }
    return best;
  }

  /** Go `delta` entries, and take the popstate it ends in as this module's own. */
  function traverse(delta: number, land: number) {
    traversing = host.setTimeout(() => {
      // No popstate came: the entries were not there to go through. This
      // entry is as far as the app's own go, so it is marked as what was
      // aimed for, or every Back from here would read as Forward.
      traversing = null;
      rebase(land);
      sync();
    }, TRAVERSAL_TIMEOUT_MS);
    host.history.go(delta);
  }

  /** Give everything open an entry of its own. */
  function sync() {
    syncing = false;
    // History is mid-move: a push now would land on the wrong entry. The
    // popstate that ends the move comes back here.
    if (traversing !== null) return;
    while (depth < entries.length) {
      depth += 1;
      host.history.pushState({ [DEPTH]: depth, [LOAD]: loadId }, '');
    }
    if (depth > entries.length) scheduleTidy();
  }

  // Batched: leaving one screen for another closes one entry and opens one in
  // the same commit, which should cost history nothing.
  function scheduleSync() {
    if (syncing) return;
    syncing = true;
    host.setTimeout(sync, 0);
  }

  /**
   * Drop the entries of things that closed by their own button.
   *
   * Left alone they cost a Back each: from the show list, a press that does
   * nothing before the one that leaves. But going back through history is a
   * navigation, and it cancels one already under way. Run as things closed,
   * it stopped the reload or the redirect that the same tap had asked for.
   * So it waits a beat, and stands down for a page that is leaving.
   */
  function tidy() {
    tidying = null;
    if (traversing !== null || leaving) return;
    const spare = depth - entries.length;
    if (spare <= 0) return;
    depth -= spare;
    traverse(-spare, depth);
  }

  function scheduleTidy() {
    if (tidying !== null) host.clearTimeout(tidying as never);
    tidying = host.setTimeout(tidy, TIDY_DELAY_MS);
  }

  host.addEventListener('popstate', (event) => {
    const mark = markOf(event.state);
    if (traversing !== null) {
      host.clearTimeout(traversing as never);
      traversing = null;
      if (mark.own) depth = mark.depth;
      else rebase(0);
      sync();
      return;
    }
    if (!mark.own) {
      // Behind the entry this load began on are the screens of the visit
      // before a reload. Nothing here is open to go back to: step over them
      // to the entry that visit began on, and begin again from there.
      if (mark.depth > 0) traverse(-mark.depth, 0);
      else rebase(0);
      return;
    }
    const wentBack = mark.depth < depth;
    depth = mark.depth;
    // Forward lands in an entry of something since closed. It is spare, and
    // is tidied like any other.
    if (wentBack) top()?.onBack();
    scheduleSync();
    scheduleTidy();
  });

  const leave = () => {
    leaving = true;
    // A download or a mailto: link says it is leaving and does not.
    host.setTimeout(() => {
      leaving = false;
      if (depth > entries.length) scheduleTidy();
    }, LEAVING_MS);
  };
  host.addEventListener('beforeunload', leave);
  host.addEventListener('pagehide', leave);

  // A reload keeps the session's history. Whatever this entry was to the
  // last load, it is where this one starts.
  rebase(0);

  return {
    /** Register something Back should close. Returns its removal. */
    add(level: number, onBack: () => void): () => void {
      const entry: Entry = { level, seq: (seq += 1), onBack };
      entries.push(entry);
      scheduleSync();
      return () => {
        const at = entries.indexOf(entry);
        if (at === -1) return;
        entries.splice(at, 1);
        scheduleSync();
      };
    },
  };
}

let shared: ReturnType<typeof createBackStack> | null = null;

function sharedStack() {
  if (!shared && typeof window !== 'undefined') shared = createBackStack(window as unknown as BackStackHost);
  return shared;
}

/**
 * Start listening as the page loads, not when the first screen opens.
 *
 * A reload lands on the show list with the last visit's entries still behind
 * it. Nothing registers on the list, so without this nothing was listening
 * when Back went into them, and it did nothing at all, once per stale entry,
 * before it left.
 */
export function startSystemBack(): void {
  sharedStack();
}

/**
 * While `active`, the system Back calls `onBack` instead of leaving the app.
 *
 * `onBack` should do what the screen's own Back or close control does,
 * including asking first. It need not close anything.
 */
export function useSystemBack(active: boolean, onBack: () => void, level: number = BACK_LEVEL.dialog): void {
  const latest = useRef(onBack);
  useEffect(() => {
    latest.current = onBack;
  });
  useEffect(() => {
    if (!active) return undefined;
    return sharedStack()?.add(level, () => latest.current());
  }, [active, level]);
}
