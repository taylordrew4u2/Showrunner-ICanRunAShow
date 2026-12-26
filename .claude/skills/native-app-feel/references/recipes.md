# Recipes

Adapt these to the project. Names, file layout and framework are examples.

## Contents

- Base touch and scroll CSS
- Viewport and iOS tags
- Lock zoom only when installed
- Invisible larger tap target
- Back stack for apps without routes
- Tab roots and tab re-tap
- Boot splash
- Auditing in a real browser

## Base touch and scroll CSS

```css
html {
  -webkit-text-size-adjust: 100%;
  -webkit-tap-highlight-color: transparent;
  overflow-x: clip; /* not hidden: hidden makes a scroll container and breaks sticky */
}

body {
  min-height: 100dvh;
  overflow-x: clip;
  overscroll-behavior-y: contain; /* on body, never on html */
}

button, [role='button'], a.button {
  touch-action: manipulation;
  -webkit-touch-callout: none;
}

button, [role='button'], nav, label {
  -webkit-user-select: none;
  user-select: none;
}

/* Hover only where there is a pointer that hovers. */
@media (hover: hover) {
  .card:hover { /* the project's existing hover rule, moved in here */ }
}

/* Scrollable sheets keep their scroll to themselves. */
.sheet { overscroll-behavior: contain; }

/* Fixed bars clear the notch and home indicator. */
.top-bar    { padding-top: env(safe-area-inset-top); }
.bottom-bar { padding-bottom: env(safe-area-inset-bottom); }
```

## Viewport and iOS tags

```html
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
<meta name="theme-color" content="EXISTING_BACKGROUND" />
<meta name="apple-mobile-web-app-capable" content="yes" />
<meta name="mobile-web-app-capable" content="yes" />
<meta name="apple-mobile-web-app-title" content="App Name" />
<link rel="apple-touch-icon" href="/apple-touch-icon.png" />
```

## Lock zoom only when installed

A browser tab keeps zoom. The installed app does not.

```ts
function isInstalled(): boolean {
  return window.matchMedia('(display-mode: standalone)').matches
    || (navigator as { standalone?: boolean }).standalone === true;
}

if (isInstalled()) {
  document.documentElement.classList.add('app-installed');
  const viewport = document.querySelector('meta[name="viewport"]');
  viewport?.setAttribute('content', `${viewport.getAttribute('content')}, maximum-scale=1, user-scalable=no`);
  // iOS ignores user-scalable in places; it obeys this.
  document.addEventListener('gesturestart', (e) => e.preventDefault());
}
```

## Invisible larger tap target

```css
.icon-button { position: relative; }
.icon-button::after {
  content: '';
  position: absolute;
  inset: 50% auto auto 50%;
  width: max(100%, 44px);
  height: max(100%, 44px);
  transform: translate(-50%, -50%);
}
```

## Back stack for apps without routes

For a single-page app whose screens are state. If the app has a router, use
the router: make dialogs and sheets routes or search params instead.

The idea: everything that can be backed out of registers while it is open.
Keep one history entry for each. A Back then lands on one of the app's own
entries and arrives as `popstate`; ask the top thing to close, the same way
its own close button does.

Rules that matter:

- **Back calls the owner's close handler. It never closes anything itself.**
  A screen with unsaved changes may ask and stay. If it is still open after
  the handler ran, push the entry back.
- **Order by level, not by registration.** A child's effect runs before its
  parent's, so a sheet mounted in the same commit as its screen registers
  first. Give screen, overlay, drawer and dialog increasing levels.
- **Batch.** Swapping one screen for another removes one and adds one in the
  same tick; that should cost history nothing.
- **Never traverse on load.** After a reload, old entries are still behind
  the page. Mark entries with an id for this page load, `replaceState` the
  current one as the base, and step over foreign entries only when the user's
  own Back lands on one.
- **Clean up late and stand down when leaving.** Something closed by its own
  button leaves a spare entry. Reuse it for the next thing to open. Drop
  spares with `history.go(-n)` only after a delay of about 300ms, and not at
  all once `beforeunload` or `pagehide` has fired, because a traversal
  cancels a reload or redirect already under way.
- **Swallow your own popstate.** Set a flag before a traversal you start and
  treat the next `popstate` as yours. Give up on the flag after a timeout in
  case the entries were not there.

Shape of the API:

```ts
const LEVEL = { screen: 0, overlay: 1, drawer: 2, dialog: 3 } as const;

// React; the same idea works as a mount/unmount pair in any framework.
function useSystemBack(active: boolean, onBack: () => void, level = LEVEL.dialog) {
  const latest = useRef(onBack);
  useEffect(() => { latest.current = onBack; });
  useEffect(() => {
    if (!active) return;
    return backStack.add(level, () => latest.current());
  }, [active, level]);
}

// In the shared dialog component: Back dismisses, as Escape does.
useSystemBack(true, onClose, LEVEL.dialog);

// At the app root: Back goes up one screen.
useSystemBack(view !== 'home', () => navigate(parentOf(view)), LEVEL.screen);
```

Core of the stack:

```ts
host.addEventListener('popstate', (event) => {
  const mark = markOf(event.state);          // { depth, own }
  if (traversing) { /* ours: adopt mark.depth, sync, return */ }
  if (!mark.own)  { /* from before a reload: step over, rebase, return */ }
  const wentBack = mark.depth < depth;
  depth = mark.depth;
  if (wentBack) top()?.onBack();
  scheduleSync();   // push entries until depth === open things
  scheduleTidy();   // later, drop spare entries unless the page is leaving
});
```

Make the module take its `history`, timers and listeners as an argument so it
can be unit tested with a fake session history.

## Tab roots and tab re-tap

```css
/* Only where the tab bar is on screen. */
@media (max-width: 899px) {
  .page-header__back--tab-root { display: none; }
}
```

```ts
function navigate(id: Tab) {
  if (id === current) {
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: 0, behavior: calm ? 'auto' : 'smooth' });
    return;
  }
  // ...
}
```

## Boot splash

Pure HTML and CSS in the entry document, removed after first paint. Use the
existing background colour and logo.

```html
<div id="boot-splash" aria-hidden="true"><img src="/logo.svg" width="72" height="72" alt="" /></div>
<style>
  #boot-splash { position: fixed; inset: 0; z-index: 9999; display: grid; place-items: center; background: EXISTING_BACKGROUND; transition: opacity .2s; }
  #boot-splash.hidden { opacity: 0; pointer-events: none; }
</style>
```

## Auditing in a real browser

```js
import { chromium, devices } from 'playwright';
const browser = await chromium.launch();
const page = await (await browser.newContext({ ...devices['iPhone 13'] })).newPage();
await page.goto(URL);

// Sideways scroll and anything too small to read or tap.
const report = await page.evaluate(() => ({
  overflow: document.documentElement.scrollWidth - innerWidth,
  smallText: [...document.querySelectorAll('body *')]
    .filter((el) => el.childNodes.length && [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()))
    .filter((el) => el.getClientRects().length && parseFloat(getComputedStyle(el).fontSize) < 12)
    .map((el) => `${getComputedStyle(el).fontSize} ${el.className || el.tagName}`),
  smallTargets: [...document.querySelectorAll('button, a, [role=button]')]
    .map((el) => ({ el, r: el.getBoundingClientRect() }))
    .filter(({ r }) => r.width && (r.width < 44 || r.height < 44))
    .map(({ el, r }) => `${Math.round(r.width)}x${Math.round(r.height)} ${el.className || el.tagName}`),
  smallFields: [...document.querySelectorAll('input, select, textarea')]
    .filter((el) => parseFloat(getComputedStyle(el).fontSize) < 16).length,
}));

// Back: open something, press Back, assert it closed and the app is still there.
await page.getByRole('button', { name: 'Open' }).click();
await page.goBack();
```

Take a screenshot of each main screen before starting and after finishing,
and compare them. Any difference at rest is an aesthetic change and has to be
undone or reported.
