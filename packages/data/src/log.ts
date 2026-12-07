/**
 * Each app's own `logEvent` (an event name and an error category, never personal data). The data
 * layer reports through it, so its logs keep the app's prefix and categories.
 */
export type DataLog = (event: string, error?: unknown) => void;
