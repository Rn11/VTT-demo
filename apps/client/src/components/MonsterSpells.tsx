import { useMemo, useState } from 'react';
import {
  canUse,
  freeSlots,
  isReady,
  isSpellItem,
  itemQuickRolls,
  itemUse,
  sheetSpells,
  spellSlots,
  type Character,
  type SheetItem,
} from '@vtt/shared';
import { editionOf } from '../lib/edition';
import { useGame } from '../lib/store';
import { send } from '../lib/socket';
import { lang, t } from '../i18n';
import { SpellActions } from './SpellActions';

/** Vorrat eines Zaubers: „2/3“, „beliebig oft“ oder nichts (Zauberplatz bzw. Zaubertrick). */
function supplyText(it: SheetItem): string {
  if (it.uses !== null) return `${it.uses}/${it.usesMax ?? it.uses}`;
  return it.atWill ? t('spellAtWill') : '';
}

function SpellRow({ c, it, hidden }: { c: Character; it: SheetItem; hidden: boolean }) {
  const [picked, setPicked] = useState<number>();
  const base = itemUse(c, it) ?? { item: it.name };
  const free = base.slot ? freeSlots(c.values, base.slot) : [];
  const level = (free.find((s) => s.level === picked) ?? free[0])?.level;
  const use = level ? { ...base, slot: level } : base;
  // Rettungswürfe wirkt SheetSpell; Würfe wählen ihren Grad selbst.
  // Aufgebraucht bleibt der Knopf gesperrt stehen, statt zu verschwinden.
  const usable = canUse(c, it);
  const probe = it.uses === 0 ? { ...it, uses: 1 } : it;
  const rolls = it.save
    ? []
    : itemQuickRolls(c, [probe]).map((q) => (q.use ? { ...q, usable } : q));
  return (
    <div className="item-spell" data-testid={`monster-spell-${it.name}`}>
      <SpellActions
        c={c}
        it={it}
        editable
        use={use}
        usable={usable}
        rolls={rolls}
        plainHint={t('spellPlainHint')}
        hidden={hidden}
        folded
      >
        <b title={it.note}>{it.name}</b>
        {it.concentration && <span title={t('spellConcentration')}>◎</span>}
        {supplyText(it) && <span className="muted">{supplyText(it)}</span>}
        {!rolls.length && free.length > 1 && (
          <select
            className="slot-pick small"
            aria-label={`${t('spellLevel')}: ${it.name}`}
            value={level}
            onChange={(e) => setPicked(Number(e.target.value))}
          >
            {free.map((s) => (
              <option key={s.level} value={s.level}>
                {t('slotOption', { level: s.level, left: s.left })}
              </option>
            ))}
          </select>
        )}
      </SpellActions>
    </div>
  );
}

/** Zauber des Monsters am Zug: jeder mit Knopf, nach Grad geordnet, dazu die freien Plätze. */
export function MonsterSpells({ c, hidden }: { c: Character; hidden: boolean }) {
  const [open, setOpen] = useState(false);
  const spells = c.items
    .filter((it) => isSpellItem(it) && isReady(c, it))
    .sort((a, b) => (a.level ?? 0) - (b.level ?? 0));
  if (c.templateId !== 'dnd5e' || !spells.length) return null;
  const slots = spellSlots(c.values);
  return (
    <details
      className="monster-spells"
      open={open}
      data-testid="monster-spells"
      onToggle={(e) => {
        // Auch das Auf- und Zuklappen der Flächen darin meldet sich hier.
        if (e.target === e.currentTarget) setOpen(e.currentTarget.open);
      }}
    >
      <summary className="small">
        🪄 {t('itemSpells', { n: spells.length })}
        {slots.length > 0 && (
          <span className="muted" title={t('spellSlots')}>
            {' '}
            {slots.map((s) => `${s.level}: ${s.left}/${s.max}`).join(' · ')}
          </span>
        )}
      </summary>
      {open && spells.map((it) => <SpellRow key={it.name} c={c} it={it} hidden={hidden} />)}
    </details>
  );
}

/** Bogen der SL: Zauber, die bisher nur im Text stehen, übernehmen; Unbekanntes nennen. */
export function SheetSpellsFromText({ c }: { c: Character }) {
  const isGm = useGame((s) => s.me?.role === 'gm');
  const compendium = useGame((s) => s.compendium);
  const edition = useGame(editionOf);
  const wanted = isGm && !c.ownerPlayerId && !c.form;
  const { templateId, values } = c;
  const found = useMemo(
    () =>
      wanted
        ? sheetSpells({ templateId, values }, { custom: Object.values(compendium), lang, edition })
        : null,
    [wanted, templateId, values, compendium, edition],
  );
  if (!found) return null;
  const { items, unknown } = found;
  const taken = c.items.some(isSpellItem);
  return (
    <>
      {!taken && items.length > 0 && (
        <button
          type="button"
          className="small"
          data-testid="monster-spells-read"
          title={t('monsterSpellsReadHint')}
          onClick={() => send({ type: 'compendium.spells', characterId: c.id, lang })}
        >
          🪄 {t('monsterSpellsRead', { n: items.length })}
        </button>
      )}
      {unknown.length > 0 && (
        <p className="hint" data-testid="monster-spells-unknown">
          {t('monsterSpellsUnknown', { names: unknown.join(', ') })}
        </p>
      )}
    </>
  );
}
