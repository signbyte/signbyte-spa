// Whether this is a phone or a tablet. The Web eID extension does not run on
// either, so a screen does not ask about it there. An iPad asking for the desktop
// site calls itself a Mac; its touch points give it away.
export function isPhone(nav: Navigator = navigator): boolean {
  return (
    /Android|iPhone|iPad|iPod|Mobile/i.test(nav.userAgent) ||
    (nav.userAgent.includes('Macintosh') && nav.maxTouchPoints > 1)
  )
}
