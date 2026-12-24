import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { NO_DAMAGE, spellSlots, type Character } from '@vtt/shared';
import { getTemplate } from '@vtt/shared/sheets';
import { assetUrl } from '../lib/api';
import { printItems, printSections, type PrintItem } from '../lib/sheetPrint';
import { diceExpr, sheetText, t, type TextKey } from '../i18n';

function Items({ title, items }: { title: string; items: PrintItem[] }) {
  if (items.length === 0) return null;
  return (
    <section>
      <h2>{title}</h2>
      <ul>
        {items.map((it, i) => (
          <li key={i}>
            <strong>{it.name}</strong>
            {it.details.length > 0 && ` (${it.details.join(', ')})`}
            {it.note && <div className="print-text">{it.note}</div>}
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * Druckfassung des Bogens: am Bildschirm unsichtbar, im Druck das Einzige auf der Seite. Bleibt nach
 * dem Drucken stehen, weil manche Handys `afterprint` melden, bevor die Seite gezeichnet ist.
 */
export function SheetPrint({ c, request }: { c: Character; request: number }) {
  const image = useRef<HTMLImageElement>(null);
  useEffect(() => {
    let stale = false;
    const print = () => {
      if (!stale) window.print();
    };
    // Fehlt das Porträt, wird trotzdem gedruckt.
    (image.current?.decode() ?? Promise.resolve()).then(print, print);
    return () => {
      stale = true;
    };
  }, [request]);

  const slots = spellSlots(c.values);
  const custom = c.custom.filter((f) => f.label || f.value);
  return createPortal(
    <article className="print-sheet" data-testid="print-sheet">
      <header>
        {c.portrait && <img ref={image} src={assetUrl(c.portrait)} alt="" />}
        <div>
          <h1>{c.name}</h1>
          <p>{sheetText(getTemplate(c.templateId).name)}</p>
        </div>
      </header>
      {printSections(c).map((sec, i) => (
        <section key={i}>
          <h2>{sheetText(sec.title)}</h2>
          <dl>
            {sec.fields.map((f) => (
              <div key={f.key} className={f.long ? 'long' : undefined}>
                <dt>{sheetText(f.label)}</dt>
                <dd>{f.text}</dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
      {c.conditions.length > 0 && (
        <section>
          <h2>{t('conditions')}</h2>
          <p>{c.conditions.map((x) => t(`cond_${x}` as TextKey)).join(', ')}</p>
        </section>
      )}
      {slots.length > 0 && (
        <section>
          <h2>{t('spellSlots')}</h2>
          <p>
            {slots
              .map((s) => `${t('slotLevel', { level: s.level })}: ${s.left}/${s.max}`)
              .join(' · ')}
          </p>
        </section>
      )}
      <Items title={t('abilities')} items={printItems(c, 'ability')} />
      <Items title={t('inventory')} items={printItems(c, 'item')} />
      {custom.length > 0 && (
        <section>
          <h2>{t('customFields')}</h2>
          <dl>
            {custom.map((f, i) => (
              <div key={i}>
                <dt>{f.label}</dt>
                <dd>{f.value}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}
      {c.quickRolls.length > 0 && (
        <section>
          <h2>{t('quickRolls')}</h2>
          <p>
            {c.quickRolls
              .map((q) =>
                q.expression === NO_DAMAGE ? q.label : `${q.label}: ${diceExpr(q.expression)}`,
              )
              .join(' · ')}
          </p>
        </section>
      )}
    </article>,
    document.body,
  );
}
