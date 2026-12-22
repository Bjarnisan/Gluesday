/** The experiment's switch: `?advent=1` in the address, or localStorage 'gluesday.advent' = '1'. */
export function adventOn(): boolean {
  try {
    return new URLSearchParams(location.search).get('advent') === '1' || localStorage.getItem('gluesday.advent') === '1';
  } catch {
    return false;
  }
}
