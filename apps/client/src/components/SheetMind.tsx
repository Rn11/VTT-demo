import {
  BOUTS,
  MIND_TRAITS,
  boutOf,
  durationText,
  fieldNumber,
  inDowntime,
  madnessOf,
  mindTable,
  mindTraits,
  packTraits,
  MADNESS_LEFT,
  type Character,
  type MadnessState,
} from '@vtt/shared';
import { send } from '../lib/socket';
import { pick, t, type TextKey } from '../i18n';
import { DowntimeForm } from './Downtime';

const STATE: Record<MadnessState, TextKey> = {
  temporary: 'madTemporary',
  indefinite: 'madIndefinite',
  permanent: 'madPermanent',
};

/** Call of Cthulhu: Wahnsinn, laufender Anfall; die SL löst aus und beendet. */
function Madness({ c, isGm }: { c: Character; isGm: boolean }) {
  const state = madnessOf(c);
  const bout = boutOf(c);
  const left = fieldNumber(c.values[MADNESS_LEFT]) ?? 0;
  const set = (next: 'none' | 'temporary' | 'indefinite') =>
    send({ type: 'madness.set', characterId: c.id, state: next });
  return (
    <>
      <p data-testid="madness-state">
        {state ? (
          <strong>🌀 {t(STATE[state])}</strong>
        ) : (
          <span className="muted">{t('madNone')}</span>
        )}
        {state === 'temporary' && left > 0 && (
          <span className="muted"> · {t('madLeft', { time: durationText(left) })}</span>
        )}
      </p>
      {bout && (
        <p className="death-save" data-testid="madness-bout">
          <strong>
            {pick(BOUTS[bout.key].name)} · {t('boutRounds', { n: bout.rounds })}
          </strong>
          <br />
          {pick(BOUTS[bout.key].now)}
        </p>
      )}
      {isGm && (
        <div className="row wrap">
          {state !== 'temporary' && state !== 'indefinite' && (
            <button type="button" className="secondary small" onClick={() => set('temporary')}>
              {t('madSetTemporary')}
            </button>
          )}
          {state !== 'indefinite' && (
            <button type="button" className="secondary small" onClick={() => set('indefinite')}>
              {t('madSetIndefinite')}
            </button>
          )}
          <button
            type="button"
            className="secondary small"
            title={t('boutNewHint')}
            onClick={() => send({ type: 'madness.bout', characterId: c.id })}
          >
            🎲 {t('boutNew')}
          </button>
          {(state || bout) && (
            <button type="button" className="secondary small" onClick={() => set('none')}>
              {t('madEnd')}
            </button>
          )}
        </div>
      )}
    </>
  );
}

/** Bleibende Ängste, Zwänge und Störungen; nur die SL ändert sie. */
function Traits({ c, isGm }: { c: Character; isGm: boolean }) {
  const table = mindTable(c.templateId) ?? {};
  const traits = mindTraits(c);
  const save = (next: string[]) =>
    send({ type: 'character.update', id: c.id, values: { [MIND_TRAITS]: packTraits(next) } });
  return (
    <>
      <ul className="mind-traits">
        {traits.map((k) => (
          <li key={k} data-testid="mind-trait">
            <strong>{pick(table[k]!.name)}</strong>{' '}
            <span className="small">{pick(table[k]!.text)}</span>
            {isGm && (
              <button
                type="button"
                className="icon"
                aria-label={`${t('delete')}: ${pick(table[k]!.name)}`}
                onClick={() => save(traits.filter((x) => x !== k))}
              >
                ✕
              </button>
            )}
          </li>
        ))}
      </ul>
      {isGm && (
        <select
          aria-label={t('mindTraitAdd')}
          value=""
          onChange={(e) => e.target.value && save([...traits, e.target.value])}
        >
          <option value="">+ {t('mindTraitAdd')}</option>
          {Object.entries(table)
            .filter(([k]) => !traits.includes(k))
            .map(([k, x]) => (
              <option key={k} value={k}>
                {pick(x.name)}
              </option>
            ))}
        </select>
      )}
    </>
  );
}

/** Geisteszustand am Bogen (Call of Cthulhu, Delta Green). */
export function SheetMind({
  c,
  editable,
  isGm,
}: {
  c: Character;
  editable: boolean;
  isGm: boolean;
}) {
  if (!mindTable(c.templateId)) return null;
  const coc = c.templateId === 'coc7';
  const quiet = !mindTraits(c).length && !madnessOf(c) && !boutOf(c) && !inDowntime(c);
  if (quiet && !isGm) return null;
  return (
    <fieldset data-testid="sheet-mind">
      <legend>{t('mindTitle')}</legend>
      {coc && <Madness c={c} isGm={isGm} />}
      <Traits c={c} isGm={isGm} />
      {editable && inDowntime(c) && <DowntimeForm key={c.id} c={c} />}
    </fieldset>
  );
}
