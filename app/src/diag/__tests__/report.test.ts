import { describe, expect, it } from 'vitest';
import type { LogRecord } from '../logSource';
import { ISSUES_URL, MAX_URL, reportDetails, reportTitle, reportUrl, scrub } from '../report';

const rec = (level: LogRecord['level'], msg: string, rest: string[] = []): LogRecord => ({ key: msg, ts: '', level, session: 's', source: 'app', head: `10:00 ${level} app ${msg}`, rest, origin: 'both' }) as LogRecord;
const parts = (url: string) => new URL(url).searchParams;

describe('what a report never says', () => {
  it.each([
    ['opened “To Grandma” (3 pieces)', 'Grandma'],
    ['cannot read C:\\Users\\Kari Nordmann\\Cards\\project.py', 'Kari'],
    ['{"path":"C:\\\\Users\\\\Kari Nordmann\\\\x.json"}', 'Kari'],
    ['at D:/People/Kari/app/main.js:3:4', 'Kari'],
    ['on \\\\kari-pc\\share\\cards\\a.png', 'kari'],
    ['file:///C:/Users/Kari/a.js', 'Kari'],
    ['mail kari.nordmann@example.com now', 'kari'],
    ['could not write Kari-40.gluesday', 'Kari'],
    ['PUT /api/projects failed for Kari 40 years: 500', 'Kari'],
  ])('%s', (line, secret) => {
    expect(scrub(line, ['Kari 40 years', 'No'])).not.toContain(secret);
  });
  it('keeps what helps: the message, the file, the line, our own addresses', () => {
    expect(scrub('TypeError: x is not a function at http://127.0.0.1:8765/assets/main-1.js:3:14')).toBe('TypeError: x is not a function at http://127.0.0.1:8765/assets/main-1.js:3:14');
    expect(scrub('at C:\\Gluesday\\backend\\server.py line 12')).toBe('at …\\server.py line 12');
    expect(scrub('Nothing north of No', ['No', 'or'])).toBe('Nothing north of No');
    expect(scrub('Cardinal error', ['Card'])).toBe('Cardinal error');
  });
});

describe('the report', () => {
  const records = [rec('HEADER', 'header'), rec('INFO', 'started'), rec('DEBUG', 'noise'), rec('ERROR', 'it broke', ['  at glue.ts:3']), rec('INFO', 'opened “Secret”')];
  const details = reportDetails({ build: '1.0.0+abc', browser: 'Edge 143', records });
  it('has the version, the errors with their stack and the last lines', () => {
    for (const s of ['Gluesday 1.0.0+abc', 'Edge 143', 'it broke', 'at glue.ts:3', 'started']) expect(details).toContain(s);
    for (const s of ['noise', 'Secret']) expect(details).not.toContain(s);
  });
  it('says when the browser rounds otherwise, and nothing when it does not', () => {
    const with_ = (rounding: string | null) => reportDetails({ build: '1', browser: 'Edge 170', rounding, records });
    expect(with_('Rounds otherwise: exp')).toContain('Browser: Edge 170\nRounds otherwise: exp');
    expect(with_(null)).toBe(reportDetails({ build: '1', browser: 'Edge 170', records }));
  });
  it('opens filled in on the project page, with the user’s words first', () => {
    const url = reportUrl('The glue & tape vanished\nafter undo', details);
    expect(url.startsWith(`${ISSUES_URL}?`)).toBe(true);
    expect(parts(url).get('title')).toBe('The glue & tape vanished');
    expect(parts(url).get('body')).toMatch(/^The glue & tape vanished\nafter undo\n\n```\nGluesday 1\.0\.0/);
  });
  it('has a title without words too', () => {
    expect(reportTitle('', 'x\nError: it broke\ny')).toBe('it broke');
    expect(reportTitle(' ', '')).toBe('Error report');
  });
  it('always fits an address, and drops log lines before the user’s words', () => {
    const many = reportDetails({ build: '1', browser: 'Edge', records: Array.from({ length: 200 }, (_, i) => rec(i % 3 ? 'INFO' : 'ERROR', `${i} ${'å“ '.repeat(150)}`, Array(20).fill('at '.repeat(100)))) });
    const url = reportUrl('Short words', many);
    expect(url.length).toBeLessThanOrEqual(MAX_URL);
    expect(parts(url).get('body')).toContain('Short words');
    expect(parts(url).get('body')).toContain('(shortened)');
    const long = reportUrl('🎄å'.repeat(3000), many);
    expect(long.length).toBeLessThanOrEqual(MAX_URL);
    expect(parts(long).get('body')).not.toContain('\ufffd');
  });
});
