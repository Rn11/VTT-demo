import { z } from 'zod';
import {
  AREAS_MAX,
  CONDITIONS,
  MACRO_SLOTS,
  macroSchema,
  parseDice,
  spellAreaSchema,
  WHISPER_GM,
  type Concentration,
  type Macro,
  type MacroBar,
  type SpellArea,
} from '@vtt/shared';
import { newId, type Db } from './db';
import { barFor } from './macros';
import { parseJson } from './repo';

/*
 * Laufendes im Export (exporter.ts): Makroleiste der SL, Zauberflächen und Auren samt der
 * Konzentration, an der sie hängen. Alle Verweise bekommen beim Import neue IDs. Spieler sind
 * nicht Teil der ZIP: Ihre Leisten bleiben weg, ihre Flächen gehören danach der SL.
 */

const id = z.string().min(1).max(64);

function validEffect(a: SpellArea): boolean {
  if (!a.effect?.damage) return true;
  try {
    parseDice(a.effect.damage);
    return true;
  } catch {
    return false;
  }
}

/** Unlesbares fällt weg, statt den ganzen Import zu kippen. */
export const areasExport = z
  .array(z.unknown())
  .transform((list): SpellArea[] =>
    list
      .flatMap((raw) => spellAreaSchema.safeParse(raw).data ?? [])
      .filter(validEffect)
      .slice(0, AREAS_MAX),
  )
  .optional();

/** Leiste der SL; Makros einer neueren Fassung werden zu leeren Plätzen. */
export const macrosExport = z
  .array(macroSchema.nullable().catch(null))
  .max(MACRO_SLOTS)
  .default([]);

const concentrationSchema = z.object({
  /** Bogen- bzw. Figuren-ID des Wirkers. */
  caster: id,
  spell: z.string().max(120),
  /** Wie `castId` der Flächen. */
  messageId: id,
  hidden: z.boolean(),
  effectName: z.string().max(60),
  effects: z.array(z.object({ tokenId: id, condition: z.enum(CONDITIONS) })).max(1000),
});
type ExportedConcentration = z.infer<typeof concentrationSchema>;
/** Fehlt in älteren Exporten; dann bleiben auch die Flächen weg (siehe `importLive`). */
export const concentrationExport = z.array(concentrationSchema).max(5000).optional();

interface Holder {
  id: string;
  areas?: SpellArea[];
}
interface Placed {
  scenes: readonly Holder[];
  tokens: readonly Holder[];
}

const castIdsOf = ({ scenes, tokens }: Placed): Set<string> =>
  new Set([...scenes, ...tokens].flatMap((h) => (h.areas ?? []).map((a) => a.castId)));

/** Schlüssel der SL-Leiste in `macro_bars` (rooms.ts, `viewerKey`). */
const GM_BAR = 'gm';

export const exportMacros = (db: Db, advId: string): MacroBar => barFor(db, advId, GM_BAR);

/** Nur Konzentration, die eine Fläche hält; alles andere hängt am Protokoll und bleibt zurück. */
export function exportConcentration(
  db: Db,
  advId: string,
  placed: Placed,
): ExportedConcentration[] {
  const row = db.prepare('SELECT concentration FROM adventures WHERE id = ?').get(advId) as
    { concentration: string } | undefined;
  const all = parseJson<Record<string, Concentration>>(row?.concentration, {});
  const casts = castIdsOf(placed);
  return Object.entries(all).flatMap(
    ([caster, { spell, messageId, hidden, effectName, effects }]) =>
      messageId && casts.has(messageId)
        ? [{ caster, spell, messageId, hidden, effectName, effects }]
        : [],
  );
}

type Remap = (old: string | null) => string | null;

/** Makro mit neuen IDs; null, wenn seine Quelle nicht mitkam (z. B. Flüstern an einen Spieler). */
function importMacro(m: Macro, remap: Remap, templateOf: (old: string) => string): Macro | null {
  switch (m.kind) {
    case 'quick':
    case 'check': {
      const characterId = remap(m.characterId);
      return characterId ? { ...m, characterId } : null;
    }
    case 'table': {
      const tableId = remap(m.tableId);
      return tableId ? { ...m, tableId } : null;
    }
    case 'command':
      return !m.to || m.to === WHISPER_GM ? m : null;
    case 'request': {
      const templateId = templateOf(m.templateId);
      if (!m.characterIds) return { ...m, templateId };
      const characterIds = m.characterIds.flatMap((c) => remap(c) ?? []);
      return characterIds.length ? { ...m, templateId, characterIds } : null;
    }
  }
}

interface LiveData extends Placed {
  macros: readonly (Macro | null)[];
  concentration?: readonly ExportedConcentration[];
}

/** Trägt alles Laufende ein; Szenen, Figuren, Charaktere und Tabellen liegen schon in der DB. */
export function importLive(
  db: Db,
  advId: string,
  data: LiveData,
  remap: Remap,
  templateOf: (old: string) => string,
): void {
  const bar = data.macros.map((m) => m && importMacro(m, remap, templateOf));
  if (bar.some(Boolean))
    db.prepare('INSERT INTO macro_bars (adventure_id, viewer, slots) VALUES (?, ?, ?)').run(
      advId,
      GM_BAR,
      JSON.stringify(bar),
    );

  // Ältere Exporte kennen die Konzentration nicht: Ihre Flächen könnten nie mit ihr enden.
  if (!data.concentration) return;

  // Das Protokoll kommt nicht mit: neue Schlüssel, die Flächen und Konzentration weiter verbinden.
  const casts = new Map([...castIdsOf(data)].map((old) => [old, newId()]));
  const renew = (areas: readonly SpellArea[]): SpellArea[] =>
    areas.map((a) => ({
      ...a,
      id: newId(),
      authorId: 'gm',
      caster: remap(a.caster),
      castId: casts.get(a.castId)!,
    }));
  const write = (table: 'scenes' | 'tokens', holders: readonly Holder[]) => {
    for (const h of holders) {
      const holder = remap(h.id);
      if (holder && h.areas?.length)
        db.prepare(`UPDATE ${table} SET areas = ? WHERE id = ?`).run(
          JSON.stringify(renew(h.areas)),
          holder,
        );
    }
  };
  write('scenes', data.scenes);
  write('tokens', data.tokens);

  const concentration = Object.fromEntries(
    data.concentration.flatMap((c): [string, Concentration][] => {
      const caster = remap(c.caster);
      const messageId = casts.get(c.messageId);
      if (!caster || !messageId) return [];
      const effects = c.effects.flatMap((e) => {
        const tokenId = remap(e.tokenId);
        return tokenId ? [{ ...e, tokenId }] : [];
      });
      const { spell, hidden, effectName } = c;
      return [[caster, { spell, messageId, hidden, effectName, effects }]];
    }),
  );
  db.prepare('UPDATE adventures SET concentration = ? WHERE id = ?').run(
    JSON.stringify(concentration),
    advId,
  );
}
