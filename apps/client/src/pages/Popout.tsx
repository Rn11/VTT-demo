import { TableNotes } from '../components/TableNotes';
import { useEffect, useState, type ReactNode } from 'react';
import type { PopoutTarget } from '../lib/popout';
import { startPopoutGuest } from '../lib/popoutLink';
import { useGame } from '../lib/store';
import { useTableSession } from '../lib/tableSession';
import { TableWait } from '../components/TableWait';
import { t } from '../i18n';
import { Sheet } from '../components/CharactersPanel';
import { Errors } from '../components/Errors';
import { HandDiceDialog } from '../components/HandDice';
import { HandoutView } from '../components/HandoutsPanel';
import { LogPanel } from '../components/LogPanel';
import { RulesDialog } from '../components/RulesDialog';

const NOTICE_MS = 5000;

/** Zählt übernommene Aufgaben, damit der Hinweis bei jeder neu erscheint. */
let taken = 0;
const listeners = new Set<(n: number) => void>();

const startServices = (adventureId: string) =>
  startPopoutGuest(adventureId, (ok) => {
    if (!ok) return useGame.getState().pushError(t('popoutNoTable'));
    taken += 1;
    listeners.forEach((l) => l(taken));
  });

/** „Weiter am Spieltisch“, kurz nachdem dieser eine Aufgabe übernommen hat. */
function TakenNotice() {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    listeners.add(setShown);
    return () => {
      listeners.delete(setShown);
    };
  }, []);
  useEffect(() => {
    if (!shown) return;
    const timer = setTimeout(() => setShown(0), NOTICE_MS);
    return () => clearTimeout(timer);
  }, [shown]);
  return (
    <span role="status">{shown > 0 && <span className="badge">{t('popoutTaken')}</span>}</span>
  );
}

/** Titel und Inhalt; `null` = Bogen oder Handout ist weg oder nicht mehr freigegeben. */
function useContent(target: PopoutTarget): { title: string; body: ReactNode } | null {
  const character = useGame((s) =>
    target.kind === 'character' ? s.characters[target.id] : undefined,
  );
  const handout = useGame((s) => (target.kind === 'handout' ? s.handouts[target.id] : undefined));
  if (target.kind === 'log') return { title: t('tabLog'), body: <LogPanel windowed /> };
  if (character) return { title: character.name, body: <Sheet c={character} /> };
  if (handout) return { title: handout.title, body: <HandoutView h={handout} /> };
  return null;
}

/** Bogen, Protokoll oder Handout allein in einem Browserfenster. */
export function PopoutPage({ adventureId, target }: { adventureId: string; target: PopoutTarget }) {
  const waiting = useTableSession(adventureId, startServices);
  const adventure = useGame((s) => s.adventure?.name);
  const content = useContent(target);
  const title = content?.title;

  useEffect(() => {
    document.title = [title, adventure ?? t('appName')].filter(Boolean).join(' – ');
  }, [title, adventure]);

  if (waiting) return <TableWait reason={waiting} />;
  return (
    <div className={`popout popout-${target.kind}`}>
      {content ? (
        <>
          <header className="popout-head">
            <h1>{content.title}</h1>
            <TakenNotice />
          </header>
          <main className="popout-body">{content.body}</main>
        </>
      ) : (
        <main className="center-msg">
          <p role="alert">{t('popoutGone')}</p>
        </main>
      )}
      <RulesDialog />
      <TableNotes />
      <HandDiceDialog />
      <Errors />
    </div>
  );
}
