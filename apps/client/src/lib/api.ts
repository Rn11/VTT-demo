import {
  localizeError,
  PDF_MIME,
  type Asset,
  type GridPlacement,
  type TextEntry,
  type LibraryEntry,
  type MaterialResult,
  type SameNameChoice,
} from '@vtt/shared';
import { lang, t } from '../i18n';
import { useGame } from './store';
import { parseServer } from './unknownName';
import { videoPoster } from './videoPoster';

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

async function request<T>(method: string, url: string, body?: unknown): Promise<T> {
  const init: RequestInit = { method, credentials: 'same-origin', headers: {} };
  if (body instanceof FormData) init.body = body;
  else if (body !== undefined) {
    init.body = JSON.stringify(body);
    (init.headers as Record<string, string>)['content-type'] = 'application/json';
  }
  const res = await fetch(url, init);
  const data = res.headers.get('content-type')?.includes('json')
    ? parseServer(await res.text())
    : null;
  if (!res.ok)
    throw new ApiError(
      res.status,
      data && typeof data === 'object' && ('code' in data || 'error' in data)
        ? localizeError({ ...data, message: (data as { error?: string }).error }, lang)
        : `${t('error')} ${res.status}`,
    );
  return data as T;
}

export const api = {
  get: <T>(url: string) => request<T>('GET', url),
  post: <T>(url: string, body: unknown = {}) => request<T>('POST', url, body),
  patch: <T>(url: string, body: unknown) => request<T>('PATCH', url, body),
  del: <T>(url: string) => request<T>('DELETE', url),
};

export interface Gm {
  id: string;
  name: string;
}

export interface AdventureSummary {
  id: string;
  name: string;
  inviteToken: string;
}

/** Abfrageteil an eine Adresse hängen, die schon einen haben kann. */
export function withQuery(url: string, params: URLSearchParams): string {
  const query = params.toString();
  return query ? `${url}${url.includes('?') ? '&' : '?'}${query}` : url;
}

/** Spieleransicht der SL: Server soll auch hier wie für diesen Spieler filtern (`as`). */
export function asViewer(url: string): string {
  const as = useGame.getState().me?.preview;
  return as ? withQuery(url, new URLSearchParams({ as })) : url;
}

export const assetUrl = (id: string, thumb = false) =>
  asViewer(`/api/assets/${id}${thumb ? '?thumb=1' : ''}`);

/** Ausschnitt des Stockwerks darunter; `key` wechselt mit dem Inhalt. */
export const belowUrl = (sceneId: string, key: string) =>
  withQuery(asViewer(`/api/scenes/${sceneId}/below`), new URLSearchParams({ v: key }));

/** Bewegte Fassung eines animierten Bilds oder Videos. */
export const animationUrl = (id: string) =>
  withQuery(assetUrl(id), new URLSearchParams({ anim: '1' }));

/** Bild einer PDF-Seite (Bühne). */
export const pdfPageUrl = (id: string, page: number) =>
  withQuery(assetUrl(id), new URLSearchParams({ page: String(page) }));

/** Unter dieser Adresse erreicht nur der eigene Rechner den Tisch. */
export const isLocalHost = (hostname: string): boolean =>
  /^(localhost|127(\.\d+){3}|\[::1\])$/.test(hostname);

export const inviteUrl = (token: string) => `${location.origin}/join/${token}`;

export async function uploadAsset(adventureId: string, file: File): Promise<Asset> {
  const form = new FormData();
  // Manche Systeme kennen den Dateityp nicht und melden ihn leer.
  const pdf = file.type === PDF_MIME || /\.pdf$/i.test(file.name);
  form.append('file', pdf ? new Blob([file], { type: PDF_MIME }) : file, file.name);
  if (pdf) form.append('poster', await (await import('./pdf')).pdfCover(file), 'poster.webp');
  if (file.type.startsWith('video/')) form.append('poster', await videoPoster(file), 'poster.png');
  const r = await api.post<{ asset: Asset }>(`/api/adventures/${adventureId}/assets`, form);
  return r.asset;
}

const portraitPath = (adventureId: string, characterId: string) =>
  `/api/adventures/${adventureId}/characters/${characterId}/portrait`;

/** Eigenes Porträt eines Charakters (Besitzer oder SL). */
export async function uploadPortrait(
  adventureId: string,
  characterId: string,
  file: File,
): Promise<void> {
  const form = new FormData();
  form.append('file', file, file.name);
  await api.post(portraitPath(adventureId, characterId), form);
}

export async function deletePortrait(adventureId: string, characterId: string): Promise<void> {
  await api.del(portraitPath(adventureId, characterId));
}

/** Adresse der Charakterdatei (Besitzer oder SL). */
export const characterFileUrl = (adventureId: string, characterId: string) =>
  asViewer(`/api/adventures/${adventureId}/characters/${characterId}/export`);

/** Charakterdatei als neuen NSC einlesen (nur SL); liefert die ID des Bogens. */
export async function importCharacterFile(adventureId: string, file: File): Promise<string> {
  const form = new FormData();
  form.append('file', file, file.name);
  const r = await api.post<{ id: string }>(
    `/api/adventures/${adventureId}/characters/import`,
    form,
  );
  return r.id;
}

/** Eigenes Material: Einträge der anderen eigenen Abenteuer (nur Besitzer). */
export async function libraryEntries(adventureId: string): Promise<LibraryEntry[]> {
  const url = `/api/adventures/${adventureId}/library-compendium`;
  return (await api.get<{ entries: LibraryEntry[] }>(url)).entries;
}

export const takeLibraryEntries = (
  adventureId: string,
  ids: readonly string[],
  onSame?: SameNameChoice,
): Promise<MaterialResult> =>
  api.post(`/api/adventures/${adventureId}/library-compendium`, { ids, onSame });

/** Alle eigenen Einträge samt Bildern als Datei (nur SL). */
export const materialFileUrl = (adventureId: string) =>
  `/api/adventures/${adventureId}/compendium/export`;

export function importMaterialFile(
  adventureId: string,
  file: File,
  onSame?: SameNameChoice,
): Promise<MaterialResult> {
  const form = new FormData();
  form.append('file', file, file.name);
  const url = `/api/adventures/${adventureId}/compendium/import`;
  return api.post(onSame ? withQuery(url, new URLSearchParams({ onSame })) : url, form);
}

/** Seite einer PDF als Bild hinterlegen, bevor sie auf die Bühne kommt (nur SL). */
export async function uploadPdfPage(
  adventureId: string,
  assetId: string,
  page: number,
  image: Blob,
): Promise<void> {
  const form = new FormData();
  form.append('file', image, 'page.webp');
  await request('PUT', `/api/adventures/${adventureId}/assets/${assetId}/pages/${page}`, form);
}

export interface UvttImportResult {
  sceneId: string;
  walls: number;
  doors: number;
  lights: number;
}

/** Universal-VTT-Karte (.dd2vtt/.uvtt) als neue Szene importieren (nur SL). */
export async function importUvtt(adventureId: string, file: File): Promise<UvttImportResult> {
  const form = new FormData();
  form.append('file', file, file.name);
  return api.post<UvttImportResult>(`/api/adventures/${adventureId}/uvtt`, form);
}

/** Hochgeladenes Kartenbild als neue Szene (nur SL); Spieler sehen sie erst nach „Den Spielern zeigen“. */
export async function createMapScene(
  adventureId: string,
  body: { name: string; mapAssetId: string } & Partial<GridPlacement>,
): Promise<string> {
  const r = await api.post<{ sceneId: string }>(`/api/adventures/${adventureId}/scenes`, body);
  return r.sceneId;
}

/** Eingelesene Texte anlegen (nur SL); alles beginnt verdeckt. */
export async function importTexts(adventureId: string, entries: TextEntry[]): Promise<void> {
  await api.post(`/api/adventures/${adventureId}/texts`, { entries });
}

export async function copyText(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    // Fallback für unsichere Kontexte (http ohne localhost)
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
  }
}
