/**
 * Whether other apps can share files and links to this one once it's installed. iOS and iPadOS don't offer web apps
 * in the share sheet, and nothing in the page says so; every browser there has the same limit. An iPad calls itself
 * a Mac, but no Mac has a touch screen.
 */
export function canReceiveShares({ userAgent, maxTouchPoints }: Navigator): boolean {
  return !/iPhone|iPad|iPod/.test(userAgent) && !(/Macintosh/.test(userAgent) && maxTouchPoints > 1);
}
