/** EXPERIMENT (spill): on only with ?spill=1. */
export const SPILL_ON = typeof location !== 'undefined' && new URLSearchParams(location.search).get('spill') === '1';
