import { SHEET_EDITION_KEY, parseClasses, sheetEdition, type Character } from '@vtt/shared';
import { editionOf } from '../lib/edition';
import { useBook } from '../lib/book';
import { send } from '../lib/socket';
import { useGame } from '../lib/store';
import { t } from '../i18n';

/** Hinweis am Bogen, der nach einem anderen Regelstand entstand als das Abenteuer. */
export function EditionNote({ c, editable }: { c: Character; editable: boolean }) {
  const edition = useGame(editionOf);
  const book = useBook();
  const from = sheetEdition(c);
  const hasClass =
    c.templateId === 'dnd5e' &&
    parseClasses(String(c.values['class'] ?? ''), book).some((p) => p.key || p.own);
  if (!editable || !hasClass || from === edition) return null;
  return (
    <div className="hint" role="note" data-testid="edition-note">
      <p>{t('sheetEditionNote', { from, to: edition })}</p>
      <button
        type="button"
        className="secondary small"
        title={t('sheetEditionKeepHint')}
        onClick={() =>
          send({ type: 'character.update', id: c.id, values: { [SHEET_EDITION_KEY]: edition } })
        }
      >
        {t('sheetEditionKeep', { to: edition })}
      </button>
    </div>
  );
}
