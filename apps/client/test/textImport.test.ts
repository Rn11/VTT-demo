import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { TEXT_BODY_MAX, TEXT_IMPORT_MAX, type Note, type TextEntry } from '@vtt/shared';
import { ApiError } from '../src/lib/api';
import { uploadImages, usedImages, withImageIds } from '../src/lib/zipImages';
import { convertText, removeComments, splitBody, splitHead } from '../src/lib/textConvert';
import {
  decodeText,
  notesAsMarkdown,
  notesZip,
  readTextFiles,
  zipPath,
} from '../src/lib/textFiles';
import {
  buildEntries,
  folderOf,
  guessTarget,
  importLimit,
  prepareTexts,
  type Existing,
} from '../src/lib/textImport';

const convert = (text: string, titles: [string, string][] = []) =>
  convertText(text, 'Titel', new Map(titles));
const NOTHING: Existing = { notes: {}, handouts: {}, lore: {} };
const zip = (name: string, files: Record<string, string>) =>
  new File(
    [
      new Uint8Array(
        zipSync(Object.fromEntries(Object.entries(files).map(([p, s]) => [p, strToU8(s)]))),
      ),
    ],
    name,
  );
const note = (patch: Partial<Note>): Note => ({
  id: 'n',
  title: 'Gruft',
  body: '',
  sceneId: null,
  folder: '',
  updatedAt: 0,
  ...patch,
});

describe('Bilder aus dem ZIP', () => {
  const read = () =>
    readTextFiles([
      zip('Welt.zip', {
        'Welt/Orte/Burg.md':
          '![[Karte 1.PNG|300]] ![Tor|200](../Bilder/tor%20alt.jpg) ![[fehlt.png]] ![x](https://e.org/karte%201.png)',
        'Welt/Post/Brief.md': '![[siegel.webp|Das Siegel]] %%![[geheim.png]]%% ![a](bild:fremd)',
        'Welt/Karte 1.png': 'k',
        'Welt/Bilder/tor alt.jpg': 't',
        'Welt/Bilder/siegel.webp': 's',
        'Welt/Bilder/geheim.png': 'g',
        'Welt/plan.canvas': '{}',
      }),
    ]);

  it('findet sie neben der Datei, per Pfad und am Namen', async () => {
    const { files, images, ignored } = await read();
    const keyOf = (path: string) => images.find((i) => i.path === path)!.key;
    expect(ignored).toBe(1);
    const [burg, brief] = prepareTexts(files, images);
    expect(burg!.convert(false).body).toBe(
      `![Karte 1](bild:${keyOf('Karte 1.png')}) ![Tor](bild:${keyOf('Bilder/tor alt.jpg')}) (fehlt.png) (x)`,
    );
    // Im Kommentar eines Handouts Verstecktes wird gar nicht erst hochgeladen.
    const body = brief!.convert(true).body;
    expect(body).toBe(`![Das Siegel](bild:${keyOf('Bilder/siegel.webp')})  (a)`);
    expect(usedImages([{ target: 'handout', title: 'B', folder: '', body }])).toEqual([
      keyOf('Bilder/siegel.webp'),
    ]);
    const file = images.find((i) => i.path === 'Bilder/tor alt.jpg')!.load();
    expect([file.name, file.type, await file.text()]).toEqual(['tor alt.jpg', 'image/jpeg', 't']);
  });

  it('gilt nur im eigenen ZIP', async () => {
    const { files, images } = await readTextFiles([
      zip('a.zip', { 'a.md': '![[x.png]]' }),
      zip('b.zip', { 'x.png': 'x' }),
    ]);
    expect(prepareTexts(files, images)[0]!.convert(false).body).toBe('(x.png)');
  });

  it('lädt jedes Bild einmal hoch, wartet am Limit und lässt Unlesbares aus', async () => {
    const { images } = await read();
    const done = new Map<string, string | null>();
    const calls: string[] = [];
    let failOnce = true;
    const upload = async (file: File) => {
      calls.push(file.name);
      if (file.name === 'siegel.webp') throw new ApiError(400, 'unlesbar');
      if (failOnce) {
        failOnce = false;
        throw new ApiError(429, 'zu viele');
      }
      if (file.name === 'geheim.png' && calls.length < 6) throw new ApiError(500, 'kaputt');
      return { id: `id-${file.name[0]}` };
    };
    const waits: number[] = [];
    const run = () =>
      uploadImages(
        images,
        done,
        upload,
        () => undefined,
        () => false,
        async (ms) => void waits.push(ms),
      );
    await expect(run()).rejects.toThrow('kaputt');
    await run();
    expect(waits).toHaveLength(1);
    expect(calls).toHaveLength(6);
    const entry = (n: number): TextEntry => ({
      target: 'note',
      title: 'N',
      folder: '',
      body: `![B](bild:${images[n]!.key})`,
    });
    const bodies = withImageIds([entry(0), entry(2)], done).map((e) => e.body);
    expect(bodies).toEqual(['![B](bild:id-K)', 'B']);
  });

  it('hört nach dem Abbrechen auf; ein beschädigtes Bild hält die anderen nicht auf', async () => {
    const image = (key: string, load: () => File) => ({ key, zip: 0, path: key, load });
    const good = image('gut', () => new File(['x'], 'gut.png'));
    const bad = image('kaputt', () => {
      throw new Error('unknown compression');
    });
    const done = new Map<string, string | null>();
    let stop = false;
    const upload = async () => {
      stop = true;
      return { id: 'neu' };
    };
    const list = [bad, good, image('danach', good.load)];
    await uploadImages(
      list,
      done,
      upload,
      () => undefined,
      () => stop,
    );
    expect([...done]).toEqual([
      ['kaputt', null],
      ['gut', 'neu'],
    ]);
  });

  it('gesicherte Notizen nehmen ihre Bilder mit und lassen sich wieder einlesen', async () => {
    const body = '![Tor](bild:eins) ![weg](bild:zwei)';
    const images = new Map([['eins', { path: 'Bilder/Tor (alt) #1.webp', bytes: strToU8('t') }]]);
    const bytes = notesZip([note({ body, folder: 'Orte / Burg' })], images);
    const back = await readTextFiles([new File([bytes], 'n.zip')]);
    expect(back.files[0]!.text).toBe('![Tor](Bilder/Tor%20%28alt%29%20%231.webp) weg\n');
    expect(prepareTexts(back.files, back.images)[0]!.convert(false).body).toBe(
      `![Tor](bild:${back.images[0]!.key}) weg`,
    );
  });
});

describe('Umwandeln', () => {
  it.each([
    ['[[Orte/Alte Gruft#Keller|die Gruft]]', '[[Alte Gruft|die Gruft]]'],
    ['[[Alte Gruft.md]]', '[[Alte Gruft]]'],
    ['| [[Gruft\\|dort]] |', '| [[Gruft|dort]] |'],
    ['![[Gruft]]', '[[Gruft]]'],
    ['![[karte.png|300]]', '(karte.png)'],
    ['[[#Keller]]', 'Keller'],
    ['[[2W6+3|Hieb]] Schaden', '[[2W6+3|Hieb]] Schaden'],
    ['[die Gruft](Orte/Alte%20Gruft.md)', '[[Alte Gruft|die Gruft]]'],
    ['[Karte](https://example.org/a)', 'Karte (https://example.org/a)'],
    ['[Knopf](javascript:alert)', 'Knopf'],
    ['![Wappen](bilder/w.png)', '(Wappen)'],
    ['##### Tief', '### Tief'],
    ['> [!info]- Am Tor', '> **Am Tor**'],
    ['- [ ] offen\n- [x] fertig', '- ☐ offen\n- ☑ fertig'],
    ['+ Punkt', '- Punkt'],
    ['==wichtig== ^abc-1', '**wichtig**'],
    ['a == b und c == d', 'a == b und c == d'],
    ['x==y und z==w', 'x==y und z==w'],
    ['Wirf `1d20+3` oder `dice: 2W6`', 'Wirf [[1d20+3]] oder [[2W6]]'],
    ['Wort `Losung` sagen', 'Wort Losung sagen'],
    ['```\nTafel\n```', '```\nTafel\n```'],
    ['# Titel\nText', 'Text'],
    ['# Anderes\nText', '# Anderes\nText'],
    ['Preis 50 %, 3 > 2', 'Preis 50 %, 3 > 2'],
  ])('%j → %j', (from, to) => {
    expect(convert(from)).toBe(to);
  });

  it('Verweise auf umbenannte Dateien zeigen auf den Titel', () => {
    expect(convert('[[gruft-1]] und [[gruft-1|sie]]', [['gruft-1', 'Alte Gruft']])).toBe(
      '[[Alte Gruft]] und [[Alte Gruft|sie]]',
    );
  });

  it('trennt den Kopf ab, eine Trennlinie nicht', () => {
    expect(splitHead('---\ntitle: "Graf \\"O\\""\nvolk: Elf\ntags:\n  - nsc\n---\n\nText')).toEqual(
      { title: 'Graf "O"', facts: '- **volk:** Elf', body: 'Text' },
    );
    for (const rule of ['---\nEin Satz\n---\nText', '---\n# Kapitel\n- Wache\n---\nText'])
      expect(splitHead(rule)).toEqual({ title: '', facts: '', body: rule });
  });

  it('behält mehrzeilige und unverstandene Angaben im Kopf', () => {
    const { facts, body } = splitHead(
      '---\nSL (geheim): Mörder\nfreunde: [Ada, Bo]\nberuf:\n  - Schmied\n  - Wirt\ntext: |\n  Eins\n  zwei\n!seltsam\n---\nRest',
    );
    expect(facts.split('\n')).toEqual([
      '- **SL (geheim):** Mörder',
      '- **freunde:** Ada, Bo',
      '- **beruf:** Schmied, Wirt',
      '- **text:** Eins zwei',
      '- !seltsam',
    ]);
    expect(body).toBe('Rest');
  });

  it('findet Dateien, deren Name selbst # enthält', () => {
    expect(convert('[[Raum #3]] [[Turm#3]]', [['raum #3', 'Raum #3']])).toBe(
      '[[Raum #3]] [[Turm]]',
    );
  });

  it('entfernt Kommentare, auch offene bis zum Ende', () => {
    expect(removeComments('a %%geheim%% b <!-- auch --> c')).toEqual({
      text: 'a  b  c',
      cut: false,
    });
    expect(removeComments('a %%geheim')).toEqual({ text: 'a ', cut: true });
  });

  it('bleibt bei bösartigen Texten schnell', () => {
    const n = 200_000;
    const start = performance.now();
    for (const s of ['[', '![', '[[', '> ', '==', '<!--', '%%', '- [ ', '[a](', ' ^', '\n', '# '])
      removeComments(convert(s.repeat(n)));
    splitHead(`---\na:${' '.repeat(n)}\u2028x\n---`);
    expect(performance.now() - start).toBeLessThan(5000);
  });

  it('teilt lange Texte an Absätzen, ohne etwas zu verlieren', () => {
    const parts = splitBody(`${'a'.repeat(60)}\n\n${'b'.repeat(60)}`, 100);
    expect(parts).toEqual(['a'.repeat(60), 'b'.repeat(60)]);
    expect(splitBody('😀'.repeat(6), 5).join('')).toBe('😀'.repeat(6));
    expect(splitBody('', 5)).toEqual(['']);
  });
});

describe('Dateien lesen', () => {
  it('nimmt aus dem ZIP nur Texte, ohne Verwaltung und umhüllenden Ordner', async () => {
    const read = await readTextFiles([
      zip('Welt (1).zip', {
        'Welt/NSC/Orlok.md': 'Blass',
        'Welt/Start.md': 'Los',
        'Welt/.obsidian/app.md': 'x',
        'Welt/karte.png': 'x',
      }),
    ]);
    expect(read.files.map((f) => [f.dirs, f.name])).toEqual([
      [[], 'Start'],
      [['NSC'], 'Orlok'],
    ]);
    expect(read).toMatchObject({ ignored: 0, problems: [] });
    expect(read.images).toHaveLength(1);
  });

  it('meldet, was nicht geht, und liest den Rest', async () => {
    const read = await readTextFiles([
      new File(['kein zip'], 'a.zip'),
      new File(['a\0b'], 'b.md'),
      new File(['x'.repeat(1024 * 1024 + 1)], 'c.md'),
      zip('d.zip', { 'gross.md': 'x'.repeat(1024 * 1024 + 1) }),
      new File(['gut'], 'e.md'),
    ]);
    expect(read.problems.map((p) => p.problem).sort()).toEqual([
      'textBinary',
      'textTooBig',
      'textTooBig',
      'zipBroken',
    ]);
    expect(read.files.map((f) => f.name)).toEqual(['e']);
  });

  it('liest Umlaute in ZIPs ohne UTF-8-Marke', () => {
    const bytes = Array.from(strToU8('Schauplätze/Müller.md'));
    expect(zipPath(String.fromCharCode(...bytes))).toBe('Schauplätze/Müller.md');
    expect(zipPath('Schauplätze/Müller.md')).toBe('Schauplätze/Müller.md');
  });

  it('zählt ungepackt Abgelegtes nach seiner wahren Größe', async () => {
    const bytes = zipSync({ 'a.md': strToU8('x'.repeat(1024 * 1024 + 1)) }, { level: 0 });
    // Ursprungsgröße im Verzeichnis auf 1 fälschen (Eintrag beginnt mit PK\x01\x02, Größe ab 24).
    const at = bytes.findIndex(
      (_, i) => bytes[i] === 0x50 && bytes[i + 1] === 0x4b && bytes[i + 2] === 1,
    );
    bytes.set([1, 0, 0, 0], at + 24);
    const read = await readTextFiles([new File([new Uint8Array(bytes)], 'a.zip')]);
    expect(read).toMatchObject({ files: [], problems: [{ problem: 'textTooBig' }] });
  });

  it('liest auch alte Windows-Texte', () => {
    expect(decodeText(new Uint8Array([0x4d, 0xfc, 0x68, 0x6c, 0x65, 13, 10]))).toBe('Mühle\n');
  });
});

describe('Einträge bauen', () => {
  const file = (name: string, text: string, dirs: string[] = []) => ({
    id: [...dirs, name].join('/'),
    dirs,
    name,
    text,
  });

  it('rät das Ziel aus dem Ordner', () => {
    expect(guessTarget(['Welt', 'Wichtige NSCs'])).toBe('person');
    expect(guessTarget(['Orte', 'Kapitel 1'])).toBe('place');
    expect(guessTarget(['Handouts'])).toBe('handout');
    expect(guessTarget(['Torte'])).toBe('note');
  });

  it('macht aus verschachtelten Ordnern einen', () => {
    expect(folderOf(['Kapitel 1', 'Orte'])).toBe('Kapitel 1 / Orte');
    expect(folderOf(['x'.repeat(59), 'Orte'])).toBe('Orte');
    expect(folderOf([])).toBe('');
  });

  it('Kommentare und Kopf bleiben der SL, in Handouts fehlen sie', () => {
    const f = file('Brief', '---\nabsender: Orlok\n---\nLieber Freund %%gefälscht%%', ['Post']);
    const build = (target: 'note' | 'handout' | 'person') =>
      buildEntries(prepareTexts([f]), () => target, NOTHING, true).entries[0]!;
    expect(build('handout')).toEqual({
      target: 'handout',
      title: 'Brief',
      folder: 'Post',
      body: 'Lieber Freund',
    });
    expect(build('note').body).toBe('- **absender:** Orlok\n\nLieber Freund %%gefälscht%%');
    expect(build('person').folder).toBe('Post');
  });

  it('meldet Handouts mit Kommentar ohne Ende', () => {
    const texts = prepareTexts([file('Brief', '100%% sicher')]);
    expect(buildEntries(texts, () => 'handout', NOTHING, true).cut).toEqual(['Brief']);
    expect(buildEntries(texts, () => 'note', NOTHING, true).cut).toEqual([]);
  });

  it('lässt Vorhandenes auf Wunsch aus', () => {
    const files = [file('Gruft', 'neu', ['Orte']), file('Gruft', 'neu'), file('Turm', 'neu')];
    const existing: Existing = {
      notes: { n: note({ folder: 'Orte' }) },
      handouts: {},
      lore: { l: { name: 'turm' } },
    };
    const choice = (f: { name: string }) => (f.name === 'Turm' ? 'person' : 'note') as const;
    const some = buildEntries(prepareTexts(files), choice, existing, true);
    expect(some).toMatchObject({ known: 2, entries: [{ title: 'Gruft', folder: '' }] });
    expect(buildEntries(prepareTexts(files), choice, existing, false).entries).toHaveLength(3);
    expect(buildEntries(prepareTexts(files), () => 'skip', existing, true)).toMatchObject({
      entries: [],
      known: 0,
    });
  });

  it('nummeriert die Teile langer Texte', () => {
    const long = file('x'.repeat(130), 'a'.repeat(TEXT_BODY_MAX + 1));
    const { entries } = buildEntries(prepareTexts([long]), () => 'note', NOTHING, true);
    expect(entries.map((e) => e.title)).toEqual(['x'.repeat(120), `${'x'.repeat(116)} (2)`]);
  });

  it('kennt die Grenzen des Servers', () => {
    const e: TextEntry = { target: 'note', title: 'a', folder: '', body: 'ä'.repeat(20_000) };
    expect(importLimit([e])).toBeNull();
    expect(importLimit(Array.from({ length: 200 }, () => e))).toBe('size');
    expect(importLimit(Array.from({ length: TEXT_IMPORT_MAX + 1 }, () => e))).toBe('count');
  });
});

describe('Notizen als Markdown', () => {
  const notes = [
    note({
      id: 'a',
      title: 'Gruft',
      folder: 'Kapitel 1 / Orte',
      body: '# Keller\n[[Turm: oben]] [[Tag/Nacht #2]]',
    }),
    note({ id: 'b', title: 'Gruft', folder: 'Kapitel 1 / Orte', body: 'Zweite' }),
    note({ id: 'c', title: 'Turm: oben', body: 'Hoch' }),
    note({ id: 'd', title: '../../etc', folder: '..', body: '' }),
    note({ id: 'e', title: 'CON', body: '' }),
    note({ id: 'f', title: 'Tag/Nacht #2', body: '' }),
  ];

  it('schreibt sichere, eindeutige Pfade', () => {
    const paths = Object.keys(notesAsMarkdown(notes));
    expect(new Set(paths.map((p) => p.toLowerCase())).size).toBe(notes.length);
    expect(paths).toContain('Kapitel 1/Orte/Gruft.md');
    expect(paths).toContain('CON_.md');
    for (const p of paths) for (const part of p.split('/')) expect(part).not.toMatch(/^\.|[:\\]/);
  });

  it('kommt beim Einlesen gleich wieder heraus', async () => {
    const keep = notes.filter((n) => n.id !== 'd');
    const read = await readTextFiles([new File([notesZip(keep)], 'Sicherung.zip')]);
    const { entries } = buildEntries(prepareTexts(read.files), () => 'note', NOTHING, true);
    const plain = (list: readonly { title: string; folder: string; body: string }[]) =>
      list.map(({ title, folder, body }) => `${folder}|${title}|${body}`).sort();
    expect(plain(entries)).toEqual(plain(keep));
  });
});
