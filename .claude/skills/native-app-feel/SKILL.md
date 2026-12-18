---
name: native-app-feel
description: Make a website's phone view behave like a native iPhone app without changing how it looks. Use when asked to make a site or web app "feel like an app", "act like a mobile app", "work like a native app on phones", turn a desktop-first site into an app-like mobile experience, or fix mobile behaviour such as the back gesture leaving the site, pinch zoom, rubber-band scrolling, zoom on input focus, tap delay, or a missing home-screen install. Behaviour only: no colours, fonts, spacing or layout redesign.
---

# Native app feel

Take a site that was built for desktop and make its phone view behave the way
a person expects an iPhone app to behave. They should not have to learn
anything: the gestures, the Back, the tab bar and the keyboard all do what
their other apps do.

## The one rule: behaviour, not looks

Do not change anything aesthetic. Colours, typefaces, type sizes, spacing,
radii, shadows, icons, copy and the arrangement of a screen stay exactly as
they are. A before and after screenshot of any screen at rest should match.

What you change is what happens when someone touches the screen, navigates,
types, scrolls, leaves and comes back.

Some fixes cannot be made without a visible change (a tap target that is too
small, text under about 12px, a field under 16px that makes iOS zoom). Do not
apply those. List them at the end with the measurement, and let the person
decide. Where an invisible version exists, use it: grow a hit area with an
`::after` overlay instead of padding.

## How to work

1. **Look before touching.** Read the entry HTML, the global CSS and the
   navigation code. Run the app at a phone viewport (Playwright with an iPhone
   device is enough) and screenshot the main screens. Much of the list below
   may already be done; find out what is missing instead of reapplying it.
2. **Audit against the checklist** in the next section. Write down each gap
   with the file it lives in.
3. **Fix in order of how web-like the failure feels.** Back leaving the site
   is worst, then zoom and scroll glitches, then touch feedback, then install
   and launch.
4. **Verify in a real browser at phone size**, not by reading the code. Drive
   Back with `page.goBack()`, compare screenshots before and after to prove
   nothing visual moved, and run the project's own tests.
5. **Report** what changed, what was already fine, what you could not check
   without a real iPhone, and the visible fixes you left for the person.

Code for each item is in `references/recipes.md`. Read it when you reach the
item; adapt names and structure to the project instead of pasting.

## Checklist

### Navigation

- **System Back goes up one screen, never out of the app.** The edge swipe
  and the Android button should close the top dialog, then the sheet, then
  step up a screen, and only leave from the root. A site with real routes
  mostly has this. A single-page app that keeps screens in state has none of
  it and needs a back stack tied to `history`. This is the largest single
  difference between a site and an app. See the recipe, and its warning about
  history traversal cancelling a reload or redirect.
- **Tab roots have no back link.** If the phone view has a tab bar, the
  screens it leads to are roots. A "‹ Home" link above a tab's title reads as
  a web page. Hide it at phone width only; keep it for sub-pages.
- **Tapping the current tab scrolls to the top.**
- **Each screen opens at its top; going back restores where the list was.**
- **Tabs are not a trail.** Moving between tabs must not stack history; one
  Back from any tab goes to the home tab.

### Touch

- No 300ms tap delay and no double-tap zoom on controls:
  `touch-action: manipulation`.
- No grey tap flash: `-webkit-tap-highlight-color: transparent`, with a real
  pressed state under `@media (pointer: coarse)` if none exists. Reuse the
  project's own pressed or hover treatment; do not invent a new one.
- Hover styles do not stick after a tap: gate them with
  `@media (hover: hover)`.
- No text selection or long-press callout on chrome (buttons, nav, labels).
  Content, inputs and anything a person would copy stay selectable.
- Tap targets reach 44 by 44 points. Grow the hit area invisibly.

### Scrolling and viewport

- `viewport-fit=cover` plus `env(safe-area-inset-*)` on fixed bars, so
  nothing sits under the notch or the home indicator.
- Use `100dvh`, not `100vh`, for full-height layouts.
- No sideways scroll on any screen: check `scrollWidth` against
  `innerWidth`. Use `overflow-x: clip`, not `hidden`, which breaks `sticky`.
- No page-level rubber-band or pull-to-refresh:
  `overscroll-behavior-y: contain` on `body`. Scrollable sheets get
  `overscroll-behavior: contain` so the page behind does not move.
- The page behind an open dialog does not scroll.
- No pinch or double-tap zoom when installed. Leave zoom on in a browser
  tab, where it is an accessibility feature.

### Keyboard and forms

- Focusing a field does not zoom the page (iOS zooms under 16px). If fields
  are smaller, this is a visible fix: report it.
- Right keyboard for the field: `inputmode`, `type`, `autocomplete`,
  `autocapitalize`, `enterkeyhint`.
- The focused field is not hidden behind the keyboard or a fixed bar
  (`scroll-padding-bottom`).
- A dialog does not auto-focus a text field on open on touch devices, which
  throws the keyboard up over what was just opened.

### Launch and install

- Web app manifest with `display: standalone`, icons including a maskable
  one, `theme_color` and `background_color` taken from the existing palette.
- iOS tags: `apple-mobile-web-app-capable`, `apple-touch-icon`,
  `apple-mobile-web-app-title`.
- An instant boot splash in the HTML in the existing background colour, so a
  cold start is not a white flash.
- A service worker so the shell opens with no signal. Updates wait to be
  asked for; never reload a tab on your own.
- Nothing opens a new browser tab for an in-app destination.
  `window.open` and `<a download>` do nothing inside an iOS web view; give
  them a same-document fallback or the share sheet.

### Coming back

- Returning to the app after switching away shows the same screen, scroll
  position and unsaved input. No reload on resume.
- Data that may be stale refreshes quietly on `visibilitychange`.

## Things that go wrong

- **History traversal cancels navigation.** Calling `history.back()` or
  `history.go()` as a dialog closes will cancel a reload or redirect started
  by the same tap, and silently. Never traverse during page load. Delay
  clean-up traversals and skip them once `beforeunload` or `pagehide` fires.
- **`touch-action` or `overscroll-behavior` on `html`** breaks page scrolling
  in iOS standalone mode. Put them on `body` and on controls.
- **`user-scalable=no` is ignored by iOS Safari.** In an installed app, also
  cancel the `gesturestart` event.
- **Emulation is not Safari.** Chromium with an iPhone viewport checks
  layout, touch and history. It does not prove the status bar style,
  safe-area behaviour or standalone quirks. Say so in the report instead of
  claiming it.
- **A CSS rule later in the cascade may undo a mobile rule.** Check computed
  values in the browser, not the stylesheet you expect to win.

## Done means

- Back, from every screen and every open dialog, did the expected thing in a
  real browser run.
- Before and after screenshots of each main screen match.
- The project's tests pass, with a new test for Back.
- The report lists what could not be checked on a real device and every
  visible fix that was held back.
