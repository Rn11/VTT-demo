import { useState, type FormEvent } from 'react';
import {
  BOND_NAME_MAX,
  DOWNTIME_DAYS_MAX,
  PURSUITS,
  bondNamed,
  bondsOf,
  inDowntime,
  missingChoice,
  trainableFields,
  type Character,
  type Pursuit,
} from '@vtt/shared';
import { send } from '../lib/socket';
import { useGame } from '../lib/store';
import { sheetText, t, type TextKey } from '../i18n';

const DAYS_DEFAULT = '30';

/** Delta Green, SL: Zeit zwischen den Einsätzen eröffnen oder beenden. */
export function DowntimeButton() {
  const open = useGame((s) => Object.values(s.characters).some(inDowntime));
  const [asking, setAsking] = useState(false);
  const [days, setDays] = useState(DAYS_DEFAULT);
  if (open)
    return (
      <button
        type="button"
        className="secondary small"
        onClick={() => send({ type: 'downtime.close' })}
      >
        🏠 {t('downtimeClose')}
      </button>
    );
  if (!asking)
    return (
      <button
        type="button"
        className="secondary small"
        title={t('downtimeHint')}
        data-testid="downtime-open"
        onClick={() => setAsking(true)}
      >
        🏠 {t('downtime')}
      </button>
    );
  const n = Number(days);
  const valid = days.trim() !== '' && Number.isInteger(n) && n >= 0 && n <= DOWNTIME_DAYS_MAX;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (valid && send({ type: 'downtime.open', days: n })) setAsking(false);
  };
  return (
    <form className="row wrap" onSubmit={submit}>
      <label className="row small" title={t('downtimeDaysHint')}>
        {t('downtimeDays')}
        <input
          type="number"
          className="check-dc"
          min={0}
          max={DOWNTIME_DAYS_MAX}
          value={days}
          onChange={(e) => setDays(e.target.value)}
        />
      </label>
      <button type="submit" className="small" disabled={!valid} data-testid="downtime-start">
        {t('downtimeStart')}
      </button>
      <button type="button" className="secondary small" onClick={() => setAsking(false)}>
        {t('cancel')}
      </button>
    </form>
  );
}

const key = (p: Pursuit): TextKey => `pursuit_${p}`;
const hint = (p: Pursuit): TextKey => `pursuitHint_${p}`;

/** Delta Green: Beschäftigung zwischen den Einsätzen wählen; der Server würfelt. */
export function DowntimeForm({ c }: { c: Character }) {
  const bonds = bondsOf(c).filter((b) => b.value > 0);
  const [pursuit, setPursuit] = useState<Pursuit>(bonds.length ? 'duty' : 'newBond');
  const [bond, setBond] = useState('');
  const [name, setName] = useState('');
  const [field, setField] = useState('');
  const chosen = bondNamed(c, bond) ?? undefined;
  const ready = !missingChoice(c, { pursuit, bond: chosen, name: name.trim(), field });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!ready) return;
    send({
      type: 'downtime.spend',
      characterId: c.id,
      pursuit,
      ...(chosen ? { bond: chosen.name } : {}),
      ...(pursuit === 'newBond' ? { name: name.trim() } : {}),
      ...(pursuit === 'training' ? { field } : {}),
    });
  };
  return (
    <form className="stack" onSubmit={submit} data-testid="downtime-form">
      <strong>🏠 {t('downtime')}</strong>
      <label>
        {t('downtimePursuit')}
        <select value={pursuit} onChange={(e) => setPursuit(e.target.value as Pursuit)}>
          {PURSUITS.map((p) => (
            <option key={p} value={p} disabled={p === 'duty' && !bonds.length}>
              {t(key(p))}
            </option>
          ))}
        </select>
      </label>
      <p className="small muted">{t(hint(pursuit))}</p>
      {bonds.length > 0 && (
        <label>
          {t(pursuit === 'duty' ? 'downtimeBondCare' : 'downtimeBondSuffers')}
          <select value={bond} onChange={(e) => setBond(e.target.value)}>
            <option value="">–</option>
            {bonds.map((b) => (
              <option key={b.line} value={b.name}>
                {b.name} {b.value}
              </option>
            ))}
          </select>
        </label>
      )}
      {pursuit === 'newBond' && (
        <label>
          {t('downtimeNewBond')}
          <input value={name} maxLength={BOND_NAME_MAX} onChange={(e) => setName(e.target.value)} />
        </label>
      )}
      {pursuit === 'training' && (
        <label>
          {t('downtimeField')}
          <select value={field} onChange={(e) => setField(e.target.value)}>
            <option value="">–</option>
            {trainableFields().map((f) => (
              <option key={f.key} value={f.key}>
                {sheetText(f.label)}
              </option>
            ))}
          </select>
        </label>
      )}
      <button type="submit" disabled={!ready} data-testid="downtime-spend">
        🎲 {t('downtimeSpend')}
      </button>
    </form>
  );
}
