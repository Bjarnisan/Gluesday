/** Does this computer say that it has little memory, 4 GB or less? (Only some browsers tell; the others count as having enough.) Then work beside the page gets one worker: each has a memory of its own, some 120 MB. */
export const littleMemory = (gb = (globalThis as { navigator?: { deviceMemory?: number } }).navigator?.deviceMemory): boolean => gb !== undefined && gb <= 4;
