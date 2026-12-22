/**
 * Widths of the solid raised letters (puffy-layered, Luckiest Guy) in shares of the capital height. The font file is loaded
 * over the network, and the quick card is made by a pure function that cannot wait for it: hence a table. A test compares
 * it with the font itself.
 */
const TABLE = 'A90B85C74D84E69F70G90H90I43J73K88L65M114N101O92P86Q99R87S76T78U90V88W131X85Y87Z70Æ121Ø92Å89Ä90Ö92Ü90É69È69Ê69Ó92Ò92Ô92.32,32!40?80\'33’31"69&91-55–67:36;36(56)55+66/73♥104';
const DIGITS = [91, 56, 73, 76, 78, 76, 82, 73, 82, 80];
const WIDTH = new Map<string, number>([...TABLE.matchAll(/(\D)(\d+)/gu)].map((m) => [m[1], Number(m[2]) / 100]));
DIGITS.forEach((v, i) => WIDTH.set(String(i), v / 100));

/** Pair distance the font adds, the outline round the letters and the width of a space (fonts/printFonts.ts). */
const KERN = 0.06, RIM = 0.17, SPACE = 0.34, EM = 1.4;

export const puffyWidth = (ch: string): number => WIDTH.get(ch.toLocaleUpperCase()) ?? 0.95;

/** Size of a block of raised letters, in capital heights. */
export function measurePuffy(text: string, letterSpacing: number, lineSpacing: number): { w: number; h: number } {
  const lines = text.split('\n');
  const w = Math.max(...lines.map((line) => [...line].reduce((x, ch) => x + (ch === ' ' ? SPACE : puffyWidth(ch) + KERN) + letterSpacing * EM, 0)));
  const high = /[ÅÄÖÜÉÈÊÓÒÔ]/i.test(lines[0]) ? 0.38 : 0;
  return text.trim() ? { w: w + 2 * RIM, h: 1 + high + (lines.length - 1) * lineSpacing + 2 * RIM } : { w: 0, h: 0 };
}