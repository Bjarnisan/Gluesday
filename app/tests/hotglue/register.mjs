// Lets a Node script import app/src/** directly, also code Node cannot strip alone (parameter properties): extensionless
// imports find the .ts file (../glitter/hooks.mjs), and .ts files are turned into JavaScript with the bundler's transform (rolldown).
//   node --import ./tests/hotglue/register.mjs tests/hotglue/match.mjs ...
import { register } from 'node:module';
register('../glitter/hooks.mjs', import.meta.url);
register('./ts.mjs', import.meta.url);
