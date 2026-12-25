import { PROP_NEW_CELLS, type Asset, type GridPlacement } from '@vtt/shared';
import { PLAYER_COLORS } from '@vtt/shared/constants';
import { create } from 'zustand';
import { t } from '../i18n';
import { createMapScene, importUvtt, uploadAsset } from './api';
import { suggestGrid } from './mapScan/tool';
import { send } from './socket';
import { useGame } from './store';
import { byFileName, gridFromName, readMapName, tableFileKind } from './tableFiles';
import { freeTokenSpot } from './tokenPlacement';

type Point = { x: number; y: number };

/** Was aus Bildern wird, die auf einer offenen Szene landen. */
export type DropUse = 'scene' | 'map' | 'token' | 'prop' | 'handout';

interface FileDropState {
  /** Bilder, bei denen die SL noch wählt; `at` = Ablagestelle auf der Karte. */
  asking: { files: File[]; at: Point | null; sceneId: string } | null;
  /** Läuft gerade: wie viele Dateien sind durch. */
  progress: { done: number; total: number } | null;
  /** Dateien, aus denen nichts wurde. */
  failed: { name: string; reason: string }[];
  /** Szenen im Fenster „Szene einrichten“, der Reihe nach. */
  setup: string[];
  /** Markdown-Dateien und ZIPs, bei denen die SL noch wählt, was daraus wird. */
  texts: File[];
}

export const useFileDrop = create<FileDropState>(() => ({
  asking: null,
  progress: null,
  failed: [],
  setup: [],
  texts: [],
}));

export const cancelDrop = (): void => useFileDrop.setState({ asking: null });
export const clearFailed = (): void => useFileDrop.setState({ failed: [] });
export const closeTexts = (): void => useFileDrop.setState({ texts: [] });
export const closeSetup = (): void => useFileDrop.setState({ setup: [] });

/** Fenster „Szene einrichten“ öffnen; die Karte dahinter zeigt dieselbe Szene. */
export function openSetup(sceneIds: string[]): void {
  if (!sceneIds.length) return;
  useGame.getState().setMapTool('pan');
  useFileDrop.setState({ setup: sceneIds });
}

/** Noch an dem Tisch, für den die Dateien gedacht waren? Sonst nichts mehr anlegen oder öffnen. */
const atTable = (adventureId: string): boolean => useGame.getState().adventure?.id === adventureId;

/** Dateien nacheinander verarbeiten; eine kaputte hält die übrigen nicht auf. */
async function eachFile(
  adventureId: string,
  files: readonly File[],
  handle: (file: File) => Promise<void>,
): Promise<void> {
  if (!files.length) return;
  try {
    for (const [done, file] of files.entries()) {
      useFileDrop.setState({ progress: { done, total: files.length } });
      if (!atTable(adventureId)) return;
      try {
        await handle(file);
      } catch (e) {
        if (!atTable(adventureId)) return;
        const reason = (e as Error).message;
        useFileDrop.setState((s) => ({ failed: [...s.failed, { name: file.name, reason }] }));
      }
    }
  } finally {
    useFileDrop.setState({ progress: null });
  }
}

/** Raster aus dem Dateinamen, sonst aus dem Bild; null = nichts gefunden. */
async function gridOf(fileName: string, asset: Asset): Promise<GridPlacement | null> {
  const { width, height } = asset;
  if (!width || !height) return null;
  const named = gridFromName(readMapName(fileName), { width, height });
  if (named) return named;
  return suggestGrid({ mapAssetId: asset.id, mapWidth: width, mapHeight: height }).catch((e) => {
    // Ohne Vorschlag entsteht die Szene trotzdem, das Raster stellt die SL im Fenster ein.
    console.error('grid suggestion failed', e);
    return null;
  });
}

/** Jede Kartendatei wird eine Szene, danach öffnet sich das Fenster zum Einrichten. */
async function addScenes(adventureId: string, files: readonly File[]): Promise<void> {
  const created: string[] = [];
  await eachFile(adventureId, files, async (file) => {
    if (tableFileKind(file) === 'uvtt') {
      created.push((await importUvtt(adventureId, file)).sceneId);
      return;
    }
    const asset = await uploadAsset(adventureId, file);
    if (!atTable(adventureId)) return;
    const grid = await gridOf(file.name, asset);
    if (!atTable(adventureId)) return;
    const name = readMapName(file.name).name || t('map');
    created.push(await createMapScene(adventureId, { name, mapAssetId: asset.id, ...grid }));
  });
  if (!created.length || !atTable(adventureId)) return;
  useGame.getState().setViewScene(created[0]!);
  openSetup(created);
}

/** Leere Szene bekommt ihr Kartenbild. */
async function setMap(adventureId: string, files: readonly File[], sceneId: string): Promise<void> {
  await eachFile(adventureId, files.slice(0, 1), async (file) => {
    const asset = await uploadAsset(adventureId, file);
    if (!atTable(adventureId)) return;
    // Ohne Karte ist das Bild nur Hintergrund.
    if (useGame.getState().scenes[sceneId]?.zones) {
      send({ type: 'scene.update', id: sceneId, mapAssetId: asset.id });
      return;
    }
    const grid = await gridOf(file.name, asset);
    if (!atTable(adventureId)) return;
    if (send({ type: 'scene.update', id: sceneId, mapAssetId: asset.id, ...grid }))
      openSetup([sceneId]);
  });
}

async function addTokens(
  adventureId: string,
  files: readonly File[],
  at: Point,
  sceneId: string,
  hidden: boolean,
) {
  const placed: Point[] = [];
  await eachFile(adventureId, files, async (file) => {
    const asset = await uploadAsset(adventureId, file);
    if (!atTable(adventureId)) return;
    const { scenes, tokens } = useGame.getState();
    const scene = scenes[sceneId];
    if (!scene) return;
    const taken = Object.values(tokens).filter((tk) => tk.sceneId === sceneId);
    const spot = freeTokenSpot(at, [...taken, ...placed], scene);
    placed.push(spot);
    send({
      type: 'token.create',
      sceneId,
      name: readMapName(file.name).name,
      assetId: asset.id,
      color: PLAYER_COLORS[2]!,
      x: Math.round(spot.x),
      y: Math.round(spot.y),
      size: 1,
      hidden,
      ownerPlayerId: null,
    });
  });
}

async function addProps(
  adventureId: string,
  files: readonly File[],
  at: Point,
  sceneId: string,
  hidden: boolean,
) {
  let n = 0;
  await eachFile(adventureId, files, async (file) => {
    const asset = await uploadAsset(adventureId, file);
    if (!atTable(adventureId)) return;
    const scene = useGame.getState().scenes[sceneId];
    if (!scene) return;
    // Mehrere nebeneinander statt übereinander.
    const x = at.x + n++ * PROP_NEW_CELLS * scene.gridSize;
    send({ type: 'prop.add', sceneId, assetId: asset.id, x, y: at.y, visible: !hidden });
  });
}

/** Handouts sieht zunächst nur die SL; Freigeben geht im Reiter, der sich danach öffnet. */
async function addHandouts(adventureId: string, files: readonly File[]): Promise<void> {
  let sent = false;
  await eachFile(adventureId, files, async (file) => {
    const asset = await uploadAsset(adventureId, file);
    if (!atTable(adventureId)) return;
    const title = readMapName(file.name).name || t('tabHandouts');
    sent = send({ type: 'handout.create', title, body: '', assetId: asset.id }) || sent;
  });
  if (sent && atTable(adventureId)) useGame.getState().setSidebarTab('handouts');
}

/** Dateien vom Tisch oder aus der Auswahl annehmen; `sceneId`: offene Szene, bei Bildern erst fragen, was daraus wird. */
export async function acceptFiles(
  list: Iterable<File>,
  { sceneId, at }: { sceneId: string | null; at: Point | null },
): Promise<void> {
  const adventureId = useGame.getState().adventure?.id;
  if (!adventureId || useFileDrop.getState().progress) return;
  const files = [...list].sort(byFileName);
  const of = (kind: ReturnType<typeof tableFileKind>) =>
    files.filter((f) => tableFileKind(f) === kind);
  useFileDrop.setState({
    failed: of('other').map((f) => ({ name: f.name, reason: t('fileDropUnknown') })),
  });
  const texts = of('text');
  if (texts.length) useFileDrop.setState({ texts });
  const images = of('image');
  await addHandouts(adventureId, of('pdf'));
  if (!sceneId || !images.length)
    return addScenes(adventureId, [...of('uvtt'), ...images].sort(byFileName));
  if (!atTable(adventureId)) return;
  // Erst fragen: Das Fenster zum Einrichten der UVTT-Karten kommt danach.
  useFileDrop.setState({
    asking: { files: [...of('uvtt'), ...images].sort(byFileName), at, sceneId },
  });
}

/** Antwort auf die Frage; UVTT-Dateien werden immer Szenen. */
export async function applyDrop(use: DropUse, hidden: boolean): Promise<void> {
  const { asking } = useFileDrop.getState();
  const { adventure, scenes } = useGame.getState();
  const adventureId = adventure?.id;
  cancelDrop();
  if (!asking || !adventureId) return;
  const scene = scenes[asking.sceneId];
  if (use === 'scene' || !scene) return addScenes(adventureId, asking.files);
  const images = asking.files.filter((f) => tableFileKind(f) === 'image');
  const at = asking.at ?? { x: scene.mapWidth / 2, y: scene.mapHeight / 2 };
  if (use === 'map') await setMap(adventureId, images, scene.id);
  else if (use === 'token') await addTokens(adventureId, images, at, scene.id, hidden);
  else if (use === 'prop') await addProps(adventureId, images, at, scene.id, hidden);
  else await addHandouts(adventureId, images);
  await addScenes(
    adventureId,
    asking.files.filter((f) => tableFileKind(f) === 'uvtt'),
  );
}
