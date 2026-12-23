/**
 * The "source" link under a picture. The address may come out of a card file somebody else made, so only a plain web
 * address is ever made into a link, and the reader sees where it leads before clicking.
 */
export interface WebLink {
  /** The address as the browser will open it. */
  href: string;
  /** The same, short enough for a caption: the site's name in full, the rest cut. */
  shown: string;
}

const MAX_SHOWN = 48;

/** A link for `address`, or null when it is not an http(s) address (then nothing is shown as a link at all). */
export function webLink(address: string | null | undefined): WebLink | null {
  if (typeof address !== 'string') return null;
  const text = address.trim();
  if (!/^https?:\/\//i.test(text) || text.length > 2000) return null;
  let u: URL;
  try {
    u = new URL(text);
  } catch {
    return null;
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
  // (a name and password in front of the site's name are a way to make an address look like another one)
  if (u.username || u.password || !u.hostname) return null;
  const rest = u.pathname === '/' && !u.search ? '' : u.pathname + u.search;
  const whole = u.host + rest;
  const shown = whole.length <= MAX_SHOWN ? whole : u.host.length >= MAX_SHOWN - 2 ? u.host + '/…' : whole.slice(0, MAX_SHOWN - 1) + '…';
  return { href: u.href, shown };
}
