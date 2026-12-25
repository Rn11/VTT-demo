import {
  ABILITY_SHORT,
  ASI_ABILITIES,
  ASI_SCORE_MAX,
  parseClasses,
  FEAT_MAX_CHARS,
  SUBCLASS_MAX_CHARS,
  featOptions,
  fieldNumber,
  initiateLists,
  initiateOptions,
  spellKeyOf,
  ownSubclasses,
  srdBook,
  subclassData,
  untrainedSkills,
  type AsiAbility,
  type AsiChoice,
  type BookClass,
  type Character,
  type Edition,
  type FeatPick,
  type Rulebook,
} from '@vtt/shared';
import { useBook } from '../lib/book';
import { FeatFields } from './FeatFields';
import { featDone } from './chargen/draft2024';
import { lang, t } from '../i18n';

/** Wahl im Aufstiegsdialog: Unterklasse (SRD, eigene, später) und Attributswerterhöhung. */

const OWN = 'own:';
type SheetLike = Pick<Character, 'id' | 'templateId' | 'values' | 'items'>;
const L = () => (lang === 'en' ? 1 : 0);

export type SubPick =
  | { mode: 'srd' }
  | { mode: 'later' }
  /** Aus dem eigenen Material. */
  | { mode: 'own'; name: string }
  | { mode: 'custom'; text: string };

/** Eigene Unterklassen einer Klasse mit Namen in der Sprache der Oberfläche. */
const ownNames = (book: Rulebook, cls: BookClass): string[] =>
  ownSubclasses(book, cls).map((s) => s.name[L()]);

/** Gibt es die gewählte eigene Unterklasse noch? Die SL kann sie inzwischen löschen oder umbenennen. */
export const subStands = (book: Rulebook, cls: BookClass | null, pick: SubPick): boolean =>
  pick.mode !== 'own' || (cls !== null && ownNames(book, cls).includes(pick.name));

/** Vorgabe auf der Stufe der Unterklasse: SRD, sonst die erste eigene, sonst später. */
export function defaultSub(book: Rulebook, cls: BookClass): SubPick {
  if (cls.srd) return { mode: 'srd' };
  const name = ownNames(book, cls)[0];
  return name ? { mode: 'own', name } : { mode: 'later' };
}

export function subValue(
  edition: Edition,
  pick: SubPick,
  cls: BookClass | null,
): string | undefined {
  if (pick.mode === 'later' || !cls) return undefined;
  if (pick.mode === 'srd') return cls.srd ? subclassData(edition, cls.srd).name[L()] : undefined;
  if (pick.mode === 'own') return pick.name;
  return pick.text.trim() || undefined;
}

export function SubclassChoice({
  edition,
  cls,
  value,
  onChange,
}: {
  edition: Edition;
  cls: BookClass;
  value: SubPick;
  onChange: (v: SubPick) => void;
}) {
  const own = ownNames(useBook(), cls);
  return (
    <div className="levelup-choice">
      <label className="field">
        <span>{t('levelUpSubclass')}</span>
        <select
          aria-label={t('levelUpSubclass')}
          value={value.mode === 'own' ? `${OWN}${value.name}` : value.mode}
          onChange={(e) => {
            if (e.target.value.startsWith(OWN)) {
              onChange({ mode: 'own', name: e.target.value.slice(OWN.length) });
              return;
            }
            const mode = e.target.value as Exclude<SubPick['mode'], 'own'>;
            onChange(mode === 'custom' ? { mode, text: '' } : { mode });
          }}
        >
          {cls.srd && <option value="srd">{subclassData(edition, cls.srd).name[L()]}</option>}
          {own.map((name) => (
            <option key={name} value={`${OWN}${name}`}>
              {name}
            </option>
          ))}
          <option value="custom">{t('levelUpSubCustom')}</option>
          <option value="later">{t('levelUpSubLater')}</option>
        </select>
      </label>
      {value.mode === 'custom' && (
        <input
          type="text"
          aria-label={t('levelUpSubName')}
          placeholder={t('levelUpSubName')}
          maxLength={SUBCLASS_MAX_CHARS}
          value={value.text}
          onChange={(e) =>
            onChange({ mode: 'custom', text: e.target.value.replace(/[()/,;]/g, '') })
          }
        />
      )}
    </div>
  );
}

export type AsiPick =
  | { mode: 'two'; a: AsiAbility }
  | { mode: 'split'; a: AsiAbility; b: AsiAbility }
  /** Talent aus der Liste (Regelstand 2024). */
  | { mode: 'list'; pick: FeatPick }
  | { mode: 'feat'; text: string }
  | { mode: 'later' };

export function asiValue(pick: AsiPick): AsiChoice | undefined {
  if (pick.mode === 'two') return { plus: [pick.a, pick.a] };
  if (pick.mode === 'split') return { plus: [pick.a, pick.b] };
  if (pick.mode === 'list') return featDone(pick.pick) ? pick.pick : undefined;
  if (pick.mode === 'feat' && pick.text.trim()) return { feat: pick.text.trim() };
  return undefined;
}

function AbilitySelect({
  c,
  value,
  need,
  label,
  onChange,
}: {
  c: SheetLike;
  value: AsiAbility;
  need: number;
  label: string;
  onChange: (v: AsiAbility) => void;
}) {
  return (
    <select
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value as AsiAbility)}
    >
      {ASI_ABILITIES.map((k) => {
        const score = fieldNumber(c.values[k]) ?? 10;
        return (
          <option key={k} value={k} disabled={score + need > ASI_SCORE_MAX}>
            {ABILITY_SHORT[k][L()]} ({score})
          </option>
        );
      })}
    </select>
  );
}

/** Wichtigste Attribute der ersten Klasse, z. B. Weisheit beim Kleriker. */
const favored = (c: SheetLike, book: Rulebook): readonly AsiAbility[] => {
  const part = parseClasses(String(c.values['class'] ?? ''), book)[0];
  const cls = part?.own ?? (part?.key ? book.classes[part.key] : undefined);
  return cls?.create.primary ?? [];
};

/** Erstes Attribut (wichtige zuerst), das noch `need` Punkte verträgt. */
const firstOpen = (c: SheetLike, book: Rulebook, need: number, not?: AsiAbility): AsiAbility =>
  [...favored(c, book), ...ASI_ABILITIES].find(
    (k) => k !== not && (fieldNumber(c.values[k]) ?? 10) + need <= ASI_SCORE_MAX,
  ) ?? 'str';

export function defaultAsi(c: SheetLike, book: Rulebook = srdBook()): AsiPick {
  return { mode: 'two', a: firstOpen(c, book, 2) };
}

/** Was der Bogen bei der Talentwahl mitbringt. */
export interface FeatContext {
  edition: Edition;
  /** Epische Gaben wählbar (Stufe 19). */
  boon: boolean;
  caster: boolean;
  prof: number;
  /** Bogenwerte mit schon erhöhtem Übungsbonus, wie der Server sie prüft. */
  values: Character['values'];
  /** Gerade für die Klasse gewählte Zauber. */
  taken: readonly string[];
}

const listPick = (c: SheetLike, ctx: FeatContext): AsiPick => {
  const keys = featOptions(c.values, ctx.boon, ctx.caster);
  return { mode: 'list', pick: { pick: (ctx.boon ? keys.at(-1) : keys[0]) ?? 'skilled' } };
};

/** Vorgabe: Auf Stufe 19 liegt die Epische Gabe nahe, sonst +2. */
export const defaultPick = (c: SheetLike, ctx: FeatContext | null, book: Rulebook): AsiPick =>
  ctx?.boon ? listPick(c, ctx) : defaultAsi(c, book);

export function AsiChoiceField({
  c,
  feats,
  value,
  onChange,
}: {
  c: SheetLike;
  /** `null` = Regelstand ohne Talentliste. */
  feats: FeatContext | null;
  value: AsiPick;
  onChange: (v: AsiPick) => void;
}) {
  const book = useBook();
  const title = t(feats?.boon ? 'levelUpBoon' : 'levelUpAsi');
  const modes = [
    ['two', 'levelUpAsiTwo'],
    ['split', 'levelUpAsiSplit'],
    ...(feats ? ([['list', 'levelUpAsiList']] as const) : []),
    ['feat', feats ? 'levelUpAsiOwnFeat' : 'levelUpAsiFeat'],
    ['later', 'levelUpSubLater'],
  ] as const satisfies readonly (readonly [AsiPick['mode'], string])[];
  const setMode = (m: AsiPick['mode']) => {
    if (m === 'two') onChange({ mode: m, a: firstOpen(c, book, 2) });
    else if (m === 'split') {
      const a = firstOpen(c, book, 1);
      onChange({ mode: m, a, b: firstOpen(c, book, 1, a) });
    } else if (m === 'feat') onChange({ mode: m, text: '' });
    else if (m === 'list') {
      if (feats) onChange(listPick(c, feats));
    } else onChange({ mode: m });
  };
  return (
    <fieldset className="levelup-choice" data-testid="levelup-asi">
      <legend>{title}</legend>
      <div className="levelup-hp" role="radiogroup" aria-label={title}>
        {modes.map(([m, key]) => (
          <label key={m} className="check">
            <input
              type="radio"
              name={`levelup-asi-${c.id}`}
              checked={value.mode === m}
              onChange={() => setMode(m)}
            />
            {t(key)}
          </label>
        ))}
      </div>
      {value.mode === 'two' && (
        <AbilitySelect
          c={c}
          need={2}
          label={t('levelUpAsiAbility')}
          value={value.a}
          onChange={(a) => onChange({ ...value, a })}
        />
      )}
      {value.mode === 'split' && (
        <div className="row">
          <AbilitySelect
            c={c}
            need={1}
            label={`${t('levelUpAsiAbility')} 1`}
            value={value.a}
            onChange={(a) =>
              onChange({ ...value, a, b: a === value.b ? firstOpen(c, book, 1, a) : value.b })
            }
          />
          <AbilitySelect
            c={c}
            need={1}
            label={`${t('levelUpAsiAbility')} 2`}
            value={value.b}
            onChange={(b) =>
              onChange({ ...value, b, a: b === value.a ? firstOpen(c, book, 1, b) : value.a })
            }
          />
        </div>
      )}
      {value.mode === 'list' && feats && (
        <FeatFields
          testId="levelup-feat"
          value={value.pick}
          onChange={(pick) => onChange({ mode: 'list', pick })}
          keys={featOptions(c.values, feats.boon, feats.caster)}
          spells={(f, level) =>
            f.list
              ? initiateOptions(feats.edition, f.list, level, c.items, book.custom).filter(
                  (e) => !feats.taken.includes(spellKeyOf(e)),
                )
              : []
          }
          skills={untrainedSkills(feats.values, feats.prof)}
          lists={initiateLists(c.values)}
          values={c.values}
        />
      )}
      {value.mode === 'feat' && (
        <input
          type="text"
          aria-label={t('levelUpFeatName')}
          placeholder={t('levelUpFeatName')}
          maxLength={FEAT_MAX_CHARS}
          value={value.text}
          onChange={(e) => onChange({ mode: 'feat', text: e.target.value })}
        />
      )}
    </fieldset>
  );
}
