/** What went wrong, as a sentence to show: an error's own message, or whatever else was thrown. */
export const errorMessage = (err: unknown): string => (err instanceof Error ? err.message : String(err));
