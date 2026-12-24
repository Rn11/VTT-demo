import { adventureSystem, type CatalogOptions } from '@vtt/shared';
import { lang } from '../i18n';
import { editionOf } from './edition';
import { useGame } from './store';

/** Woher Namen im offenen Abenteuer aufgelöst werden: eigene Einträge, System, Regelstand. */
export function tableCatalog(): CatalogOptions {
  const s = useGame.getState();
  return {
    custom: Object.values(s.compendium),
    system: adventureSystem(Object.values(s.characters)),
    lang,
    edition: editionOf(s),
  };
}
