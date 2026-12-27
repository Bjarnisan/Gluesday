// Shows the program's own frame (menus, tools, panel) as it was at the last start, until the program itself is there: src/ui/startFrame.ts
// keeps it and says what it depends on. Runs before the program's big script, so it stays small and plain. If anything is not exactly as
// it was, or anything goes wrong, nothing is shown and the start is as it always was.
(function () {
  try {
    if (location.search || location.hash) return;
    var kept = JSON.parse(localStorage.getItem('gluesday.frame') || 'null');
    var main = document.querySelector('script[type="module"][src]');
    if (!kept || !main || kept.build !== main.getAttribute('src')) return;
    if (kept.w !== innerWidth || kept.h !== innerHeight || kept.dpr !== devicePixelRatio) return;
    // every remembered choice as it was (the same rule as in startFrame.ts: choices())
    var skip = /^gluesday\.(sessions$|log\.|frame$|aliveNext$|catLast$|backendCrashAck$)/;
    var now = Object.keys(localStorage).filter(function (k) { return !skip.test(k); }).sort().map(function (k) { return k + '=' + localStorage.getItem(k); }).join('\n');
    if (now !== kept.choices) return;
    var root = document.getElementById('root'), html = document.documentElement;
    if (!root || root.firstChild) return;
    // its own letters, from memory: they are there at once
    (kept.fonts || []).forEach(function (f) {
      var bin = atob(f.data), bytes = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      document.fonts.add(new FontFace(f.family, bytes.buffer, { weight: f.weight, style: f.style }));
    });
    root.innerHTML = kept.html;
    html.setAttribute('style', kept.style);
    html.setAttribute('data-theme', kept.theme);
    // it cannot be used yet, and says so: the pointer waits, nothing takes a press (React empties #root when the real one is ready)
    root.firstElementChild.inert = true;
    root.firstElementChild.setAttribute('data-shell', '');
  } catch (e) {
    /* no storage, or not ours: start without */
  }
})();
