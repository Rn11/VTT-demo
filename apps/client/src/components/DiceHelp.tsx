import { diceExpr, t, type TextKey } from '../i18n';

const EXAMPLES: readonly { expression: string; text: TextKey }[] = [
  { expression: '2d6+3', text: 'diceHelpSum' },
  { expression: '4d6kh3', text: 'diceHelpKeep' },
  { expression: '3d6!', text: 'diceHelpExplode' },
  { expression: '2d6r1', text: 'diceHelpReroll' },
  { expression: '6d10>=8', text: 'diceHelpSuccess' },
  { expression: 'd100b1', text: 'diceHelpTens' },
  { expression: '(1d8+3)*2', text: 'diceHelpBrackets' },
];

/** Kurzhilfe zur Würfel-Schreibweise; ein Klick übernimmt das Beispiel ins Würfelfeld. */
export function DiceHelp({ onPick }: { onPick: (expression: string) => void }) {
  return (
    <details className="dice-help" data-testid="dice-help">
      <summary>{t('diceHelp')}</summary>
      <ul>
        {EXAMPLES.map((x) => (
          <li key={x.expression}>
            <button
              type="button"
              className="small secondary"
              title={t('diceHelpPick')}
              onClick={(e) => {
                onPick(diceExpr(x.expression));
                // Zuklappen, damit das Protokoll wieder Platz hat.
                e.currentTarget.closest('details')?.removeAttribute('open');
              }}
            >
              {diceExpr(x.expression)}
            </button>{' '}
            {t(x.text)}
          </li>
        ))}
      </ul>
    </details>
  );
}
