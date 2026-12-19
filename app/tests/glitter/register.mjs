// Registers the TypeScript resolve hook, so a Node script can import app/src/glitter/** directly:
//   node --import ./tests/glitter/register.mjs tests/glitter/gates.mjs
import { register } from 'node:module';
register('./hooks.mjs', import.meta.url);
