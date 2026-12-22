/**
 * The switches our own tests and screenshots use (a demo card from the address, picture fixtures, handles on `window`):
 * on with the development server and in a test build (`npm run build:test`), never in the program people get.
 * Both sides are fixed when the program is built, so the code behind a switch is left out of the normal build.
 */
export const TEST_SWITCHES: boolean = import.meta.env.DEV || import.meta.env.MODE === 'testbuild';
