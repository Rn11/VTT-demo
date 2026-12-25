import { useState } from 'react';
import {
  LANDS,
  TOME_CANTRIPS,
  hasTome,
  landLevel,
  landOf,
  landOpen,
  landSpells,
  rulesOf,
  tomeOpen,
  tomeOptions,
  tomeSpells,
  spellKeyOf,
  type Character,
  type CompendiumEntry,
  type Edition,
} from '@vtt/shared';
import { useBook } from '../lib/book';
import { editionOf } from '../lib/edition';
import { send } from '../lib/socket';
import { useGame } from '../lib/store';
import { lang, t } from '../i18n';
import { toggle } from './chargen/draft';
import { SpellChecks } from './chargen/StepsChoices';
import { tr } from './chargen/StepsBasics';

type Props = { c: Character; editable: boolean; isGm: boolean };

const names = (list: readonly CompendiumEntry[]) =>
  list.map((e) => tr([e.name, e.nameEn || e.name])).join(', ');

/** Hinweis, wann wieder gewählt werden darf. */
const status = (open: boolean, perRest: boolean, later: 'lentLongRest' | 'lentAnyRest') =>
  open ? t('lentOpen') : t(perRest ? later : 'lentFixed');

/** Zirkel des Landes: Land wählen, die Zirkelzauber stehen dann im Bogen. */
function LandChoice({
  c,
  editable,
  isGm,
  edition,
  level,
}: Props & { edition: Edition; level: number }) {
  // Erst der Knopf legt fest: danach ist die Wahl bis zur langen Rast gesperrt.
  const [draft, setDraft] = useState<string | null>(null);
  const now = landOf(edition, c.values);
  const open = landOpen(edition, c.values);
  const changeable = editable && (open || isGm);
  const shown = changeable ? (draft ?? now) : now;
  const save = () => {
    if (shown) send({ type: 'character.land', id: c.id, land: shown, lang });
    setDraft(null);
  };
  return (
    <fieldset className="sheet-prepare" data-testid="sheet-land">
      <legend>{t('landTitle')}</legend>
      <p className="muted small">
        {t('landHint')} {editable && status(open, rulesOf(edition).landPerRest, 'lentLongRest')}
      </p>
      <div className="row">
        <select
          aria-label={t('landTitle')}
          value={shown ?? ''}
          disabled={!changeable}
          onChange={(e) => setDraft(e.target.value || null)}
        >
          {!now && <option value="">{t('chargenNone')}</option>}
          {Object.entries(LANDS[edition]).map(([key, land]) => (
            <option key={key} value={key}>
              {tr(land.name)}
            </option>
          ))}
        </select>
        {changeable && (
          <button
            type="button"
            className="secondary small"
            disabled={!shown || shown === now}
            onClick={save}
          >
            {t('landSave')}
          </button>
        )}
      </div>
      {shown && <p className="muted small">{names(landSpells(edition, shown, level))}</p>}
    </fieldset>
  );
}

/** Pakt des Buches: Zaubertricks und Rituale aus allen Listen. */
function TomeChoice({ c, editable, isGm, edition }: Props & { edition: Edition }) {
  // null = Stand aus dem Bogen.
  const [draft, setDraft] = useState<readonly string[] | null>(null);
  const { custom } = useBook();
  const { rituals: ritualCount, perRest } = rulesOf(edition).tome;
  const { cantrips, rituals } = tomeOptions(edition, c, custom);
  const picked = draft ?? tomeSpells(edition, c, custom);
  const inList = (list: readonly CompendiumEntry[]) =>
    picked.filter((k) => list.some((e) => spellKeyOf(e) === k));
  const [pc, pr] = [inList(cantrips), inList(rituals)];
  const open = tomeOpen(c.values);
  const changeable = editable && (open || isGm);
  const written = names([...cantrips, ...rituals].filter((e) => picked.includes(spellKeyOf(e))));
  const save = () => {
    send({ type: 'character.tome', id: c.id, cantrips: pc, rituals: pr, lang });
    setDraft(null);
  };
  return (
    <fieldset className="sheet-prepare" data-testid="sheet-tome">
      <legend>{t('tomeTitle')}</legend>
      <p className="muted small">
        {t('tomeHint')} {editable && status(open, perRest, 'lentAnyRest')}
      </p>
      {written && <p className="small">{written}</p>}
      {changeable && (
        <details>
          <summary>{t('tomeChoose')}</summary>
          <SpellChecks
            testId="tome-cantrips"
            legend={t('levelUpCantrips', { n: TOME_CANTRIPS, picked: pc.length })}
            options={cantrips}
            picked={pc}
            max={TOME_CANTRIPS}
            onToggle={(k) => setDraft([...toggle(pc, k, TOME_CANTRIPS), ...pr])}
          />
          {ritualCount > 0 && (
            <SpellChecks
              testId="tome-rituals"
              legend={t('tomeRituals', { n: ritualCount, picked: pr.length })}
              options={rituals}
              picked={pr}
              max={ritualCount}
              onToggle={(k) => setDraft([...pc, ...toggle(pr, k, ritualCount)])}
            />
          )}
          <button
            type="button"
            className="secondary small"
            disabled={draft === null || pc.length < TOME_CANTRIPS || pr.length < ritualCount}
            onClick={save}
          >
            📖 {t('tomeSave')}
          </button>
        </details>
      )}
    </fieldset>
  );
}

/** Zauber, die nach einer Rast wechseln (D&D 5e): Zirkelzauber des Landes, Buch der Schatten. */
export function SheetLentSpells(props: Props) {
  const edition = useGame(editionOf);
  const book = useBook();
  const { c } = props;
  const level = landLevel(c, book);
  return (
    <>
      {level > 0 && <LandChoice {...props} edition={edition} level={level} />}
      {hasTome(c, book) && <TomeChoice {...props} edition={edition} />}
    </>
  );
}
