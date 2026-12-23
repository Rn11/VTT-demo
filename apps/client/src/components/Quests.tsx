import { useEffect, useMemo, useState } from 'react';
import {
  QUESTS_MAX,
  QUEST_STATUS,
  QUEST_TEXT_MAX,
  QUEST_TITLE_MAX,
  type Quest,
  type QuestStatus,
} from '@vtt/shared';
import { QUEST_LABEL, sortQuests } from '../lib/sessionPlan';
import { send } from '../lib/socket';
import { useGame } from '../lib/store';
import { t } from '../i18n';
import { FormattedField } from './FormattedField';
import { FormattedText } from './FormattedText';
import { TextRefContext } from './TextRef';
import { Section, confirmDelete } from './ui';

function QuestEditor({ quest }: { quest: Quest }) {
  const [title, setTitle] = useState(quest.title);
  const [text, setText] = useState(quest.text);
  // Änderungen von außen übernehmen (zweites Fenster, weitere Spielleitung).
  useEffect(() => setTitle(quest.title), [quest.title]);
  useEffect(() => setText(quest.text), [quest.text]);
  // Vor der Freigabe kennt den Text nur die SL: Würfe daraus verdeckt.
  const scope = useMemo(() => ({ secret: !quest.shown }), [quest.shown]);
  const saveTitle = () => {
    const next = title.trim();
    if (!next) setTitle(quest.title);
    else if (next !== quest.title) send({ type: 'quest.set', id: quest.id, title: next });
  };
  return (
    <li
      className={quest.status === 'open' ? 'card note' : 'card note quest-closed'}
      data-testid="quest"
      data-item-id={quest.id}
    >
      <div className="grow stack">
        <input
          className="title-input"
          value={title}
          maxLength={QUEST_TITLE_MAX}
          onChange={(e) => setTitle(e.target.value)}
          onBlur={saveTitle}
          aria-label={`${t('title')}: ${quest.title}`}
        />
        <TextRefContext value={scope}>
          <FormattedField
            rows={3}
            value={text}
            maxLength={QUEST_TEXT_MAX}
            onChange={setText}
            onBlur={() => text !== quest.text && send({ type: 'quest.set', id: quest.id, text })}
            sharedRefs
            label={`${t('text')}: ${quest.title}`}
          />
        </TextRefContext>
        <div className="row wrap">
          <select
            value={quest.status}
            aria-label={`${t('questStatus')}: ${quest.title}`}
            onChange={(e) =>
              send({ type: 'quest.set', id: quest.id, status: e.target.value as QuestStatus })
            }
          >
            {QUEST_STATUS.map((s) => (
              <option key={s} value={s}>
                {t(QUEST_LABEL[s])}
              </option>
            ))}
          </select>
          <label className="check grow">
            <input
              type="checkbox"
              checked={quest.shown}
              onChange={(e) => send({ type: 'quest.set', id: quest.id, shown: e.target.checked })}
            />
            {t('questShown')}
          </label>
          <button
            type="button"
            className="link danger"
            aria-label={`${t('delete')}: ${quest.title}`}
            onClick={() =>
              confirmDelete(quest.title) && send({ type: 'quest.remove', id: quest.id })
            }
          >
            {t('delete')}
          </button>
        </div>
      </div>
    </li>
  );
}

function QuestView({ quest }: { quest: Quest }) {
  const open = quest.status === 'open';
  return (
    <li
      className={open ? 'card note' : 'card note quest-closed'}
      data-testid="quest"
      data-item-id={quest.id}
    >
      <div className="grow stack">
        <div className="row">
          <strong className="grow">{quest.title}</strong>
          {!open && <span className="badge">{t(QUEST_LABEL[quest.status])}</span>}
        </div>
        {quest.text.trim() && <FormattedText text={quest.text} />}
      </div>
    </li>
  );
}

/** Aufgaben der Gruppe im Reiter Tagebuch: SL pflegt und gibt frei, Spieler lesen. */
export function Quests() {
  const quests = useGame((s) => s.quests);
  const isGm = useGame((s) => s.me?.role === 'gm');
  if (!isGm && quests.length === 0) return null;
  // Bei der SL feste Reihenfolge: Beim Ändern des Stands springt nichts weg.
  const list = isGm ? quests : sortQuests(quests);
  return (
    <Section
      title={t('quests')}
      actions={
        isGm &&
        quests.length < QUESTS_MAX && (
          <button
            type="button"
            onClick={() =>
              send({ type: 'quest.add', title: t('questNew'), text: '', shown: false })
            }
          >
            + {t('questNew')}
          </button>
        )
      }
    >
      {quests.length === 0 && <p className="muted small">{t('questsEmpty')}</p>}
      <ul className="cards">
        {list.map((q) =>
          isGm ? <QuestEditor key={q.id} quest={q} /> : <QuestView key={q.id} quest={q} />,
        )}
      </ul>
    </Section>
  );
}
