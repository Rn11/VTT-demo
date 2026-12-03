import { PORTRAITS, type Portrait } from '@vtt/shared';
import { t, type TextKey } from '../i18n';
import { portraitUrl } from '../lib/compendium';

const PORTRAIT_LABEL: Record<Portrait, TextKey> = {
  monster: 'portraitMonster',
  skeleton: 'portraitSkeleton',
  npc: 'portraitNpc',
  dwarf: 'portraitDwarf',
  hero: 'portraitHero',
  beast: 'portraitBeast',
  dragon: 'portraitDragon',
  ooze: 'portraitOoze',
  zombie: 'portraitZombie',
  horror: 'portraitHorror',
  agent: 'portraitAgent',
};

type Props = { value: Portrait; onChange: (p: Portrait) => void };

/** Eingebaute Porträts als Bildauswahl (Radiogruppe). */
export function PortraitPicker({ value, onChange }: Props) {
  return (
    <fieldset className="comp-portraits">
      <legend>{t('compPortrait')}</legend>
      {PORTRAITS.map((p) => (
        <label
          key={p}
          className={`comp-portrait${p === value ? ' chosen' : ''}`}
          title={t(PORTRAIT_LABEL[p])}
        >
          <input
            type="radio"
            name="comp-portrait"
            value={p}
            checked={p === value}
            onChange={() => onChange(p)}
          />
          <img src={portraitUrl(p)} alt="" width={40} height={40} />
          <span className="small">{t(PORTRAIT_LABEL[p])}</span>
        </label>
      ))}
    </fieldset>
  );
}
