import {
  ABILITY_SHORT,
  ASI_ABILITIES,
  DND_CLASSES,
  FEATS,
  OWN_CLASS_PREFIX,
  SKILL_NAMES,
  signed,
  type AsiAbility,
  type Build,
  type BuildFeature,
  type DndClassKey,
  type Name,
  type SkillKey,
} from '@vtt/shared';
import { diceExpr, lang, t, type TextKey } from '../i18n';

const tr = (n: Name): string => n[lang === 'en' ? 1 : 0];
export const className = (key: DndClassKey): string => tr(DND_CLASSES[key].name);
export const abilityName = (key: AsiAbility): string => tr(ABILITY_SHORT[key]);
export const skillName = (key: SkillKey): string => tr(SKILL_NAMES[key]);

/** Klasse einer Unterklasse: SRD-Schlüssel oder `own:<Name>`. */
export const parentName = (cls: string): string =>
  cls.startsWith(OWN_CLASS_PREFIX)
    ? cls.slice(OWN_CLASS_PREFIX.length)
    : className(cls as DndClassKey);

const list = (label: string, values: readonly string[]): string[] =>
  values.length ? [`${label}: ${values.join(', ')}`] : [];

/** Eckdaten einer eigenen Klasse, Unterklasse usw. für Kurzinfo und Kompendium, Wichtigstes zuerst. */
export function buildFacts(b: Build): string[] {
  switch (b.type) {
    case 'class':
      return [
        [
          t('chargenHitDie', { die: diceExpr(`d${b.die}`) }),
          t('chargenSaves', { list: b.saves.map(abilityName).join(', ') }),
          ...(b.cast ? [t('chargenCaster')] : []),
        ].join(' · '),
        ...(b.skillCount
          ? list(
              `${t('buildSkills')} (${b.skillCount})`,
              b.skills?.map(skillName) ?? [t('buildAnySkill')],
            )
          : []),
        ...(b.profs ? [b.profs] : []),
        ...(b.cast
          ? [
              `${t('buildCast')} ${className(b.cast.like)}, ${t('buildCastList')}: ${className(b.cast.list)}, ${abilityName(b.cast.ability)}`,
            ]
          : []),
      ];
    case 'subclass':
      return [parentName(b.cls)];
    case 'species':
      return [
        [
          t('chargenSpeed', { m: b.speed.toLocaleString(lang) }),
          ...(b.darkvision ? [t('chargenDarkvision', { m: b.darkvision })] : []),
          ...ASI_ABILITIES.filter((k) => b.bonus[k]).map(
            (k) => `${abilityName(k)} ${signed(b.bonus[k])}`,
          ),
        ].join(' · '),
        ...(b.resist ? [t('chargenResist', { type: t(`dmg_${b.resist}` as TextKey) })] : []),
        ...list(t('buildFixedSkills'), b.skills.map(skillName)),
      ];
    case 'background':
      return [
        b.skills.map(skillName).join(', '),
        ...list(t('buildAbilities'), b.abilities.map(abilityName)),
        ...(b.feat ? [`${t('buildFeat')}: ${tr(FEATS[b.feat].name)}`] : []),
        ...(b.tool ? [`${t('buildTool')}: ${b.tool}`] : []),
        ...list(
          t('chargenStepEquipment'),
          b.items.map((i) => (i.qty > 1 ? `${i.qty}× ${i.name}` : i.name)),
        ),
      ].filter(Boolean);
  }
}

/** „3× je langer Rast“; leer ohne Zähler. */
export function usesText(f: BuildFeature): string {
  if (f.uses === null) return '';
  const n =
    typeof f.uses === 'number'
      ? String(f.uses)
      : f.uses === 'prof'
        ? t('buildUsesProf')
        : t('buildUsesMod', { ability: abilityName(f.uses) });
  return t('buildUsesText', { n, refresh: t(`buildRefresh_${f.refresh}`) });
}
