/**
 * Two qualities of the ray tracer. `live` is what you see while you work and must stay fast. `photo` is the final picture,
 * which may take ten minutes or more: everything expensive hangs on it (docs/REQUIREMENTS.md RND-178).
 */
export type Quality = 'live' | 'photo';
