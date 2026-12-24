import { z } from 'zod';
import { folderName } from './folders';

/**
 * Texte einlesen (#234): Der Client liest Markdown-Dateien und ZIPs, wandelt sie um und schickt nur
 * fertige Einträge. Der Server entpackt nichts und legt alles verdeckt an.
 */
export const TEXT_TARGETS = ['note', 'handout', 'person', 'place'] as const;
export type TextTarget = (typeof TEXT_TARGETS)[number];

/** Einträge je Vorgang. */
export const TEXT_IMPORT_MAX = 500;
/** Größe der Anfrage in Byte. */
export const TEXT_IMPORT_BYTES = 4 * 1024 * 1024;
/** Notizen bzw. Handouts, die ein Abenteuer nach dem Einlesen höchstens hat. */
export const TEXTS_PER_ADVENTURE = 2000;
export const TEXT_TITLE_MAX = 120;
/** Wie Notiz, Handout und SL-Teil von Personen und Orten. */
export const TEXT_BODY_MAX = 20_000;

export const textImportSchema = z.object({
  entries: z
    .array(
      z.object({
        target: z.enum(TEXT_TARGETS),
        title: z.string().trim().min(1).max(TEXT_TITLE_MAX),
        /** Nur Notizen und Handouts; Personen und Orte haben keine Ordner. */
        folder: folderName,
        body: z.string().max(TEXT_BODY_MAX),
      }),
    )
    .min(1)
    .max(TEXT_IMPORT_MAX),
});

export type TextImport = z.infer<typeof textImportSchema>;
export type TextEntry = TextImport['entries'][number];
