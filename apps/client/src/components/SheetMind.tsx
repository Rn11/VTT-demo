import { useState } from 'react';
import {
  ADAPT_KEY,
  ADAPT_MAX,
  BOUTS,
  LUCID,
  STRESS_KINDS,
  adaptMarks,
  carePlaces,
  mayCheckReality,
  type CarePlace,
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
function Madness({ c, isGm, editable }: { c: Character; isGm: boolean; editable: boolean }) {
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
      {state && c.values[LUCID] === true && (
        <p className="small" data-testid="madness-lucid">
          👁 {t('realityLucid')}
        </p>
      )}
      {editable && mayCheckReality(c) && (
        <button
          type="button"
          className="small"
          title={t('realityHint')}
          data-testid="madness-reality"
          onClick={() => send({ type: 'madness.reality', characterId: c.id })}
        >
          🎲 {t('reality')}
        </button>
      )}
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

const PLACE: Record<CarePlace, TextKey> = {
  analysis: 'care_analysis',
  private: 'care_private',
  asylum: 'care_asylum',
};
const PLACE_HINT: Record<CarePlace, TextKey> = {
  analysis: 'careHint_analysis',
  private: 'careHint_private',
  asylum: 'careHint_asylum',
};
const SKILL_DEFAULT = '50';
const SKILL_MAX = 99;

/** SL: einen Monat behandeln (Call of Cthulhu); die Uhr stellt sie selbst. */
function Care({ c }: { c: Character }) {
  const places = carePlaces(c);
  const [chosen, setChosen] = useState<CarePlace>('private');
  const [skill, setSkill] = useState(SKILL_DEFAULT);
  const place = places.includes(chosen) ? chosen : places[0];
  if (!place) return null;
  const n = Number(skill);
  const analysis = place === 'analysis';
  const valid = !analysis || (Number.isInteger(n) && n >= 1 && n <= SKILL_MAX);
  return (
    <div className="row wrap" title={t(PLACE_HINT[place])}>
      <select
        aria-label={t('care')}
        value={place}
        onChange={(e) => setChosen(places.find((p) => p === e.target.value) ?? place)}
      >
        {places.map((p) => (
          <option key={p} value={p}>
            {t(PLACE[p])}
          </option>
        ))}
      </select>
      {analysis && (
        <label className="row small">
          {t('careSkill')}
          <input
            type="number"
            className="check-dc"
            min={1}
            max={SKILL_MAX}
            value={skill}
            onChange={(e) => setSkill(e.target.value)}
          />
        </label>
      )}
      <button
        type="button"
        className="secondary small"
        disabled={!valid}
        data-testid="madness-care"
        onClick={() =>
          send({
            type: 'madness.care',
            characterId: c.id,
            place,
            ...(analysis ? { skill: n } : {}),
          })
        }
      >
        🎲 {t('careMonth')}
      </button>
    </div>
  );
}

/** Delta Green: Gewöhnung an Gewalt und Hilflosigkeit; die SL kann die Haken ändern. */
function Adaptation({ c, isGm }: { c: Character; isGm: boolean }) {
  const shown = STRESS_KINDS.filter((k) => isGm || adaptMarks(c, k) > 0);
  return shown.map((k) => {
    const marks = adaptMarks(c, k);
    return (
      <p key={k} className="row small" title={t('adaptHint')} data-testid={`adapt-${k}`}>
        {t(`stress_${k}`)}:{' '}
        {isGm ? (
          <select
            aria-label={`${t('adaptTitle')}: ${t(`stress_${k}`)}`}
            value={marks}
            onChange={(e) =>
              send({
                type: 'character.update',
                id: c.id,
                values: { [ADAPT_KEY[k]]: Number(e.target.value) },
              })
            }
          >
            {Array.from({ length: ADAPT_MAX + 1 }, (_, n) => (
              <option key={n} value={n}>
                {n === ADAPT_MAX ? t('adaptDone') : `${n}/${ADAPT_MAX}`}
              </option>
            ))}
          </select>
        ) : (
          <strong>{marks >= ADAPT_MAX ? t('adaptDone') : `${marks}/${ADAPT_MAX}`}</strong>
        )}
      </p>
    );
  });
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
  const adapting = STRESS_KINDS.some((k) => adaptMarks(c, k) > 0);
  const quiet = !adapting && !mindTraits(c).length && !madnessOf(c) && !boutOf(c) && !inDowntime(c);
  if (quiet && !isGm) return null;
  return (
    <fieldset className="sheet-mind" data-testid="sheet-mind">
      <legend>{t('mindTitle')}</legend>
      {coc && <Madness c={c} isGm={isGm} editable={editable} />}
      {coc && isGm && <Care c={c} />}
      {!coc && <Adaptation c={c} isGm={isGm} />}
      <Traits c={c} isGm={isGm} />
      {editable && inDowntime(c) && <DowntimeForm key={c.id} c={c} />}
    </fieldset>
  );
}
