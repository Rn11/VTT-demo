/** Neue ID; `crypto.randomUUID` fehlt ohne HTTPS (Spieltisch im Heimnetz). */
export const newLocalId = (): string =>
  `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
