import { describe, expect, it, vi } from 'vitest';
import { BACK_LEVEL, TIDY_DELAY_MS, createBackStack, type BackStackHost } from './backStack';

/** A session history that behaves like a browser's, with timers run by hand. */
function fakeHost(initial: unknown[] = [null]) {
  const stack = [...initial];
  let index = stack.length - 1;
  const listeners: Record<string, ((event: { state?: unknown }) => void)[]> = {};
  let timers: { id: number; fn: () => void; ms: number }[] = [];
  let nextId = 1;
  let traversals = 0;
  const host: BackStackHost = {
    history: {
      get state() { return stack[index]; },
      pushState(data) { stack.splice(index + 1); stack.push(data); index += 1; },
      replaceState(data) { stack[index] = data; },
      go(delta) {
        traversals += 1;
        const to = index + delta;
        if (to < 0 || to >= stack.length) return;
        // A traversal lands later, as a task.
        timers.push({ id: nextId++, ms: 0, fn: () => { index = to; for (const fn of listeners.popstate ?? []) fn({ state: stack[index] }); } });
      },
    },
    addEventListener(type, fn) { (listeners[type] ??= []).push(fn); },
    setTimeout(fn, ms) { const id = nextId++; timers.push({ id, fn, ms }); return id; },
    clearTimeout(handle) { timers = timers.filter((t) => t.id !== (handle as number)); },
  };
  function run(upTo: number) {
    for (let guard = 0; guard < 50; guard++) {
      const due = timers.filter((t) => t.ms <= upTo);
      if (due.length === 0) return;
      timers = timers.filter((t) => t.ms > upTo);
      for (const t of due) t.fn();
    }
    throw new Error('never settled');
  }
  return {
    host,
    /** Run what is due at once, and what that queues. */
    settle() { run(0); },
    /** Let a quiet moment pass: long enough to tidy, not to give up on a traversal. */
    idle() { run(TIDY_DELAY_MS); },
    /** Let every timer run out. */
    expire() { run(Infinity); },
    /** The user's own Back and Forward. They are not this module's traversals. */
    back() { host.history.go(-1); traversals -= 1; },
    forward() { host.history.go(1); traversals -= 1; },
    fire(type: string) { for (const fn of listeners[type] ?? []) fn({}); },
    /** Traversals the module itself asked for. */
    get traversals() { return traversals; },
    get length() { return stack.length; },
    get index() { return index; },
  };
}

describe('the system Back', () => {
  it('closes what is open instead of leaving', () => {
    const h = fakeHost();
    const stack = createBackStack(h.host);
    const close = vi.fn();
    const remove = stack.add(BACK_LEVEL.screen, () => { close(); remove(); });
    h.settle();
    expect(h.index).toBe(1);

    h.back();
    h.idle();
    expect(close).toHaveBeenCalledTimes(1);
    expect(h.index).toBe(0);
    expect(h.traversals).toBe(0);
  });

  it('asks the thing on top, whichever registered first', () => {
    const h = fakeHost();
    const stack = createBackStack(h.host);
    const calls: string[] = [];
    // A child's effect runs before its parent's: Run Show registers ahead of the show it is over.
    const removeOverlay = stack.add(BACK_LEVEL.overlay, () => { calls.push('overlay'); removeOverlay(); });
    const removeScreen = stack.add(BACK_LEVEL.screen, () => { calls.push('screen'); removeScreen(); });
    const removeDialog = stack.add(BACK_LEVEL.dialog, () => { calls.push('dialog'); removeDialog(); });
    h.settle();
    expect(h.index).toBe(3);

    for (let i = 0; i < 3; i++) { h.back(); h.idle(); }
    expect(calls).toEqual(['dialog', 'overlay', 'screen']);
    expect(h.index).toBe(0);
  });

  it('stays, and can be asked again, when the screen declines to close', () => {
    const h = fakeHost();
    const stack = createBackStack(h.host);
    const ask = vi.fn();
    stack.add(BACK_LEVEL.screen, ask);
    h.settle();

    h.back();
    h.idle();
    expect(ask).toHaveBeenCalledTimes(1);
    expect(h.index).toBe(1);

    h.back();
    h.idle();
    expect(ask).toHaveBeenCalledTimes(2);
  });

  it('drops the entry of something closed by its own button, after a beat', () => {
    const h = fakeHost();
    const stack = createBackStack(h.host);
    const onBack = vi.fn();
    const remove = stack.add(BACK_LEVEL.dialog, onBack);
    h.settle();
    remove();
    h.settle();
    // Not yet: the same tap may have asked for a reload.
    expect(h.traversals).toBe(0);
    expect(h.index).toBe(1);
    h.idle();
    expect(h.index).toBe(0);
    expect(onBack).not.toHaveBeenCalled();
  });

  it('does not go back through history under a page that is leaving', () => {
    const h = fakeHost();
    const stack = createBackStack(h.host);
    const remove = stack.add(BACK_LEVEL.dialog, () => {});
    h.settle();
    // "Reload" in a dialog: the dialog closes and the page reloads.
    remove();
    h.fire('beforeunload');
    h.idle();
    expect(h.traversals).toBe(0);
  });

  it('tidies after all when the page said it was leaving and stayed', () => {
    const h = fakeHost();
    const stack = createBackStack(h.host);
    const remove = stack.add(BACK_LEVEL.dialog, () => {});
    h.settle();
    remove();
    // A mailto: link.
    h.fire('beforeunload');
    h.expire();
    expect(h.index).toBe(0);
  });

  it('reuses a spare entry for the next thing to open', () => {
    const h = fakeHost();
    const stack = createBackStack(h.host);
    const remove = stack.add(BACK_LEVEL.dialog, () => {});
    h.settle();
    remove();
    h.settle();
    const onBack = vi.fn();
    const removeNext = stack.add(BACK_LEVEL.dialog, () => { onBack(); removeNext(); });
    h.idle();
    expect(h.index).toBe(1);
    expect(h.length).toBe(2);
    expect(h.traversals).toBe(0);

    h.back();
    h.idle();
    expect(onBack).toHaveBeenCalledTimes(1);
    expect(h.index).toBe(0);
  });

  it('costs history nothing to swap one screen for another', () => {
    const h = fakeHost();
    const stack = createBackStack(h.host);
    const remove = stack.add(BACK_LEVEL.screen, () => {});
    h.settle();
    remove();
    stack.add(BACK_LEVEL.screen, () => {});
    h.idle();
    expect(h.index).toBe(1);
    expect(h.length).toBe(2);
    expect(h.traversals).toBe(0);
  });

  it('closes the screen when Back lands on a spare entry, and leaves none behind', () => {
    const h = fakeHost();
    const stack = createBackStack(h.host);
    const closeScreen = vi.fn();
    const removeScreen = stack.add(BACK_LEVEL.screen, () => { closeScreen(); removeScreen(); });
    const removeDialog = stack.add(BACK_LEVEL.dialog, () => {});
    h.settle();
    removeDialog();
    h.settle();
    // Before the spare entry is tidied, Back.
    h.back();
    h.settle();
    h.idle();
    expect(closeScreen).toHaveBeenCalledTimes(1);
    expect(h.index).toBe(0);
  });

  it('walks back out of a stale entry reached with Forward', () => {
    const h = fakeHost();
    const stack = createBackStack(h.host);
    const onBack = vi.fn();
    const remove = stack.add(BACK_LEVEL.screen, () => { onBack(); remove(); });
    h.settle();
    h.back();
    h.idle();
    h.forward();
    h.idle();
    expect(h.index).toBe(0);
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('starts again from where a reload landed, without touching history as the page loads', () => {
    const h = fakeHost([null, { appBackDepth: 1, appBackLoad: 'before' }, { appBackDepth: 2, appBackLoad: 'before' }]);
    const stack = createBackStack(h.host, 'after');
    h.expire();
    expect(h.traversals).toBe(0);
    expect(h.index).toBe(2);

    // What opens now is backed out of as usual.
    const onBack = vi.fn();
    const remove = stack.add(BACK_LEVEL.screen, () => { onBack(); remove(); });
    h.settle();
    h.back();
    h.idle();
    expect(onBack).toHaveBeenCalledTimes(1);
    expect(h.index).toBe(2);

    // Back from there steps over what the last load left, to where it began.
    h.back();
    h.idle();
    expect(onBack).toHaveBeenCalledTimes(1);
    expect(h.index).toBe(0);
  });

  it('still works when something else replaced the first entry\'s state', () => {
    const h = fakeHost();
    const stack = createBackStack(h.host);
    // The return from checkout clears the query string this way.
    h.host.history.replaceState(null, '');
    const onBack = vi.fn();
    const remove = stack.add(BACK_LEVEL.screen, () => { onBack(); remove(); });
    h.settle();
    h.back();
    h.idle();
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('recovers when the entries it meant to leave are not there', () => {
    const h = fakeHost();
    const stack = createBackStack(h.host);
    const remove = stack.add(BACK_LEVEL.dialog, () => {});
    h.settle();
    remove();
    // The entry went missing: the traversal has nowhere to land.
    h.host.history.go = () => {};
    h.expire();
    const onBack = vi.fn();
    stack.add(BACK_LEVEL.screen, onBack);
    h.expire();
    expect(h.length).toBeGreaterThan(1);
  });
});
