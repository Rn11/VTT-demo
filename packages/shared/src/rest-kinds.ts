import { z } from 'zod';

/** Wann Nutzungen zurückkommen; `shortOne` = kurze Rast bringt eine, lange alle. */
export const REFRESHES = ['long', 'short', 'shortOne'] as const;
export type Refresh = (typeof REFRESHES)[number];
export const refreshSchema = z.enum(REFRESHES);
