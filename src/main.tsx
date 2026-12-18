// First, ahead of every module that calls a built-in iOS 15.0 to 15.3 lack.
import './polyfills'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './fonts.css'
import './index.css'
import App from './App.tsx'
import './design.css'
import './utility.css'
import './polish.css'
import './luxe.css'
import { ErrorBoundary } from './components/ErrorBoundary.tsx'
import { applyColorScheme, loadColorScheme } from './utils/theme'
import { registerAppUpdates } from './utils/appUpdate'
import { sharedLinkRoute } from './utils/sharedLink'
import { holdInstallPrompt, isStandalone } from './utils/installPrompt'
import { holdInstalledAppStill } from './utils/appShell'
import { startSystemBack } from './utils/backStack'
import { markOpenDialogs } from './utils/modalOpen'
import { isCoproducePath, movingToReviewOrigin } from './coproducer/boot'

// Apply the saved color scheme before the first paint to avoid a flash.
applyColorScheme(loadColorScheme())

// Opened from the home screen or in the iOS shell: no pinch or double-tap
// zoom. A browser tab keeps both.
holdInstalledAppStill(isStandalone())

// The phone's Back goes up a screen instead of out of the app.
startSystemBack()

// Chrome offers the install once per page load, usually before sign-in is
// done and the banner that offers it exists. Held from here until then.
holdInstallPrompt()

// The status rail hides under a dialog by asking CSS with :has(). Where
// :has() doesn't work, this tells it with a class instead.
markOpenDialogs()

// A co-producer link opened on the main origin: the link page's own script
// is already moving it to the review origin, fragment and all. Nothing is
// drawn, and no service worker is registered, on the page it is leaving.
const leaving = movingToReviewOrigin(window.location)

// A new version waits until asked for (see utils/appUpdate): taking over on
// its own reloaded the page whenever the download happened to finish, and on
// venue wifi that was mid-show. Asking for it reloads the tab that asked and
// no other. A sent link, which has nowhere to ask, takes it as it opens; so
// does a co-producer link, before anything is typed into it.
if (!leaving) {
  registerAppUpdates({
    linkPage: sharedLinkRoute(window.location.search, window.location.pathname) !== null
      || isCoproducePath(window.location.pathname),
  })

  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
    </StrictMode>,
  )
}

// Fade out the static boot splash now that React has painted, so a cold
// launch from the home-screen icon reads as an app opening rather than a
// page loading in.
requestAnimationFrame(() => {
  const splash = document.getElementById('boot-splash')
  if (!splash) return
  splash.classList.add('boot-splash--hidden')
  setTimeout(() => splash.remove(), 250)
})
