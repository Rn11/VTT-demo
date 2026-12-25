import { useState, type FormEvent } from 'react';
import { HOUSE_RULE_BODY_MAX, HOUSE_RULE_TITLE_MAX, type HouseRule } from '@vtt/shared';
import type { Rule } from '../lib/rules';
import { send } from '../lib/socket';
import { t } from '../i18n';
import { FormattedField } from './FormattedField';
import { TextRefContext } from './TextRef';
import { confirmDelete } from './ui';

const INERT = { inert: true };

/** Bearbeiten und Löschen an einer Hausregel (nur SL). */
export function HouseRuleTools({ rule, onEdit }: { rule: Rule; onEdit: (id: string) => void }) {
  return (
    <div className="row">
      <button
        type="button"
        className="link"
        aria-label={`${t('edit')}: ${rule.title}`}
        onClick={() => onEdit(rule.key)}
      >
        {t('edit')}
      </button>
      <button
        type="button"
        className="link danger"
        aria-label={`${t('delete')}: ${rule.title}`}
        onClick={() =>
          confirmDelete(rule.title) && send({ type: 'houseRule.delete', id: rule.key })
        }
      >
        {t('delete')}
      </button>
    </div>
  );
}

/** Hausregel anlegen oder ändern (nur SL). */
export function HouseRuleEditor({ rule, onDone }: { rule: HouseRule | null; onDone: () => void }) {
  const [title, setTitle] = useState(rule?.title ?? '');
  const [body, setBody] = useState(rule?.body ?? '');
  const [shown, setShown] = useState(rule?.shown ?? true);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const fields = { title: title.trim(), body, shown };
    if (!fields.title) return;
    const sent = rule
      ? send({ type: 'houseRule.update', id: rule.id, ...fields })
      : send({ type: 'houseRule.create', ...fields });
    // Ohne Verbindung bleibt der Entwurf stehen.
    if (sent) onDone();
  };
  return (
    <form className="stack" onSubmit={submit}>
      <label>
        {t('title')}
        <input
          value={title}
          maxLength={HOUSE_RULE_TITLE_MAX}
          required
          autoFocus
          onChange={(e) => setTitle(e.target.value)}
        />
      </label>
      <div>
        {t('text')}
        <TextRefContext value={INERT}>
          <FormattedField
            rows={8}
            value={body}
            maxLength={HOUSE_RULE_BODY_MAX}
            onChange={setBody}
            label={t('text')}
            startEditing
          />
        </TextRefContext>
      </div>
      <label className="check">
        <input type="checkbox" checked={shown} onChange={(e) => setShown(e.target.checked)} />{' '}
        {t('houseRuleShown')}
      </label>
      <div className="row end">
        <button type="button" className="secondary" onClick={onDone}>
          {t('cancel')}
        </button>
        <button type="submit">{rule ? t('save') : t('create')}</button>
      </div>
    </form>
  );
}
