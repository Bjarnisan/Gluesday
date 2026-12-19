#!/usr/bin/env node
/**
 * The zoom identity check (tests/zoom/identity.mjs --check, 175 hashes against the recorded baseline) with the TAPE edge shadow
 * switched off (globalThis.__glueTapeRing = 0, read by glue/gluePass.ts tapeRing()). The baseline was recorded WITH the piece
 * ring, so "off" means the tape ring only. With it off every hash must equal the baseline: proof the tape ring is the only change.
 * The baseline is never re-recorded by this lane. SUPERSEDED on 19 Dec: the joint calibration lane re-recorded the baseline WITH the tape ring and the hairs on, so this check now differs by design (19 of 35 tape entries); the proof that the old look is intact is tests/fibres/identity-off.mjs (against identity-baseline.pre-fibres.json). Extra arguments go to identity.mjs.
 *   node tests/edgeao/identity-tape-off.mjs [--only tape]
 */
import { chromium } from 'playwright-core';

const launch = chromium.launch.bind(chromium);
chromium.launch = async (...a) => {
  const browser = await launch(...a);
  const nc = browser.newContext.bind(browser);
  browser.newContext = async (...b) => {
    const ctx = await nc(...b);
    await ctx.addInitScript(() => { globalThis.__glueTapeRing = 0; });
    return ctx;
  };
  return browser;
};
if (!process.argv.some((a) => a === '--capture')) process.argv.splice(2, 0, '--check');
await import('../zoom/identity.mjs');