/**
 * Takes the comments out of the drawing programs' texts (every template marked glsl) when the program is built: a sixth of a megabyte that every
 * start read and handed to the graphics card's compiler. The lines stay, so an error of the compiler and the source maps still say where. A comment that
 * begins with `@` is a mark that code looks for, and one with something put into it (`${...}`) is left as it is. Not in the dev server or the tests.
 */
import type { Plugin } from 'vite';

export function withoutComments(code: string): string {
  const mark = /\/\*\s*glsl\s*\*\/\s*`/g;
  let out = '', at = 0, m: RegExpExecArray | null;
  while ((m = mark.exec(code))) {
    let i = m.index + m[0].length;
    out += code.slice(at, i);
    // (the parts of the template between what is put into it)
    for (let from = i; ; i++) {
      const c = code[i];
      if (c === undefined) return out + code.slice(from); // (not a template after all)
      if (c === '\\') i++;
      else if (c === '`') {
        out += clean(code.slice(from, i), false);
        break;
      } else if (c === '$' && code[i + 1] === '{') {
        out += clean(code.slice(from, i), true);
        const end = closing(code, i + 1);
        out += code.slice(i, end + 1);
        // (the rest of a line that began as a comment before it is one too)
        i = end;
        from = end + 1;
        if (inComment(out)) {
          const eol = code.indexOf('\n', from), tick = code.indexOf('`', from), upTo = eol < 0 || (tick >= 0 && tick < eol) ? tick : eol, more = code.slice(from, upTo).indexOf('${');
          const stop = more < 0 ? upTo : from + more;
          out += code.slice(from, stop);
          from = stop;
          i = stop - 1;
        }
      }
    }
    at = i;
    mark.lastIndex = i + 1;
  }
  return out + code.slice(at);
}

/** Does the last line written so far hold the beginning of a comment? */
const inComment = (out: string): boolean => out.slice(out.lastIndexOf('\n') + 1).includes('//');

/** `open`: something is put in right behind this text, so a comment on its last line is kept. */
function clean(text: string, open: boolean): string {
  const last = open ? text.lastIndexOf('\n') + 1 : text.length, held = text.slice(last), kept = /\/\//.test(held);
  const body = kept ? text.slice(0, last) : text;
  return body.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, '') || ' ').replace(/[ \t]*\/\/(?! ?@)[^\n]*/g, '') + (kept ? held : '');
}

/** Where the bracket at `i` closes (strings and templates in between are stepped over). */
function closing(code: string, i: number): number {
  for (let deep = 0; i < code.length; i++) {
    const c = code[i];
    if (c === '{') deep++;
    else if (c === '}' && !--deep) return i;
    else if (c === '\'' || c === '"') while (code[++i] !== c && i < code.length) if (code[i] === '\\') i++;
    if (c === '`') while (code[++i] !== '`' && i < code.length) { if (code[i] === '\\') i++; else if (code[i] === '$' && code[i + 1] === '{') i = closing(code, i + 1); }
  }
  return i;
}

export function shaderTexts(): Plugin {
  return {
    name: 'gluesday-shader-texts',
    apply: 'build',
    enforce: 'pre',
    transform(code, id) {
      if (!/\/src\/.*\.ts$/.test(id.replace(/\\/g, '/')) || !code.includes('glsl */')) return null;
      return { code: withoutComments(code), map: null };
    },
  };
}
