import { useRef, useState } from 'react';
import { SHEET_TEMPLATES_MAX, type SheetTemplate } from '@vtt/shared';
import { t } from '../../i18n';
import { send } from '../../lib/socket';
import { useGame } from '../../lib/store';
import { editTemplate, newField, newSection, type EditTemplate } from '../../lib/templateDraft';
import { Modal, confirmDelete } from '../ui';
import { TemplateEditor } from './TemplateEditor';
import './templates.css';

interface Editing {
  before: SheetTemplate | null;
  start: EditTemplate;
}

/** Neue Vorlage: ein Abschnitt mit den Feldern, die fast jedes System hat. */
const starter = (): EditTemplate => ({
  name: '',
  sections: [
    newSection(t('templateStarterSection'), [
      newField(t('linkHp'), 'bar', 'hp'),
      newField(t('linkAc'), 'number', 'ac'),
    ]),
  ],
});

function TemplateRow({
  template,
  full,
  onEdit,
}: {
  template: SheetTemplate;
  full: boolean;
  onEdit: (e: Editing) => void;
}) {
  const used = useGame(
    (s) => Object.values(s.characters).filter((c) => c.templateId === template.id).length,
  );
  const { name } = template;
  return (
    <li className="card" data-testid="sheet-template">
      <div className="grow">
        <strong>{name}</strong>
        <div className="muted small">{t('templateUsed', { n: used })}</div>
      </div>
      <button
        type="button"
        className="secondary small"
        aria-label={`${t('edit')}: ${name}`}
        onClick={() => onEdit({ before: template, start: editTemplate(template) })}
      >
        {t('edit')}
      </button>
      <button
        type="button"
        className="secondary small"
        disabled={full}
        aria-label={`${t('templateCopy')}: ${name}`}
        onClick={() => onEdit({ before: null, start: editTemplate(template, true) })}
      >
        {t('templateCopy')}
      </button>
      <button
        type="button"
        className="link danger"
        disabled={used > 0}
        title={used > 0 ? t('templateInUseHint') : undefined}
        aria-label={`${t('delete')}: ${name}`}
        onClick={() =>
          confirmDelete(name) && send({ type: 'sheetTemplate.delete', id: template.id })
        }
      >
        {t('delete')}
      </button>
    </li>
  );
}

/** Eigene Bogen-Vorlagen verwalten (nur SL); mit `templateId` gleich im Editor dieser Vorlage. */
export function TemplateDialog({
  templateId,
  onClose,
}: {
  templateId?: string;
  onClose: () => void;
}) {
  const templates = useGame((s) => s.sheetTemplates);
  const [editing, setEditing] = useState<Editing | null>(() => {
    const before = templates.find((x) => x.id === templateId);
    return before ? { before, start: editTemplate(before) } : null;
  });
  const dirty = useRef(false);
  const edit = (next: Editing | null) => {
    dirty.current = false;
    setEditing(next);
  };
  const close = () => {
    if (!editing || !dirty.current || window.confirm(t('templateDiscard'))) onClose();
  };
  const full = templates.length >= SHEET_TEMPLATES_MAX;
  const title = !editing ? 'templatesOwn' : editing.before ? 'templateEdit' : 'templateNew';

  return (
    <Modal title={t(title)} onClose={close}>
      {editing ? (
        <TemplateEditor
          before={editing.before}
          start={editing.start}
          onDirty={() => (dirty.current = true)}
          onDone={() => (templateId ? onClose() : edit(null))}
        />
      ) : (
        <div className="stack">
          <p className="muted small">{t('templatesHint')}</p>
          <ul className="cards">
            {templates.map((x) => (
              <TemplateRow key={x.id} template={x} full={full} onEdit={edit} />
            ))}
          </ul>
          <div className="row end">
            <button
              type="button"
              disabled={full}
              autoFocus
              onClick={() => edit({ before: null, start: starter() })}
            >
              + {t('templateNew')}
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}
