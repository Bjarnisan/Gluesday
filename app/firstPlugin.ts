import type { Plugin } from 'vite';

/**
 * The start in two files: what a new browser shows first (src/main.tsx) and the program (src/program.tsx), each with all it needs. One file each, and
 * not one for every part that is shared with something that comes later, as the bundler would have it (eighteen): a browser reads a file on one
 * thread, so the others stay free to paint what is on the page already, and the page has two answers to deal with and not eighteen.
 */
export const START_FILES = {
  groups: [
    // (what every import() goes through, the bundler's own few lines, and what start.ts asks. In the first part, src/start.ts would bring that whole part in with it)
    { name: 'ask', test: /vite[\\/]preload-helper|rolldown[\\/]runtime|[\\/]quick[\\/]firstView\.ts$/, priority: 3 },
    { name: 'first', test: /\/src\/main\.tsx$/, priority: 2 },
    { name: 'program', test: /\/src\/program\.tsx$/, priority: 1 },
  ],
};

/**
 * Both are asked for with import() (src/start.ts, src/main.tsx), so the browser would hear of them only when those run. Here the page names them from
 * the beginning: they are read at once, beside each other, and run when they are asked for. Their styles are on the page from the beginning too: the
 * frame kept from the last start (public/frame.js) is shown in them before any of it runs.
 */
export function startAhead(parts: readonly RegExp[] = [/\/src\/main\.tsx$/, /\/src\/program\.tsx$/]): Plugin {
  return {
    name: 'gluesday-start-ahead',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(html, { bundle, filename }) {
        if (!bundle || !/[\\/]index\.html$/.test(filename)) return html;
        const chunks = Object.values(bundle).filter((c) => c.type === 'chunk'), by = new Map(chunks.map((c) => [c.fileName, c]));
        const js = new Set<string>(), css = new Set<string>();
        /** (the styles of what a file imports come before its own, as they would without this) */
        const walk = (f: string): void => {
          const c = by.get(f);
          if (!c || js.has(f)) return;
          js.add(f);
          c.imports.forEach(walk);
          for (const s of c.viteMetadata?.importedCss ?? []) css.add(s);
        };
        for (const part of parts) {
          const c = chunks.find((x) => Object.keys(x.modules).some((m) => part.test(m.replaceAll('\\', '/'))));
          if (!c || js.has(c.fileName)) throw new Error(`${part.source} is not in a file of its own: the first page would wait for the whole program`);
          walk(c.fileName);
        }
        const fresh = (f: string): boolean => !html.includes(`/${f}"`);
        return [
          ...[...css].filter(fresh).map((f) => ({ tag: 'link', attrs: { rel: 'stylesheet', crossorigin: true, href: `/${f}` }, injectTo: 'head' as const })),
          ...[...js].filter(fresh).map((f) => ({ tag: 'link', attrs: { rel: 'modulepreload', crossorigin: true, href: `/${f}` }, injectTo: 'head' as const })),
        ];
      },
    },
  };
}
