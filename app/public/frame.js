// Shows the program's own frame (menus, tools, panel) as it was at the last start, until the program itself is there: src/ui/startFrame.ts
// keeps it and says what it depends on. Runs before the program's big script, so it stays small and plain. If anything is not exactly as
// it was, or anything goes wrong, nothing is shown and the start is as it always was.
(function () {
  /** An address of another server, or one that would run something. */
  function away(a) {
    a = a.trim();
    if (!a || a[0] === '#' || /^data:image\//i.test(a)) return false;
    try { return new URL(a, location.href).origin !== location.origin; } catch (e) { return true; }
  }
  /** A style that loads from elsewhere. (Pictures written into it are taken out first: what is left has no reason for an address.) */
  function loads(css) {
    var rest = css.replace(/url\(\s*(?:"data:image\/[^"]*"|'data:image\/[^']*'|data:image\/[^)\s"']*)\s*\)/gi, '');
    return /\/\/|\\|@|image-set|expression/i.test(rest) || (rest.match(/url\([^)]*\)/gi) || []).some(function (u) { return away(u.slice(4, -1).replace(/["']/g, '')); });
  }
  /** The second lock (the content policy is the first): nothing in the frame may run, load from elsewhere or send. */
  function odd(app) {
    return [app].concat(Array.from(app.querySelectorAll('*'))).some(function (el) {
      if (/^(script|iframe|frame|object|embed|link|meta|base|style|template|portal|foreignobject|animate|set)$/i.test(el.localName)) return true;
      return Array.from(el.attributes).some(function (a) {
        var n = a.name.toLowerCase();
        if (/^on|^(srcset|srcdoc|imagesrcset|ping|action|formaction|background)$/.test(n)) return true;
        if (/^(src|href|xlink:href|poster|data)$/.test(n)) return away(a.value);
        return (n === 'style' || /url\(/i.test(a.value)) && loads(a.value);
      });
    });
  }
  var shown = false;
  function show() {
    if (location.search || location.hash) return;
    var kept = JSON.parse(localStorage.getItem('gluesday.frame') || 'null');
    var main = document.querySelector('script[type="module"][src]');
    if (!kept || !main || kept.build !== main.getAttribute('src')) return;
    if (kept.w !== innerWidth || kept.h !== innerHeight || kept.dpr !== devicePixelRatio) return;
    // every remembered choice as it was (the same rule and the same sum as in startFrame.ts: choices())
    var skip = /^gluesday\.(sessions(\.|$)|log\.|frame$|aliveNext$|catLast$|lastCard$|backendCrashAck$|screenShownBefore$)/;
    var now = Object.keys(localStorage).filter(function (k) { return !skip.test(k); }).sort().map(function (k) { return k + '=' + localStorage.getItem(k); }).join('\n');
    for (var a = 0x811c9dc5, b = 0x9e3779b9, i = 0; i < now.length; i++) { a = Math.imul(a ^ now.charCodeAt(i), 0x01000193); b = Math.imul(b ^ now.charCodeAt(i), 0x5bd1e995) + (b >>> 13) | 0; }
    if (kept.choices !== now.length + '.' + (a >>> 0) + '.' + (b >>> 0)) return;
    var root = document.getElementById('root'), html = document.documentElement;
    if (!root || root.firstChild) return;
    // read into a page of its own first: nothing in there runs or loads
    var body = new DOMParser().parseFromString(kept.html, 'text/html').body, app = body.firstElementChild;
    if (!app || body.childNodes.length !== 1 || odd(app) || loads(kept.style)) {
      localStorage.removeItem('gluesday.frame');
      return;
    }
    // its own letters, from memory: they are there at once
    (kept.fonts || []).forEach(function (f) {
      var bin = atob(f.data), bytes = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      document.fonts.add(new FontFace(f.family, bytes.buffer, { weight: f.weight, style: f.style }));
    });
    // it cannot be used yet, and says so: the pointer waits, nothing takes a press (React empties #root when the real one is ready)
    app.inert = true;
    app.setAttribute('inert', '');
    app.setAttribute('data-shell', '');
    root.appendChild(document.importNode(app, true));
    html.setAttribute('style', kept.style);
    html.setAttribute('data-theme', kept.theme);
    shown = true;
  }
  try {
    show();
  } catch (e) {
    /* no storage, or not ours: start without */
  }
  // now the files of the program may come (app/firstPlugin.ts put their names here): large ones read at once took the processors from all this.
  // With a frame on the page they come when that has been painted: else it was painted only together with the real one, 0.3 s later.
  function come() {
    var names = document.getElementById('program');
    if (names && names.content) document.head.appendChild(names.content);
  }
  if (shown) requestAnimationFrame(function () { setTimeout(come, 0); });
  else come();
})();
