import { useMemo, useRef, useState } from 'react';
import {
  CHARACTER_LEVEL_MAX,
  START_HP_MODES,
  partyLevel,
  startWealth,
  type BuiltCharacter,
  type StartHpMode,
  type StartWealth,
} from '@vtt/shared';
import { useGame } from '../../lib/store';
import { useBook } from '../../lib/book';
import { editionOf } from '../../lib/edition';
import { t, type TextKey } from '../../i18n';
import { LevelFields, LevelHints, LevelPreview } from '../LevelFields';
import { classParts, levelReady, levelUnused, refOf } from '../levelDraft';
import { SummaryCard } from './StepsChoices';
import {
  START_LEVEL_ONE,
  startLevels,
  withLevel,
  type StartDraft,
  type StartLevels,
} from './startLevels';
import type { WizardStep } from './WizardShell';

const HP_TEXT: Record<StartHpMode, TextKey> = { average: 'levelUpAverage', roll: 'levelUpRoll' };

/** Einstiegsstufe; schlägt die Stufe der Gruppe vor. */
export function LevelPick({
  value,
  onChange,
  max = CHARACTER_LEVEL_MAX,
  templateId = 'dnd5e',
}: {
  value: number;
  onChange: (level: number) => void;
  max?: number;
  templateId?: string;
}) {
  const party = useGame((s) => partyLevel(Object.values(s.characters), templateId));
  const suggested = party === null ? null : Math.min(party, max);
  return (
    <div className="row start-level">
      <label className="field">
        <span>{t('startLevel')}</span>
        <select value={value} onChange={(e) => onChange(Number(e.target.value))}>
          {Array.from({ length: max }, (_, i) => i + 1).map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
      </label>
      {suggested !== null && suggested !== value && (
        <button type="button" className="secondary small" onClick={() => onChange(suggested)}>
          {t('startLevelParty', { n: suggested })}
        </button>
      )}
    </div>
  );
}

/** TP der Stufen über 1. */
export function StartHpPick({
  value,
  onChange,
}: {
  value: StartHpMode;
  onChange: (v: StartHpMode) => void;
}) {
  return (
    <div className="levelup-hp" role="radiogroup" aria-label={t('levelUpHp')}>
      <span>{t('startLevelHp')}</span>
      {START_HP_MODES.map((m) => (
        <label key={m} className="check">
          <input
            type="radio"
            name="start-level-hp"
            checked={value === m}
            onChange={() => onChange(m)}
          />
          {t(HP_TEXT[m])}
        </label>
      ))}
    </div>
  );
}

const ITEM_TEXT = {
  common: 'startItemsCommon',
  uncommon: 'startItemsUncommon',
  rare: 'startItemsRare',
  veryRare: 'startItemsVeryRare',
} as const satisfies Record<keyof StartWealth['items'], TextKey>;

function WealthNote({ wealth }: { wealth: StartWealth | null }) {
  if (!wealth) return <p className="muted small">{t('startWealthNone')}</p>;
  const { gold, dice, items } = wealth;
  const list = (Object.keys(ITEM_TEXT) as (keyof typeof ITEM_TEXT)[])
    .filter((k) => items[k] > 0)
    .map((k) => t(ITEM_TEXT[k], { n: items[k] }))
    .join(', ');
  return (
    <p className="muted small" data-testid="start-wealth">
      {dice && `${t('startWealthGold', { gold, times: dice.times })} `}
      {t('startWealthItems', { list })}
    </p>
  );
}

function LevelsStep({
  start,
  result,
  onChange,
}: {
  start: StartDraft;
  result: StartLevels;
  onChange: (s: StartDraft) => void;
}) {
  const book = useBook();
  const [open, setOpen] = useState(0);
  const heads = useRef<(HTMLButtonElement | null)[]>([]);
  const { rows } = result;
  const at = Math.min(open, rows.length - 1);
  return (
    <div className="stack" data-testid="start-levels">
      <StartHpPick value={start.hp} onChange={(hp) => onChange({ ...start, hp })} />
      {rows.map(({ sheet, draft, view }, i) => {
        const { plan, base } = view;
        const part =
          typeof plan === 'object'
            ? classParts({ ...sheet, values: plan.values }, book).find((p) => refOf(p) === view.cls)
            : undefined;
        const [mark, hint] = !levelReady(view)
          ? (['!', 'startLevelBlocked'] as const)
          : levelUnused(view)
            ? (['○', 'startLevelUnused'] as const)
            : (['✓', 'startLevelDone'] as const);
        return (
          <section key={i} className="start-level-row">
            <button
              type="button"
              className="secondary"
              ref={(el) => void (heads.current[i] = el)}
              aria-expanded={i === at}
              onClick={() => setOpen(i === at ? -1 : i)}
            >
              <strong>{t('startLevelRow', { n: i + 2 })}</strong>
              <span>{part ? `${part.label} ${part.level}` : ''}</span>
              <span className="start-level-mark" role="img" aria-label={t(hint)} title={t(hint)}>
                {mark}
              </span>
            </button>
            {i === at && (
              <div className="levelup-form">
                <LevelFields
                  c={sheet}
                  view={view}
                  draft={draft}
                  onChange={(d) => onChange(withLevel(start, i, d))}
                />
                <LevelHints view={view} />
                {typeof plan === 'object' && base && (
                  <LevelPreview plan={plan} hp={start.hp} fixed={0} />
                )}
                {i < start.level - 2 && (
                  <button
                    type="button"
                    className="secondary small"
                    disabled={!levelReady(view)}
                    onClick={() => {
                      setOpen(i + 1);
                      heads.current[i + 1]?.focus();
                    }}
                  >
                    {t('startLevelNext', { n: i + 3 })}
                  </button>
                )}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}

function StartSummary({
  start,
  result,
  wealth,
}: {
  start: StartDraft;
  result: StartLevels;
  wealth: StartWealth | null;
}) {
  const unused = result.rows.flatMap((r, i) => (levelUnused(r.view) ? [i + 2] : []));
  return (
    <>
      <SummaryCard built={result.built ?? t('startLevelOpen')} />
      {start.hp === 'roll' && <p className="muted small">{t('startLevelRolls')}</p>}
      <WealthNote wealth={wealth} />
      {unused.length > 0 && (
        <p className="hint">{t('startLevelUnusedAt', { list: unused.join(', ') })}</p>
      )}
    </>
  );
}

/** Zusatz der D&D-Assistenten: Stufe wählen, Aufstiege am Stück, Zusammenfassung, Nachricht. */
export function useStartLevel(first: BuiltCharacter | string) {
  const edition = useGame(editionOf);
  const book = useBook();
  const [start, setStart] = useState<StartDraft>(START_LEVEL_ONE);
  const result = useMemo(
    () => (typeof first === 'string' ? null : startLevels(first, start, edition, book)),
    [first, start, edition, book],
  );
  const higher = start.level > 1;
  const steps: WizardStep[] =
    higher && result
      ? [
          {
            key: 'levels',
            title: t('startLevelStep'),
            done: result.built !== null,
            view: <LevelsStep start={start} result={result} onChange={setStart} />,
          },
        ]
      : higher
        ? [{ key: 'levels', title: t('startLevelStep'), done: false, view: null }]
        : [];
  return {
    pick: (
      <LevelPick
        value={start.level}
        onChange={(level) => setStart((prev) => ({ ...prev, level }))}
      />
    ),
    steps,
    done: Boolean(result?.built),
    summary:
      higher && result ? (
        <StartSummary start={start} result={result} wealth={startWealth(edition, start.level)} />
      ) : (
        <SummaryCard built={first} />
      ),
    message: higher && result ? { levels: result.levels, levelHp: start.hp } : {},
  };
}
