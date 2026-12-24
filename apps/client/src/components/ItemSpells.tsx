import { useState } from 'react';
import {
  SAVE_TEMPLATES,
  areaForSpell,
  builtinEntry,
  buffForSpell,
  canCastItemSpell,
  castingCost,
  germanExpression,
  itemCasts,
  itemSpellEntry,
  itemSpellLevel,
  itemSpellRolls,
  itemSpellUse,
  lightForSpell,
  localizeEntry,
  needsAttunement,
  scrollCheck,
  summonForSpell,
  type Character,
  type ItemSpell,
  type SheetItem,
} from '@vtt/shared';
import { useAllowed } from '../lib/rights';
import { editionOf } from '../lib/edition';
import { useGame } from '../lib/store';
import { send } from '../lib/socket';
import { readScroll } from '../lib/spellCheck';
import { chargeText, slotLabel } from '../lib/uses';
import { lang, t } from '../i18n';
import { RollButtons } from './RollButtons';
import { QuickRollButtons } from './QuickRollButtons';
import { SheetArea } from './SheetArea';
import { SheetBuff } from './SheetBuff';
import { SheetLight } from './SheetLight';
import { SheetSpell } from './SheetSpell';
import { SheetSummon } from './SheetSummon';

/** Mehr Zauber klappen zu, damit der Bogen am Handy kurz bleibt. */
const OPEN_MAX = 4;

interface Props {
  c: Character;
  it: SheetItem;
  editable: boolean;
}

/** Zauber eines Stabs oder einer Schriftrolle: jeder mit eigenem Knopf und eigenen Kosten. */
export function ItemSpells({ c, it, editable }: Props) {
  const spells = it.spells ?? [];
  if (!spells.length || !SAVE_TEMPLATES.has(c.templateId)) return null;
  const rows = spells.map((s) => <SpellRow key={s.name} c={c} it={it} s={s} editable={editable} />);
  if (spells.length === 1) return <div className="item-spells">{rows}</div>;
  return (
    <details className="item-spells" open={spells.length <= OPEN_MAX} data-testid="item-spells">
      <summary className="small">
        🪄 {t('itemSpells', { n: spells.length })}
        {needsAttunement(it) && ` · ${t('magicInactive')}`}
      </summary>
      {rows}
    </details>
  );
}

/** Text des Zaubers aus dem Kompendium (nur eingebaute). */
function spellText(s: ItemSpell): string {
  const e = s.id ? builtinEntry(s.id) : undefined;
  return [s.note, e && localizeEntry(e, lang).text].filter(Boolean).join('\n');
}

function SpellRow({ c, it, s, editable }: Props & { s: ItemSpell }) {
  const mayRoll = useAllowed('dice');
  const [picked, setPicked] = useState<number>();
  const casts = itemCasts(it, s);
  const cast = casts.find((x) => x.level === picked) ?? casts[0];
  const level = cast?.level ?? itemSpellLevel(s);
  const edition = useGame(editionOf);
  const entry = itemSpellEntry(it, s);
  const usable = canCastItemSpell(it, s);
  const use = itemSpellUse(it, s, level);
  const parts = { c, it: entry, editable, use, usable };
  // Rettungswürfe wirkt SheetSpell (kennt auch Verderben & Co.), hier nur Angriffe und Würfel.
  const rolls = s.save ? [] : itemSpellRolls(c, it, s, level);
  const special =
    buffForSpell(entry.name) ||
    lightForSpell(entry.name, c.templateId) ||
    areaForSpell(edition, entry.name) ||
    summonForSpell(edition, entry.name);
  const pending = scrollCheck(edition, c, it);
  if (pending)
    return (
      <div className="item-spell" data-testid={`item-spell-${s.name}`}>
        <div className="row wrap small">
          <b title={spellText(s)}>{s.name}</b>
          <span className="weapon-stats" title={t('scrollReadHint', { dc: pending.dc })}>
            📜 {germanExpression(pending.expression)} · {t('checkDc', { dc: pending.dc })}
          </span>
          {editable && mayRoll && it.qty > 0 && (
            <RollButtons
              label={t('scrollReadButton')}
              testId="scroll-read"
              onRoll={(advantage) =>
                readScroll(c.id, { item: it.name, spell: s.name }, { advantage })
              }
            />
          )}
        </div>
      </div>
    );
  const plain = !s.save && !rolls.length && !special;
  return (
    <div className="item-spell" data-testid={`item-spell-${s.name}`}>
      <div className="row wrap small">
        <b title={spellText(s)}>{s.name}</b>
        {it.read && <span className="outcome success">{t('scrollReady')}</span>}
        {casts.length > 1 ? (
          <select
            className="slot-pick small"
            aria-label={`${t('spellLevel')}: ${s.name}`}
            value={level}
            onChange={(e) => setPicked(Number(e.target.value))}
          >
            {casts.map((x) => (
              <option key={x.level} value={x.level}>
                {t('chargeOption', { level: x.level, charges: chargeText(x.cost) })}
              </option>
            ))}
          </select>
        ) : (
          it.uses !== null && <span className="muted">{chargeText(cast?.cost ?? s.cost)}</span>
        )}
        {editable && mayRoll && rolls.length > 0 && (
          <>
            <QuickRollButtons
              rolls={rolls}
              speaker={c.id}
              hidden={false}
              values={c.values}
              onRoll={(expression, label, attack, paid, concentration, cost) =>
                send({
                  type: 'dice.roll',
                  expression,
                  label,
                  as: c.id,
                  attack,
                  use: paid,
                  concentration,
                  cost,
                })
              }
            />
            <span className="muted">
              {rolls.map((q) => germanExpression(q.expression)).join(' · ')}
            </span>
          </>
        )}
        {editable && mayRoll && plain && (
          <button
            type="button"
            className="small"
            disabled={!usable}
            title={usable ? t('itemSpellHint') : t('useEmpty')}
            onClick={() =>
              send({
                type: 'spell.use',
                label: slotLabel(entry.name, use.slot),
                as: c.id,
                use,
                concentration: s.concentration,
                cost: castingCost(s.note),
              })
            }
          >
            {t('spellCast')}
          </button>
        )}
      </div>
      {s.save && <SheetSpell {...parts} />}
      <SheetBuff {...parts} />
      <SheetLight {...parts} />
      {areaForSpell(edition, entry.name) && <SheetArea {...parts} />}
      <SheetSummon {...parts} />
    </div>
  );
}
