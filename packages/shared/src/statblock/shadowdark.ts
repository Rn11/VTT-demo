import type { CompendiumData, CreatureAttack } from '../compendium';
import { blankCreature } from '../creature-edit';
import type { StatblockResult } from './dnd';
import type { StatblockGap } from './header';
import { readBody } from './body';
import { joinWrapped, titleCase, toDice, type StatblockLang, type TextLine } from './text';

/** Kurzform von Shadowdark: „AC 13, HP 9, ATK 2 claw +3 (1d6), MV near, S +2, …, AL C, LV 2“. */

/** Kürzel englisch und deutsch, in der Reihenfolge der Zeile. */
const LABELS = {
  ac: 'AC|RK',
  hp: 'HP|TP',
  atk: 'ATK|ANG|AGF',
  mv: 'MV|BEW|BW',
  str: 'S',
  dex: 'D|G',
  con: 'C|K',
  int: 'I',
  wis: 'W',
  cha: 'Ch',
  al: 'AL|GES',
  lv: 'LV|ST',
} as const;
type Label = keyof typeof LABELS;
const ABILITIES = ['str', 'dex', 'con', 'int', 'wis', 'cha'] as const;

/** Erste Zeile der Kurzform: RK und TP in einer Zeile, danach Angriffe. */
const START = /^(?:AC|RK)\s*\d+[^,]*,\s*(?:HP|TP)\s*\d+/;
const END = /(?:LV|ST)\s*(?:\d+|\*)/;

export const isShadowdark = (lines: readonly TextLine[]): boolean =>
  lines.some((l, i) => {
    if (!START.test(l.text)) return false;
    const near = lines
      .slice(i, i + 6)
      .map((x) => x.text)
      .join(' ');
    return /(?<!\p{L})(?:ATK|ANG|AGF|MV|LV)(?!\p{L})/u.test(near);
  });

function readFields(line: string): Partial<Record<Label, string>> {
  const all = (Object.entries(LABELS) as [Label, string][]).map(([key, names]) => {
    // Attribute nur mit Zahl dahinter („C +1“), damit Gesinnung „C“ nicht zählt.
    const number = (ABILITIES as readonly string[]).includes(key) ? '(?=[+-]?\\d)' : '';
    const m = new RegExp(`(?:^|,)\\s*(?:${names})\\s+${number}`, 'u').exec(line);
    return { key, from: m?.index ?? -1, value: m ? m.index + m[0].length : -1 };
  });
  const found = all.filter((x) => x.from >= 0).sort((a, b) => a.from - b.from);
  return Object.fromEntries(
    found.map((x, i) => [x.key, line.slice(x.value, found[i + 1]?.from).trim()]),
  );
}

/** „2 claw +4 (1d8 + poison)“, „1 longbow (far) +2 (1d8)“, „1 spell +3“. */
const ATTACK = /(\d+)\s+([^\d+(][^+(]*?)(?:\s*\(([^)]*)\))?\s+([+-]\d+)(?:\s*\(([^)]*)\))?/g;
/** Schadenswürfel, aber keine Dauer („1d4 rounds“). */
const DICE =
  /\d+[dw]\d+(?!\d)(?!\s*(?:rounds?|turns?|days?|hours?|minutes?|runden?|tage?n?|stunden?|minuten?)(?!\p{L}))(?:\s*[+-]\s*\d+(?![dw\d]))?/iu;
const NAME_MAX = 80;
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const ATTACKS_MAX = 20;

function readAttacks(text: string): { attacks: CreatureAttack[]; rest: string } {
  const attacks = [...text.matchAll(ATTACK)].slice(0, ATTACKS_MAX).map((m): CreatureAttack => {
    const [, count, name, range, bonus, effect] = m;
    const dice = DICE.exec(effect ?? '')?.[0] ?? '';
    return {
      name: capital(name!.trim()).slice(0, NAME_MAX),
      text: [count === '1' ? '' : `${count}×`, range, effect].filter(Boolean).join(' · '),
      skill: Number(bonus),
      damage: toDice(dice),
    };
  });
  const rest = text
    .replace(ATTACK, '')
    .replace(/(?<!\p{L})(?:or|and|oder|und)(?!\p{L})/giu, '')
    .replace(/^[\s,;/]+|[\s,;/]+$/g, '');
  return { attacks, rest };
}

const NOTES_MAX = 5000;

export function parseShadowdark(lines: readonly TextLine[], lang: StatblockLang): StatblockResult {
  const start = lines.findIndex((l) => START.test(l.text));
  let stats = '';
  let next = start;
  while (next < lines.length && (next === start || !END.test(stats))) {
    // Ohne Stufe am Ende: nach dem Block keine Merkmale verschlucken.
    if (next > start && lines[next]!.para) break;
    stats = joinWrapped(stats, lines[next]!.text);
    next += 1;
  }
  const f = readFields(stats);
  const int = (s: string | undefined) => {
    const m = /[+-]?\d+/.exec(s ?? '');
    return m ? Number(m[0]) : null;
  };
  const mods = ABILITIES.map((k) => int(f[k]));
  const { attacks, rest } = readAttacks(f.atk ?? '');
  const body = readBody(lines.slice(next), lang);
  const notes = [
    f.mv ? `${lang === 'de' ? 'Bewegung' : 'Movement'}: ${f.mv}` : '',
    ...body.entries.map((e) => `${e.name}: ${e.text}`),
  ].filter(Boolean);
  const [name = '', ...flavor] = lines.slice(0, start).map((l) => l.text);
  const blank = blankCreature('shadowdark');
  const ac = int(f.ac);
  const hp = int(f.hp);
  const level = int(f.lv);
  const unknown = [...(rest ? [rest] : []), ...body.unknown];
  const gaps: [StatblockGap, boolean][] = [
    ['name', !name],
    ['ac', ac === null],
    ['hp', hp === null],
    ['abilities', mods.includes(null)],
    ['level', level === null],
    ['actions', attacks.length === 0],
  ];
  const entry: CompendiumData = {
    ...{ kind: 'monster', nameEn: '', meta: '', roll: '', level: null, uses: null },
    ...{ system: 'shadowdark', monster: null, assetId: null },
    name: titleCase(name).slice(0, NAME_MAX),
    text: [flavor.reduce(joinWrapped, ''), ...unknown]
      .filter(Boolean)
      .join('\n')
      .slice(0, NOTES_MAX),
    creature: {
      ...blank,
      attacks,
      values: {
        ...blank.values,
        ...(ac !== null ? { ac } : {}),
        ...(hp !== null ? { hp, hpMax: hp } : {}),
        ...(level !== null ? { level } : {}),
        // Der Bogen führt Attribute als Wert: Modifikator +2 → 14.
        ...Object.fromEntries(
          mods.flatMap((m, i) => (m === null ? [] : [[ABILITIES[i]!, 10 + m * 2]])),
        ),
        ...(f.al ? { alignment: f.al.slice(0, 40) } : {}),
        ...(notes.length ? { talents: notes.join('\n').slice(0, NOTES_MAX) } : {}),
      },
    },
  };
  return { entry, missing: gaps.filter(([, gone]) => gone).map(([key]) => key), unknown };
}
