/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** PostHog project API key (public, phc_…). Without it no product events are sent. */
  readonly VITE_POSTHOG_KEY?: string;
  /** PostHog ingestion host, e.g. https://eu.i.posthog.com (default: US cloud). */
  readonly VITE_POSTHOG_HOST?: string;
}

/** Content hash of public/data at build time (vite.config.ts define). */
declare const __DATA_V__: string;
/** Content hash of public/builds at build time. */
declare const __BUILDS_V__: string;
