import {
  baseName,
  DAMAGE_TYPE_NAMES,
  DEFAULT_KNOWLEDGE,
  DEFENSES,
  KNOWLEDGE,
  sameKind,
  type Health,
  type KnowledgeKey,
  type Token,
  type TokenKnowledge,
} from '@vtt/shared';
import { lang, t, type TextKey } from '../i18n';
import { send } from '../lib/socket';
import { useGame } from '../lib/store';
import { Section } from './ui';

const LABELS: Record<KnowledgeKey, TextKey> = {
  name: 'knowName',
  image: 'knowImage',
  health: 'knowHealth',
  ac: 'knowAc',
  defense: 'knowDefense',
};

interface ChecksProps {
  value: TokenKnowledge;
  onChange: (patch: Partial<TokenKnowledge>) => void;
}

function KnowledgeChecks({ value, onChange }: ChecksProps) {
  return (
    <>
      {KNOWLEDGE.map((k) => (
        <label key={k} className="check">
          <input
            type="checkbox"
            checked={value[k]}
            onChange={(e) => onChange({ [k]: e.target.checked })}
          />{' '}
          {t(LABELS[k])}
        </label>
      ))}
    </>
  );
}

/** Was Spieler über diesen Gegner bzw. NSC wissen (nur SL). */
export function TokenKnowledgeFields({ token }: { token: Token }) {
  const kind = useGame((s) => sameKind(Object.values(s.tokens), token).length);
  if (token.ownerPlayerId) return null;
  const value = token.knowledge ?? DEFAULT_KNOWLEDGE;
  const toAll = () => {
    const ids = sameKind(Object.values(useGame.getState().tokens), token).map((x) => x.id);
    send({ type: 'knowledge.set', ids, knowledge: value });
  };
  return (
    <fieldset className="stack" data-testid="token-knowledge">
      <legend title={t('knowHint')}>{t('knowTitle')}</legend>
      <div className="row">
        <KnowledgeChecks
          value={value}
          onChange={(knowledge) => send({ type: 'knowledge.set', ids: [token.id], knowledge })}
        />
      </div>
      {kind > 1 && (
        <button type="button" className="secondary small" onClick={toAll}>
          {t('knowSameKind', { name: baseName(token.name) || '?', n: String(kind) })}
        </button>
      )}
    </fieldset>
  );
}

/** Voreinstellung für neue Gegner (nur SL). */
export function FoeKnowledgeSection() {
  const value = useGame((s) => s.adventure?.foeKnowledge) ?? DEFAULT_KNOWLEDGE;
  return (
    <Section title={t('knowDefaultsTitle')}>
      <p className="muted small">{t('knowDefaultsHint')}</p>
      <div className="stack" role="group" aria-label={t('knowDefaultsTitle')}>
        <KnowledgeChecks
          value={value}
          onChange={(knowledge) => send({ type: 'knowledge.defaults', knowledge })}
        />
      </div>
    </Section>
  );
}

export const healthText = (h: Health): string => t(`health_${h}`);

/** Zustand, RK und Abwehr, die die SL den Spielern freigegeben hat. */
export function KnownFacts({ token }: { token: Token }) {
  const { health, ac, defenses } = token;
  const facts = [
    ...(health ? [healthText(health)] : []),
    ...(ac === undefined ? [] : [t('knownAc', { ac: String(ac) })]),
    ...DEFENSES.flatMap((d) => {
      const types = defenses?.[d];
      if (!types?.length) return [];
      return [t(`known_${d}`, { types: types.map((x) => DAMAGE_TYPE_NAMES[lang][x]).join(', ') })];
    }),
  ];
  if (!facts.length) return null;
  return (
    <div className="muted small" data-testid="known-facts">
      {facts.join(' · ')}
    </div>
  );
}

/** Zustand eines Gegners in der Kampfleiste (Punkt in der Farbe des Zustands). */
export function HealthMark({ tokenId }: { tokenId: string | null }) {
  const health = useGame((s) => (tokenId ? s.tokens[tokenId]?.health : undefined));
  if (!health) return null;
  return (
    <span
      className={`health-mark ${health}`}
      role="img"
      aria-label={healthText(health)}
      title={healthText(health)}
    />
  );
}
