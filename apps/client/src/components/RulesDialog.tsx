import { useState } from 'react';
import {
  COMPENDIUM_SYSTEMS,
  SRD_LICENSE_URL,
  fold,
  type CompendiumSystem,
  type Edition,
} from '@vtt/shared';
import { t } from '../i18n';
import { RULE_GROUPS, type RuleGroup } from '../i18n/rules';
import { SYSTEM_LABEL } from '../lib/compendium';
import { editionOf } from '../lib/edition';
import { RULE_GROUP_LABEL, chooseSystem, rulesFor, rulesSystem, type Rule } from '../lib/rules';
import { useGame } from '../lib/store';
import { EditionPicker } from './EditionPicker';
import { FormattedText } from './FormattedText';
import { Icon } from './Icon';
import { Modal } from './ui';

function RuleCard({ rule, heading: Heading = 'h4' }: { rule: Rule; heading?: 'h3' | 'h4' }) {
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
      <FormattedText text={rule.text} />
    </article>
  );
}

/** Alle Regeln eines Systems, nach Abschnitt und Suchwort eingegrenzt. */
function RulesOverview({
  system,
  onSystem,
  isGm,
  edition,
}: {
  system: CompendiumSystem;
  onSystem: (s: CompendiumSystem) => void;
  isGm: boolean;
  edition: Edition;
}) {
  const [group, setGroup] = useState<RuleGroup | null>(null);
  const [query, setQuery] = useState('');
  const words = fold(query).split(/\s+/).filter(Boolean);
  const shown = rulesFor(system, isGm, edition).filter((r) => {
    const hay = fold(`${r.title} ${r.text}`);
    return (!group || r.group === group) && words.every((w) => hay.includes(w));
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
        {[null, ...RULE_GROUPS].map((g) => (
          <button
            key={g ?? 'all'}
            type="button"
            className={g === group ? 'small' : 'small secondary'}
            aria-pressed={g === group}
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
      {RULE_GROUPS.map((g) => {
        const rules = shown.filter((r) => r.group === g);
        return (
          rules.length > 0 && (
            <section key={g}>
              <h3>{t(RULE_GROUP_LABEL[g])}</h3>
              <div className="rules-cards">
                {rules.map((r) => (
                  <RuleCard key={r.key} rule={r} />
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
  const single = keys.length
    ? rulesFor(system, isGm, edition).filter((r) => keys.includes(r.key))
    : [];
  return (
    <Modal title={t(isGm && single.length === 0 ? 'rulesScreen' : 'rulesTitle')} onClose={close}>
      {single.length > 0 ? (
        <>
          {single.map((r) => (
            <RuleCard key={r.key} rule={r} heading="h3" />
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
          onSystem={(s) => {
            setPicked(s);
            if (adventureId) chooseSystem(adventureId, s);
          }}
        />
      )}
      <p className="muted small rules-source">
        {system === 'dnd5e' ? t('editionName', { edition }) : SYSTEM_LABEL[system]} ·{' '}
        {t(system !== 'dnd5e' ? 'rulesOwn' : edition === '2024' ? 'rulesSrd2024' : 'rulesSrd')}{' '}
        {system === 'dnd5e' && (
          <a href={SRD_LICENSE_URL} target="_blank" rel="noopener noreferrer">
            CC BY 4.0
          </a>
        )}
      </p>
    </Modal>
  );
}

/** Regelhilfe zum Nachschlagen; für die SL als SL-Schirm mit weiteren Übersichten. */
export function RulesDialog() {
  const open = useGame((s) => s.rulesOpen);
  return open && <OpenRules keys={open.keys} />;
}
