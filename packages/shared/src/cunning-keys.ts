/** Wirkungen des Raffinierten Schlags; eigene Datei ohne Importe, sonst Importkreis mit class-features.ts. */
export const CUNNING_STRIKES = ['poison', 'trip', 'withdraw', 'knockOut', 'obscure'] as const;
export type CunningStrike = (typeof CUNNING_STRIKES)[number];
