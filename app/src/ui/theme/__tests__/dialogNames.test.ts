import { describe, expect, it } from 'vitest';
import { isDialogName } from '../dialogNames';

describe('a dialog named in the address', () => {
  it('is opened when there is one of that name', () => {
    for (const name of ['export', 'new-project', 'about', 'take-photo']) expect(isDialogName(name), name).toBe(true);
  });
  it('is not when there is none, whatever the name', () => {
    for (const name of ['xyz', '', 'Export', 'export ', '__proto__', 'constructor', 'toString', 'hasOwnProperty', 'ai-status']) expect(isDialogName(name), name).toBe(false);
  });
});
