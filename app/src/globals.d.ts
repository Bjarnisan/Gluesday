/** Build id injected by vite.config.ts (`define`): see diag/buildInfo.ts. */
declare const __GLUESDAY_BUILD__: { version: string; time: string; git: string } | undefined;

/** The page a receiver of an envelope opens, as text (envelopePlugin.ts). */
declare module 'virtual:envelope-player' {
  export const script: string;
  export const style: string;
  export const scriptHash: string;
  export const styleHash: string;
}

/** The page a receiver of a moving card opens, as text (mechPlugin.ts). */
declare module 'virtual:mech-page' {
  export const script: string;
  export const style: string;
  export const scriptHash: string;
  export const styleHash: string;
}

/** The page a receiver of an advent calendar opens, as text (adventPlugin.ts). */
declare module 'virtual:advent-page' {
  export const script: string;
  export const style: string;
  export const scriptHash: string;
  export const styleHash: string;
}
