type Pair = readonly [string, string];

/** Nichtmagische Waffe; Kurzinfo und Text deutsch und englisch. */
export interface SrdWeaponRow {
  key: string;
  name: string;
  nameEn: string;
  meta: Pair;
  roll: string;
  text: Pair;
}

/** Waffen, die im SRD 5.2.1 neu sind oder andere Werte haben (CC BY 4.0; Nennung siehe srd.ts). */
export const WEAPONS_2024: readonly SrdWeaponRow[] = [
  {
    key: 'trident',
    name: 'Dreizack',
    nameEn: 'Trident',
    meta: [
      'Kriegs-Nahkampfwaffe · Wurf 6/18 m, vielseitig (1W10)',
      'Martial melee weapon · thrown 20/60 ft, versatile (1d10)',
    ],
    roll: '1d8',
    text: ['1W8 Stich.', '1d8 piercing.'],
  },
  {
    key: 'war-pick',
    name: 'Kriegspicke',
    nameEn: 'War Pick',
    meta: ['Kriegs-Nahkampfwaffe · vielseitig (1W10)', 'Martial melee weapon · versatile (1d10)'],
    roll: '1d8',
    text: ['1W8 Stich.', '1d8 piercing.'],
  },
  {
    key: 'lance',
    name: 'Lanze',
    nameEn: 'Lance',
    meta: [
      'Kriegs-Nahkampfwaffe · 3 m, schwer, zweihändig',
      'Martial melee weapon · 10 ft, heavy, two-handed',
    ],
    roll: '1d10',
    text: [
      '1W10 Stich. Weitreichend. Beritten genügt eine Hand.',
      '1d10 piercing. Reach. Mounted, one hand is enough.',
    ],
  },
  {
    key: 'musket',
    name: 'Muskete',
    nameEn: 'Musket',
    meta: [
      'Kriegs-Fernkampfwaffe · 12/36 m, Laden, zweihändig',
      'Martial ranged weapon · 40/120 ft, loading, two-handed',
    ],
    roll: '1d12',
    text: ['1W12 Stich.', '1d12 piercing.'],
  },
  {
    key: 'pistol',
    name: 'Pistole',
    nameEn: 'Pistol',
    meta: ['Kriegs-Fernkampfwaffe · 9/27 m, Laden', 'Martial ranged weapon · 30/90 ft, loading'],
    roll: '1d10',
    text: ['1W10 Stich.', '1d10 piercing.'],
  },
];
