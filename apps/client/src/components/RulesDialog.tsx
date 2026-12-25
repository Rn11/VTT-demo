import { useMemo, useState } from 'react';
import {
  COMPENDIUM_SYSTEMS,
  SRD_LICENSE_URL,
  fold,
  type HouseRule,
  type CompendiumSystem,
  type Edition,
} from '@vtt/shared';
import { t } from '../i18n';
import { SYSTEM_LABEL } from '../lib/compendium';
import { editionOf } from '../lib/edition';
import {
  RULE_GROUP_LABEL,
  RULE_SECTIONS,
  chooseSystem,
  houseRulesOf,
  rulesFor,
  rulesSystem,
  type Rule,
  type RuleSection,
} from '../lib/rules';
import { useGame } from '../lib/store';
import { EditionPicker } from './EditionPicker';
import { FormattedText } from './FormattedText';
import { HouseRuleEditor, HouseRuleTools } from './HouseRules';
import { Icon } from './Icon';
import { TextRefContext } from './TextRef';
import { Modal } from './ui';

function RuleCard({
  rule,
  heading: Heading = 'h4',
  onEdit,
}: {
  rule: Rule;
  heading?: 'h3' | 'h4';
  /** Nur SL: Hausregel bearbeiten. */
  onEdit?: (id: string) => void;
}) {
  const close = useGame((s) => s.closeRules);
  // Was nur auf dem SL-Schirm steht, würfelt verdeckt.
  const scope = useMemo(() => ({ secret: rule.gm, onFollow: close }), [rule.gm, close]);
  return (
    <article className="rule-card" data-testid="rule-card">
      <Heading>
        {rule.title}
        {rule.gm && (
          <span title={t('rulesGmOnly')}>
            <Icon name="eyeOff" size={14} />
            <span className="sr-only">{t('rulesGmOnly')}</span>
          </span>
        )}
      </Heading>
      <TextRefContext value={scope}>
        <FormattedText text={rule.text} />
      </TextRefContext>
      {onEdit && rule.group === 'house' && <HouseRuleTools rule={rule} onEdit={onEdit} />}
    </article>
  );
}

/** Alle Regeln eines Systems, nach Abschnitt und Suchwort eingegrenzt. */
function RulesOverview({
  system,
  onSystem,
  isGm,
  edition,
  onEdit,
}: {
  system: CompendiumSystem;
  onSystem: (s: CompendiumSystem) => void;
  isGm: boolean;
  edition: Edition;
  /** Hausregel bearbeiten bzw. anlegen (`new`). */
  onEdit: (id: string) => void;
}) {
  const houseRules = useGame((s) => s.houseRules);
  const house = houseRulesOf(houseRules);
  const hasHouse = isGm || house.length > 0;
  const [group, setGroup] = useState<RuleSection | null>(null);
  const [query, setQuery] = useState('');
  const words = fold(query).split(/\s+/).filter(Boolean);
  const sections = RULE_SECTIONS.filter((g) => g !== 'house' || hasHouse);
  // Die letzte Hausregel kann verschwinden, während ihr Abschnitt gewählt ist.
  const picked = group && sections.includes(group) ? group : null;
  const shown = [...house, ...rulesFor(system, isGm, edition)].filter((r) => {
    const hay = fold(`${r.title} ${r.text}`);
    return (!picked || r.group === picked) && words.every((w) => hay.includes(w));
  });
  return (
    <div className="rules-all">
      <div className="rules-tools">
        <select
          value={system}
          aria-label={t('rulesSystem')}
          onChange={(e) => onSystem(e.target.value as CompendiumSystem)}
        >
          {COMPENDIUM_SYSTEMS.map((s) => (
            <option key={s} value={s}>
              {SYSTEM_LABEL[s]}
            </option>
          ))}
        </select>
        <input
          type="search"
          value={query}
          placeholder={t('rulesFilter')}
          aria-label={t('rulesFilter')}
          onChange={(e) => setQuery(e.target.value)}
        />
        {[null, ...sections].map((g) => (
          <button
            key={g ?? 'all'}
            type="button"
            className={g === picked ? 'small' : 'small secondary'}
            aria-pressed={g === picked}
            onClick={() => setGroup(g)}
          >
            {t(g ? RULE_GROUP_LABEL[g] : 'rulesAll')}
          </button>
        ))}
      </div>
      {isGm && system === 'dnd5e' && <EditionPicker />}
      {shown.length === 0 && (
        <p className="muted" role="status">
          {t('rulesNone')}
        </p>
      )}
      {sections.map((g) => {
        const rules = shown.filter((r) => r.group === g);
        // Leer bleibt der Abschnitt der SL stehen: Dort legt sie Hausregeln an.
        const inviting = g === 'house' && isGm && words.length === 0 && (!picked || picked === g);
        return (
          (rules.length > 0 || inviting) && (
            <section key={g}>
              <div className="row wrap">
                <h3 className="grow">{t(RULE_GROUP_LABEL[g])}</h3>
                {inviting && (
                  <button type="button" className="small" onClick={() => onEdit('new')}>
                    + {t('houseRuleNew')}
                  </button>
                )}
              </div>
              {rules.length === 0 && <p className="muted small">{t('houseRulesEmpty')}</p>}
              <div className="rules-cards">
                {rules.map((r) => (
                  <RuleCard key={r.key} rule={r} onEdit={isGm ? onEdit : undefined} />
                ))}
              </div>
            </section>
          )
        );
      })}
    </div>
  );
}

function OpenRules({ keys }: { keys: readonly string[] }) {
  const close = useGame((s) => s.closeRules);
  const openRules = useGame((s) => s.openRules);
  const isGm = useGame((s) => s.me?.role === 'gm');
  const adventureId = useGame((s) => s.adventure?.id);
  const edition = useGame(editionOf);
  const derived = useGame(rulesSystem);
  const [picked, setPicked] = useState<CompendiumSystem | null>(null);
  const system = picked ?? derived;
  const houseRules = useGame((s) => s.houseRules);
  const [editing, setEditing] = useState<string | null>(null);
  const edited: HouseRule | null = (editing && houseRules[editing]) || null;
  const single = keys.length
    ? [...houseRulesOf(houseRules), ...rulesFor(system, isGm, edition)].filter((r) =>
        keys.includes(r.key),
      )
    : [];
  if (isGm && (edited || editing === 'new'))
    return (
      <Modal key="edit" title={edited?.title ?? t('houseRuleNew')} onClose={() => setEditing(null)}>
        <HouseRuleEditor key={editing} rule={edited} onDone={() => setEditing(null)} />
      </Modal>
    );
  return (
    <Modal title={t(isGm && single.length === 0 ? 'rulesScreen' : 'rulesTitle')} onClose={close}>
      {single.length > 0 ? (
        <>
          {single.map((r) => (
            <RuleCard key={r.key} rule={r} heading="h3" onEdit={isGm ? setEditing : undefined} />
          ))}
          <button
            type="button"
            className="secondary small"
            onClick={(e) => {
              // Der Knopf verschwindet: Fokus im Dialog halten.
              e.currentTarget.closest<HTMLElement>('[role="dialog"]')?.focus();
              openRules();
            }}
          >
            <Icon name="book" /> {t('rulesShowAll')}
          </button>
        </>
      ) : (
        <RulesOverview
          system={system}
          isGm={isGm}
          edition={edition}
          onEdit={setEditing}
          onSystem={(s) => {
            setPicked(s);
            if (adventureId) chooseSystem(adventureId, s);
          }}
        />
      )}
      {single.length > 0 && single.every((r) => r.group === 'house') ? null : (
        <p className="muted small rules-source">
          {system === 'dnd5e' ? t('editionName', { edition }) : SYSTEM_LABEL[system]} ·{' '}
          {t(system !== 'dnd5e' ? 'rulesOwn' : edition === '2024' ? 'rulesSrd2024' : 'rulesSrd')}{' '}
          {system === 'dnd5e' && (
            <a href={SRD_LICENSE_URL} target="_blank" rel="noopener noreferrer">
              CC BY 4.0
            </a>
          )}
        </p>
      )}
    </Modal>
  );
}

/** Regelhilfe zum Nachschlagen; für die SL als SL-Schirm mit weiteren Übersichten. */
export function RulesDialog() {
  const open = useGame((s) => s.rulesOpen);
  return open && <OpenRules keys={open.keys} />;
}
