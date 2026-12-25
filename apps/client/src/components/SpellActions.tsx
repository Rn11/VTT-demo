import type { ReactNode } from 'react';
import {
  areaForSpell,
  castingCost,
  germanExpression,
  hasSpellRule,
  type Character,
  type ItemUse,
  type QuickRoll,
  type SheetItem,
} from '@vtt/shared';
import { useCastHidden } from '../lib/castHidden';
import { editionOf } from '../lib/edition';
import { useGame } from '../lib/store';
import { useAllowed } from '../lib/rights';
import { send } from '../lib/socket';
import { emptyHint, slotLabel } from '../lib/uses';
import { t } from '../i18n';
import { QuickRollButtons } from './QuickRollButtons';
import { SheetArea } from './SheetArea';
import { SheetBuff } from './SheetBuff';
import { SheetCure } from './SheetCure';
import { SheetLight } from './SheetLight';
import { SheetSpell } from './SheetSpell';
import { SheetSummon } from './SheetSummon';

interface PlainProps {
  c: Character;
  it: SheetItem;
  use: ItemUse;
  usable: boolean;
  hidden?: boolean;
  hint: string;
}

/** Zauber ohne Wurf und eigene Regel (Nebelschritt): ansagen, bezahlen, konzentrieren. */
export function PlainCast({ c, it, use, usable, hidden, hint }: PlainProps) {
  const secret = useCastHidden(c, hidden);
  return (
    <button
      type="button"
      className="small secondary"
      data-testid="plain-cast"
      disabled={!usable}
      title={usable ? hint : emptyHint(use)}
      onClick={() =>
        send({
          type: 'spell.use',
          label: slotLabel(it.name, use.slot),
          as: c.id,
          use,
          hidden: secret || undefined,
          concentration: it.concentration,
          cost: castingCost(it.note),
        })
      }
    >
      {t('spellCast')}
    </button>
  );
}

interface Props {
  c: Character;
  /** Der Zauber als Bogenzeile. */
  it: SheetItem;
  editable: boolean;
  use: ItemUse;
  usable: boolean;
  /** Angriffe und einfache Würfe; Rettungswürfe wirkt `SheetSpell`. */
  rolls: readonly QuickRoll[];
  plainHint: string;
  hidden?: boolean;
  /** Flächen zugeklappt beginnen. */
  folded?: boolean;
  /** Name und Vorrat am Anfang der Zeile. */
  children: ReactNode;
}

/** Alle Knöpfe eines fertigen Zaubers (Stab, Schriftrolle, Monster): je nach Art der passende. */
export function SpellActions({
  c,
  it,
  editable,
  use,
  usable,
  rolls,
  plainHint,
  hidden,
  folded,
  children,
}: Props) {
  const mayRoll = useAllowed('dice');
  const secret = useCastHidden(c, hidden);
  const edition = useGame(editionOf);
  const parts = { c, it, editable, use, usable, hidden: secret };
  const plain = !it.save && !rolls.length && !hasSpellRule(edition, it.name, c.templateId);
  return (
    <>
      <div className="row wrap small">
        {children}
        {editable && mayRoll && rolls.length > 0 && (
          <>
            <QuickRollButtons
              rolls={rolls}
              speaker={c.id}
              hidden={secret}
              values={c.values}
              onRoll={(expression, label, attack, paid, concentration, cost) =>
                send({
                  type: 'dice.roll',
                  expression,
                  label,
                  hidden: secret || undefined,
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
          <PlainCast c={c} it={it} use={use} usable={usable} hidden={secret} hint={plainHint} />
        )}
      </div>
      {it.save && <SheetSpell {...parts} />}
      <SheetBuff {...parts} />
      <SheetCure {...parts} />
      <SheetLight {...parts} />
      {areaForSpell(edition, it.name) && <SheetArea {...parts} folded={folded} />}
      <SheetSummon {...parts} />
    </>
  );
}
