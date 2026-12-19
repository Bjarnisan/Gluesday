// Module resolve hook: an extensionless relative import ('../model/skill') resolves to the .ts file next to it.
export async function resolve(specifier, context, nextResolve) {
  try {
    return await nextResolve(specifier, context);
  } catch (err) {
    if (err && err.code === 'ERR_MODULE_NOT_FOUND' && (specifier.startsWith('.') || specifier.startsWith('/'))) {
      for (const tail of ['.ts', '/index.ts']) {
        try {
          return await nextResolve(specifier + tail, context);
        } catch {
          /* try the next one */
        }
      }
    }
    throw err;
  }
}
