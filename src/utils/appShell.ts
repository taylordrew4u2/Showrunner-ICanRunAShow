/** On <html> while the app runs installed: from the home screen, or in the iOS shell. */
export const INSTALLED_CLASS = 'app-installed';

/** The viewport an installed app gets: the page's own, with zoom turned off. */
export function lockedViewport(content: string): string {
  const kept = content
    .split(',')
    .map((part) => part.trim())
    .filter((part) => part && !/^(maximum-scale|user-scalable)\s*=/.test(part));
  return [...kept, 'maximum-scale=1', 'user-scalable=no'].join(', ');
}

/**
 * Make the installed app hold still like one.
 *
 * Opened from the home screen there is no address bar and no tab: it is an
 * app, and an app's screen does not pinch out into a zoomed page that then
 * has to be scrolled sideways, or zoom on a double tap. In a browser tab the
 * page keeps its zoom. It is a web page there, and zoom is how some people
 * read one.
 *
 * Text size is not locked either way: the layout is in rem and follows the
 * system's text size.
 */
export function holdInstalledAppStill(installed: boolean, doc: Document = document): void {
  if (!installed) return;
  doc.documentElement.classList.add(INSTALLED_CLASS);
  const viewport = doc.querySelector('meta[name="viewport"]');
  if (viewport) viewport.setAttribute('content', lockedViewport(viewport.getAttribute('content') ?? ''));
  // iOS ignores user-scalable in places; its own pinch event is what it obeys.
  doc.addEventListener('gesturestart', (event) => event.preventDefault());
}
