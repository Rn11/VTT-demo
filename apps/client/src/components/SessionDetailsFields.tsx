import { useState } from 'react';
import {
  SESSION_MINUTES_DEFAULT,
  SESSION_MINUTES_MAX,
  SESSION_MINUTES_MIN,
  SESSION_NOTE_MAX,
  SESSION_TITLE_MAX,
} from '@vtt/shared';
import { t } from '../i18n';

/** Dauer, Titel und Hinweis: gleiche Felder für Termin und Abstimmung. */

interface Details {
  minutes: number;
  title: string;
  note: string;
}

export function useSessionDetails(initial: Details | null) {
  const [hours, setHours] = useState(String((initial?.minutes ?? SESSION_MINUTES_DEFAULT) / 60));
  const [title, setTitle] = useState(initial?.title ?? '');
  const [note, setNote] = useState(initial?.note ?? '');
  const minutes = Math.round(Number(hours) * 60);
  const valid = minutes >= SESSION_MINUTES_MIN && minutes <= SESSION_MINUTES_MAX;
  /** null = Dauer ungültig. */
  const value: Details | null = valid ? { minutes, title: title.trim(), note: note.trim() } : null;
  return { hours, setHours, title, setTitle, note, setNote, value };
}

export function SessionDetailsFields({ form }: { form: ReturnType<typeof useSessionDetails> }) {
  return (
    <>
      <label>
        {t('sessionHours')}
        <input
          type="number"
          required
          min={SESSION_MINUTES_MIN / 60}
          max={SESSION_MINUTES_MAX / 60}
          step={0.25}
          value={form.hours}
          onChange={(e) => form.setHours(e.target.value)}
        />
      </label>
      <label>
        {t('sessionName')}
        <input
          maxLength={SESSION_TITLE_MAX}
          value={form.title}
          onChange={(e) => form.setTitle(e.target.value)}
        />
      </label>
      <label>
        {t('sessionNote')}
        <textarea
          rows={2}
          maxLength={SESSION_NOTE_MAX}
          value={form.note}
          onChange={(e) => form.setNote(e.target.value)}
        />
      </label>
    </>
  );
}
