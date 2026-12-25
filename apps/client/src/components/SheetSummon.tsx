import { useState } from 'react';
import {
  spellcastingModifier,
  summonDef,
  summonCount,
  summonForSpell,
  type Character,
  type ItemUse,
  type SheetItem,
} from '@vtt/shared';
import { useShallow } from 'zustand/react/shallow';
import { useGame } from '../lib/store';
import { send } from '../lib/socket';
import { emptyHint, slotLabel } from '../lib/uses';
import { formCr, formName, summonsOf } from '../lib/summons';
import { editionOf } from '../lib/edition';
import { useCastHidden } from '../lib/castHidden';
import { lang, t, type TextKey } from '../i18n';

interface Props {
  c: Character;
  it: SheetItem;
  editable: boolean;
  use?: ItemUse;
  usable?: boolean;
  /** Verdeckt wirken; fehlt = nur, wenn die Figur selbst verborgen ist. */
  hidden?: boolean;
}

/** Beschwörungszauber (Vertrauter, Tiere, Spirituelle Waffe, Reittier …): Gestalt wählen und wirken. */
export function SheetSummon({ c, it, editable, use, usable = true, hidden }: Props) {
  const edition = useGame(editionOf);
  const secret = useCastHidden(c, hidden);
  const key = it.kind === 'ability' ? summonForSpell(edition, it.name) : null;
  const active = useGame(useShallow((s) => (key ? summonsOf(s.tokens, c, key) : [])));
  const def = key ? summonDef(edition, key) : null;
  const [picked, setForm] = useState('');
  const form = def?.forms.includes(picked) ? picked : (def?.forms[0] ?? '');
  if (!key || !def || !editable) return null;
  const count = summonCount(key, formCr(form), use?.slot, {
    form,
    mod: spellcastingModifier(c.values),
  });
  const cast = () =>
    send({
      type: 'summon.cast',
      label: slotLabel(it.name, use?.slot),
      as: c.id,
      summon: key,
      ...(def.forms.length ? { entryId: form } : {}),
      use,
      hidden: secret || undefined,
      cost: def.bonus ? 'bonus' : 'action',
      lang,
    });
  const duration =
    def.rounds === null ? t('summonUntilDismissed') : t('buffRounds', { n: def.rounds });
  return (
    <div className="row sheet-weapon sheet-spell" data-testid={`summon-${it.name}`}>
      <span className="small weapon-stats">
        {def.icon} {t(`summonEffect_${key}` as TextKey)} · {duration}
      </span>
      {def.forms.length > 0 && (
        <select aria-label={t('summonForm')} value={form} onChange={(e) => setForm(e.target.value)}>
          {def.forms.map((f) => (
            <option key={f} value={f}>
              {formName(f)}
            </option>
          ))}
        </select>
      )}
      <button
        type="button"
        className="small"
        disabled={!usable || count === 0}
        title={!usable ? emptyHint(use) : t(count === 0 ? 'summonTooBig' : 'summonHint')}
        onClick={cast}
      >
        {t('summonCast')}
        {count > 1 && ` ×${count}`}
      </button>
      {usable && count === 0 && <span className="small muted">{t('summonTooBig')}</span>}
      {active.map((tok) => (
        <button
          key={tok.id}
          type="button"
          className="small secondary"
          title={t('summonDismiss')}
          onClick={() => send({ type: 'summon.dismiss', tokenId: tok.id })}
        >
          {tok.name} ✕
        </button>
      ))}
    </div>
  );
}
