import fs from 'node:fs';
import path from 'node:path';
import type { IncomingMessage } from 'node:http';
import Fastify, { type FastifyReply, type FastifyRequest } from 'fastify';
import cookie from '@fastify/cookie';
import multipart from '@fastify/multipart';
import fastifyStatic from '@fastify/static';
import { WebSocketServer, type WebSocket } from 'ws';
import { RETURN_MS, returnCookie } from './seatReturns';
import { z } from 'zod';
import {
  ANIMATION_MIMES,
  animationFormat,
  CodedError,
  PLAYER_COLORS,
  PORTRAITS,
  PORTRAIT_MAX_BYTES,
  isDarkBurned,
  type DarkView,
  type Explored,
  type ErrorCode,
  type ErrorParams,
  clientMessage,
  isAnonymous,
  removeAudioAsset,
  type LibraryAsset,
  type Scene,
  type Message,
  type Character,
  type Snapshot,
  removeSceneAudioAsset,
  PDF_MIME,
  pdfPage,
  assetUpdateSchema,
  cleanupSchema,
  retagSchema,
  type StorageTotals,
  type RefreshPreview,
  registerTemplates,
  GRID_SIZE_MAX,
  GRID_SIZE_MIN,
  gridOffset,
  DEFAULT_EDITION,
  EDITIONS,
  TEXT_IMPORT_BYTES,
  textImportSchema,
  libraryCompendiumSchema,
  sameNameSchema,
} from '@vtt/shared';

/** Höchstzahl der Einträge, die die Bibliothek auf einmal liefert. */
const LIBRARY_LIMIT = 500;
/** UVTT-Dateien dürfen so viel größer sein als ein Bild (Base64 + Wände). */
const UVTT_BASE64_FACTOR = 1.4;
/** Höchstzahl Spieler pro Abenteuer (gegen massenhaftes Beitreten über den Einladungslink). */
const MAX_PLAYERS = 50;
import type { Config } from './config';
import { newId, openDb, type Db } from './db';
import {
  GM_COOKIE,
  createGm,
  purgeSessions,
  changePassword,
  createSession,
  deleteSession,
  endSessions,
  gmCount,
  gmFromSession,
  loginGm,
  parseCookies,
  playerCookie,
  PLAYER_COOKIE_PREFIX,
  playerFromToken,
  type Gm,
} from './auth';
import {
  getAdventure,
  toPlayer,
  getAssetRow,
  getOne,
  toAdventure,
  toAdventureRow,
  toAssetRow,
  toCharacter,
  toEncounter,
  toScene,
  toToken,
  toMessage,
  uniquePlayerName,
  type AdventureRow,
  editionOf,
} from './repo';
import {
  CO_GM_COOKIE_PREFIX,
  MAX_CO_GMS,
  coGmCookie,
  coGmFromToken,
  coGmInvite,
  inviteCoGm,
  listCoGms,
  redeemCoGm,
  removeCoGm,
} from './coGm';
import { loadExplored } from './explored';
import { belowImage } from './below';
import { foggedMap, resizedImage } from './fogmap';
import { Rooms, viewerKey, type Conn } from './rooms';
import { ActionError, handleAction, serverCtx } from './actions';
import { exportMaterial, importMaterial, listLibraryEntries, takeLibraryEntries } from './material';
import { listLibraryPrefabs, takePrefab } from './prefabLibrary';
import { clearHistory, sendHistory } from './history';
import {
  animationFile,
  assetPath,
  isVideoMime,
  copyAsset,
  deleteAsset,
  publicAsset,
  removeAdventureFiles,
  storeAsset,
  uploadsDir,
} from './assets';
import { pdfAnswer, savePdfPage } from './pdf';
import { isTextImage } from './textImages';
import { REFRESH_MAX, applyRefresh, previewRefresh } from './refresh';
import { adventureSize, cleanupAssets, retagAssets, storageReport } from './storage';
import { copyAdventure } from './adventureCopy';
import { syncAllOwnRules } from './ownRules';
import { registerStoredTemplates } from './sheetTemplates';
import { CHARACTER_FILE_MAX_BYTES, characterFile, importCharacter } from './characterFile';
import { exportAdventure, importAdventure } from './exporter';
import { createSampleContent, ensurePortrait } from './samples';
import { STARTER_KEYS, createStarterAdventure } from './starter';
import { removePortrait, storePortrait } from './portrait';
import { buildScene, sceneLayout } from './mapbuild';
import { importUvttScene } from './uvtt';
import { importTexts } from './textImport';
import { insertMapScene } from './mapScene';
import { mapLayoutSchema } from '@vtt/shared/mapgen';
import { adventureStats } from './stats';
import { eyesOf, visibleMessage, type Viewer } from './visibility';
import { loadRefNames, refFilter } from './refs';
import { playerDarkView } from './sight';

/** Höchstens so viele Einträge im Protokoll-Export. */
const LOG_EXPORT_MAX = 20_000;
import { scheduleBackups } from './backup';
import { registerBackupRoutes } from './backupRoutes';
import { FullBackups } from './fullBackup';
import { TORCH_SWEEP_MS, sweepTorches } from './torches';
import { debugState, processInfo } from './debug';
import {
  ActionBudget,
  RateLimiter,
  TooManyRequests,
  clientKey,
  enforce,
  registerSecurityHeaders,
} from './security';
import { endAbsences, owns, standsForField } from './standIn';

class HttpError extends CodedError {
  constructor(
    public status: number,
    code: ErrorCode,
    params?: ErrorParams,
  ) {
    super(code, params);
  }
}

/** Fehler-Antwort: deutscher Text + Code für die Übersetzung im Client. */
const errorBody = (err: CodedError) => ({ error: err.message, code: err.code, params: err.params });
const codedBody = (code: ErrorCode) => errorBody(new CodedError(code));
const wsError = (err: CodedError) =>
  ({ type: 'error', message: err.message, code: err.code, params: err.params }) as const;

function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  const r = schema.safeParse(value);
  if (!r.success) throw new HttpError(400, 'invalidInput');
  return r.data;
}

const nameSchema = z.string().trim().min(1).max(40);
const credentials = z.object({ name: nameSchema, password: z.string().min(8).max(200) });
const passwordChange = z.object({
  current: z.string().min(1).max(200),
  next: credentials.shape.password,
});
const loginSchema = z.object({ name: nameSchema, password: z.string().min(1).max(200) });
const idParam = z.object({ id: z.string().min(1).max(64) });
/** `?max=` für verkleinerte Karten: nur Zweierpotenzen (übliche Texturgrenzen), begrenzt Cache-Varianten. */
const MAX_EDGES = [512, 1024, 2048, 4096, 8192, 16384];
const maxEdgeSchema = z.coerce
  .number()
  .int()
  .refine((n) => MAX_EDGES.includes(n));

/** Token in Adressen (`/join/<token>`, `/rejoin/<code>`, `/cogm/<code>`) für Logs unkenntlich machen. */
export const maskSecrets = (url: string): string =>
  url.replace(/(\/(?:join|rejoin|cogm)\/)[^/?#]+/g, '$1***');

/** Dauer seit `start` in ms, auf 0,1 gerundet. */
const elapsed = (start: number) => Math.round((performance.now() - start) * 10) / 10;

const RETURN_SWEEP_MS = 30_000;
const ABSENCE_SWEEP_MS = 60_000;

const COOKIE_OPTS = {
  httpOnly: true,
  sameSite: 'lax' as const,
  path: '/',
  secure: 'auto' as const,
};
const GM_COOKIE_OPTS = { ...COOKIE_OPTS, maxAge: 60 * 86400 };

/** So oft prüft der Server, ob offene Tische der SL noch angemeldet sind (Passwort per Server-Befehl neu gesetzt). */
const SESSION_CHECK_MS = 5000;

export async function buildApp(config: Config) {
  const db: Db = openDb(config.dataDir, config.backup?.dir);
  const rooms = new Rooms(db);
  registerStoredTemplates(db);
  syncAllOwnRules(db);
  const app = Fastify({
    logger: {
      level: config.logLevel,
      // Einladungs-Token stehen in der Adresse: nie ins Log schreiben.
      serializers: { req: (req) => ({ method: req.method, url: maskSecrets(req.url) }) },
    },
    trustProxy: config.trustProxy,
    bodyLimit: 1024 * 1024,
  });

  registerSecurityHeaders(app, config.production);
  await app.register(cookie);

  // Abgelaufene Sitzungen regelmäßig entfernen.
  purgeSessions(db);
  const sessionSweep = setInterval(() => purgeSessions(db), 60 * 60_000);
  sessionSweep.unref();

  /** Schließt Tische (auch Spieleransichten), deren SL-Sitzung beendet oder abgelaufen ist. */
  const closeStaleTables = () => {
    try {
      rooms.closeAll((c) => c.session !== undefined && !gmFromSession(db, c.session));
    } catch (err) {
      app.log.error({ err }, 'Sitzungen prüfen fehlgeschlagen');
    }
  };
  const sessionCheck = setInterval(closeStaleTables, SESSION_CHECK_MS);
  sessionCheck.unref();

  // Fackeln mit echter Zeit (Shadowdark) brennen ab; nach Standby zählt höchstens ein doppelter Takt.
  let lastSweep = Date.now();
  const torchSweep = setInterval(() => {
    const ms = Math.min(Math.max(0, Date.now() - lastSweep), 2 * TORCH_SWEEP_MS);
    lastSweep = Date.now();
    try {
      sweepTorches(db, rooms, ms / 1000, (id) => serverCtx(db, rooms, id));
    } catch (err) {
      app.log.error({ err }, 'Fackeln abbrennen fehlgeschlagen');
    }
  }, TORCH_SWEEP_MS);
  torchSweep.unref();

  // „Heute nicht dabei“ und Vertretung enden mit dem Abend, auch wenn der Server dazwischen aus war.
  const sweepAbsences = () => {
    try {
      endAbsences(db, rooms, Date.now(), (id) => serverCtx(db, rooms, id));
    } catch (err) {
      app.log.error({ err }, 'Vertretungen beenden fehlgeschlagen');
    }
  };
  sweepAbsences();
  const absenceSweep = setInterval(sweepAbsences, ABSENCE_SWEEP_MS);
  absenceSweep.unref();

  // Abgelaufene Anfragen „Zurück an den Tisch“ auch bei der SL ausblenden.
  const returnSweep = setInterval(() => {
    for (const id of rooms.returns.sweep()) rooms.sendReturns(id);
  }, RETURN_SWEEP_MS);
  returnSweep.unref();

  // Schutz gegen Durchprobieren von Passwörtern und Links.
  const limits = {
    login: new RateLimiter(10, 15 * 60_000),
    loginIp: new RateLimiter(30, 15 * 60_000),
    loginName: new RateLimiter(100, 60 * 60_000),
    join: new RateLimiter(30, 60_000),
    /** Jede Anfrage klingelt bei der SL. */
    returnAsk: new RateLimiter(10, 10 * 60_000),
    /** Nachfragen „schon bestätigt?“ alle paar Sekunden, je Haushalt auch mehrere Geräte. */
    returnCheck: new RateLimiter(240, 60_000),
    upload: new RateLimiter(60, 60_000),
    /** Vernebelte Kartenbilder sind teuer (sharp). */
    fogMap: new RateLimiter(120, 60_000),
    /** Bilder in Texten: Je Abruf prüft der Server, was der Spieler sieht. */
    textImage: new RateLimiter(300, 60_000),
    log: new RateLimiter(10, 60_000),
    stats: new RateLimiter(30, 60_000),
    storage: new RateLimiter(60, 60_000),
    refresh: new RateLimiter(60, 60_000),
    /** Einziger Upload der Spieler, je Teilnehmer. */
    portrait: new RateLimiter(10, 60_000),
    characterFile: new RateLimiter(30, 60_000),
    /** Ganzes Kompendium packen bzw. einlesen: viele Bilder. */
    materialFile: new RateLimiter(10, 60_000),
  };
  await app.register(multipart, { limits: { files: 1, fileSize: config.maxImportBytes } });
  await app.register(fastifyStatic, { root: uploadsDir(config.dataDir), serve: false });

  app.setErrorHandler((err, _req, reply) => {
    if (err instanceof TooManyRequests) {
      reply.header('Retry-After', String(err.retryAfter));
      return reply.status(429).send(errorBody(err));
    }
    if (err instanceof HttpError) return reply.status(err.status).send(errorBody(err));
    if (err instanceof CodedError) return reply.status(400).send(errorBody(err));
    const status = (err as { statusCode?: number }).statusCode;
    if (status === 413 || (err as { code?: string }).code === 'FST_REQ_FILE_TOO_LARGE') {
      return reply.status(413).send(codedBody('fileTooLarge'));
    }
    if (status && status >= 400 && status < 500)
      return reply.status(status).send(codedBody('invalidRequest'));
    app.log.error(err);
    return reply.status(500).send(codedBody('internal'));
  });

  /* ---------- Hilfen ---------- */

  const currentGm = (req: FastifyRequest): Gm | null => gmFromSession(db, req.cookies[GM_COOKIE]);
  const requireGm = (req: FastifyRequest): Gm => currentGm(req) ?? fail(401, 'loginRequired');
  function fail(status: number, code: ErrorCode, params?: ErrorParams): never {
    throw new HttpError(status, code, params);
  }
  /** Abenteuer, das dem angemeldeten Spielleiter gehört. */
  const ownAdventure = (req: FastifyRequest, id: string): AdventureRow => {
    const gm = requireGm(req);
    const adv = getAdventure(db, id);
    if (!adv || adv.gmId !== gm.id) fail(404, 'notFound', { what: 'adventure' });
    return adv;
  };
  /** Abenteuer, das der Anfragende leitet: Besitzer oder zweite Spielleitung. */
  const ledAdventure = (req: FastifyRequest, id: string): AdventureRow => {
    const adv = getAdventure(db, id);
    return adv && coGmFromToken(db, id, req.cookies[coGmCookie(id)]) ? adv : ownAdventure(req, id);
  };
  const summary = (a: AdventureRow) => ({ id: a.id, name: a.name, inviteToken: a.inviteToken });

  /* ---------- Spielleiter-Konten ---------- */

  app.get('/api/health', async () => ({ ok: true }));

  /* ---------- Entwickler-Modus (nur mit VTT_DEBUG) ---------- */

  const debugQuery = z.object({ adventure: z.string().min(1).max(64).optional() });
  app.get('/api/debug/state', async (req) => {
    if (!config.debug) fail(404, 'notFoundGeneric');
    const { adventure } = parse(debugQuery, req.query);
    if (adventure)
      return {
        process: processInfo(),
        adventure: debugState(db, rooms, ownAdventure(req, adventure).id),
      };
    const gm = requireGm(req);
    const rows = db.prepare('SELECT id FROM adventures WHERE gm_id = ?').all(gm.id) as {
      id: string;
    }[];
    return {
      process: processInfo(),
      adventures: rows.map((r) => ({ id: r.id, connections: rooms.connections(r.id).length })),
    };
  });

  /** Tische, an denen dieser Browser als Spieler sitzt (aus den Spieler-Cookies). */
  const playerTables = (cookies: Record<string, string | undefined>) =>
    Object.entries(cookies).flatMap(([key, token]) => {
      if (!key.startsWith(PLAYER_COOKIE_PREFIX)) return [];
      const adv = getAdventure(db, key.slice(PLAYER_COOKIE_PREFIX.length));
      const player = adv && playerFromToken(db, adv.id, token);
      return player ? [{ id: adv.id, name: adv.name, playerName: player.name }] : [];
    });

  /** Tische, die dieser Browser als zweite Spielleitung mitleitet. */
  const coGmTables = (cookies: Record<string, string | undefined>) =>
    Object.entries(cookies).flatMap(([key, token]) => {
      if (!key.startsWith(CO_GM_COOKIE_PREFIX)) return [];
      const adv = getAdventure(db, key.slice(CO_GM_COOKIE_PREFIX.length));
      const co = adv && coGmFromToken(db, adv.id, token);
      return co ? [{ id: adv.id, name: adv.name, playerName: co.name, coGm: true as const }] : [];
    });

  app.get('/api/me', async (req) => {
    const gm = currentGm(req);
    const led = coGmTables(req.cookies);
    const played = playerTables(req.cookies).filter((p) => !led.some((l) => l.id === p.id));
    return { gm, needsSetup: gmCount(db) === 0, tables: [...led, ...played] };
  });

  app.post('/api/setup', async (req, reply) => {
    enforce(limits.login, `setup:${clientKey(req)}`);
    if (gmCount(db) > 0) fail(403, 'setupDone');
    const { name, password } = parse(credentials, req.body);
    const created = await createGm(db, name, password, true);
    const token = created && createSession(db, created.gm.id, created.hash);
    if (!token) fail(403, 'setupDone');
    reply.setCookie(GM_COOKIE, token, GM_COOKIE_OPTS);
    return { gm: created.gm };
  });

  app.post('/api/login', async (req, reply) => {
    const { name, password } = parse(loginSchema, req.body);
    const ipKey = clientKey(req);
    // Pro IP und pro IP+Name: ein Angreifer kann so den Spielleiter nicht für alle aussperren.
    const nameKey = `${ipKey}|${name.toLowerCase()}`;
    // Zusätzlich pro Name ohne IP: bremst auch Angriffe von vielen Adressen aus.
    const nameOnly = `name|${name.toLowerCase()}`;
    enforce(limits.loginIp, ipKey);
    enforce(limits.login, nameKey);
    enforce(limits.loginName, nameOnly);
    const login = await loginGm(db, name, password);
    if (!login) fail(401, 'wrongLogin');
    limits.loginName.clear(nameOnly);
    limits.login.clear(nameKey);
    reply.setCookie(GM_COOKIE, login.token, GM_COOKIE_OPTS);
    return { gm: login.gm };
  });

  app.post('/api/logout', async (req, reply) => {
    const token = req.cookies[GM_COOKIE];
    if (token) deleteSession(db, token);
    reply.clearCookie(GM_COOKIE, { path: '/' });
    return { ok: true };
  });

  app.post('/api/gms', async (req) => {
    requireGm(req);
    const { name, password } = parse(credentials, req.body);
    const exists = db.prepare('SELECT 1 FROM gm_users WHERE name = ?').get(name);
    if (exists) fail(409, 'nameTaken');
    const created = await createGm(db, name, password);
    return { gm: created?.gm };
  });

  // Offene Tische beendeter Sitzungen erst nach der Antwort schließen: Eigene Fenster verbinden sich
  // dann mit dem neuen Cookie wieder, fremde Geräte bekommen keinen Zugang mehr.
  const CLOSE_STALE = { onResponse: async () => closeStaleTables() };

  app.post('/api/password', CLOSE_STALE, async (req, reply) => {
    const gm = requireGm(req);
    const { current, next } = parse(passwordChange, req.body);
    // Je Konto: Wer an ein offenes Gerät kommt, soll das Passwort nicht durchprobieren können.
    const key = `password|${gm.id}`;
    enforce(limits.login, key);
    const token = await changePassword(db, gm.id, current, next);
    if (!token) fail(403, 'wrongPassword');
    limits.login.clear(key);
    reply.setCookie(GM_COOKIE, token, GM_COOKIE_OPTS);
    return { ok: true };
  });

  /** Alle anderen Geräte dieses Kontos abmelden, ohne das Passwort zu ändern. */
  app.post('/api/logout-others', CLOSE_STALE, async (req) => {
    const gm = requireGm(req);
    const ended = endSessions(db, gm.id, req.cookies[GM_COOKIE]);
    // Hat ein fremdes Gerät die Versuche verbraucht, soll der Besitzer jetzt ändern können. Nur dann:
    // Sonst höbe der Aufruf die Bremse beim Durchprobieren auf.
    if (ended > 0) limits.login.clear(`password|${gm.id}`);
    return { ended };
  });

  /* ---------- Sicherungen ---------- */

  const logBackup = (msg: string, err?: unknown) => app.log.error({ err }, msg);
  const dailyBackups = config.backup ? scheduleBackups(db, config.backup, logBackup) : null;
  const backupDir = config.backup?.dir ?? path.join(config.dataDir, 'backups');
  const fullBackups = new FullBackups(db, config.dataDir, backupDir, logBackup);
  registerBackupRoutes(app, {
    ...{ db, daily: dailyBackups, full: fullBackups, passwordLimit: limits.login },
    ...{ requireGm, fail },
  });

  /* ---------- Abenteuer ---------- */

  app.get('/api/adventures', async (req) => {
    const gm = requireGm(req);
    const rows = db
      .prepare('SELECT * FROM adventures WHERE gm_id = ? ORDER BY created_at DESC')
      .all(gm.id) as Record<string, unknown>[];
    return { adventures: rows.map(toAdventureRow).map(summary) };
  });

  app.post('/api/adventures', async (req) => {
    const gm = requireGm(req);
    const body = parse(
      z.object({
        name: z.string().trim().min(1).max(120),
        samples: z.boolean().optional(),
        edition: z.enum(EDITIONS).default(DEFAULT_EDITION),
      }),
      req.body,
    );
    const id = newId();
    db.prepare(
      'INSERT INTO adventures (id, gm_id, name, invite_token, created_at, edition) VALUES (?, ?, ?, ?, ?, ?)',
    ).run(id, gm.id, body.name, newId(18), Date.now(), body.edition);
    if (body.samples) await createSampleContent(db, config.dataDir, id);
    return { adventure: summary(getAdventure(db, id)!) };
  });

  /** Eines der fertigen Einstiegsabenteuer anlegen (Bilder entstehen dabei neu). */
  app.post('/api/adventures/starter', async (req) => {
    const gm = requireGm(req);
    enforce(limits.upload, clientKey(req));
    const { lang, key, edition } = parse(
      z.object({
        lang: z.enum(['de', 'en']),
        key: z.enum(STARTER_KEYS).default('mill'),
        edition: z.enum(EDITIONS).default(DEFAULT_EDITION),
      }),
      req.body,
    );
    const id = await createStarterAdventure(db, config.dataDir, {
      ...{ gmId: gm.id, inviteToken: newId(18), key, lang, edition },
    });
    return { adventure: summary(getAdventure(db, id)!) };
  });

  /** Abenteuer als Vorlage kopieren (ohne Spieler und Protokoll). */
  app.post('/api/adventures/:id/copy', async (req) => {
    const { id } = parse(idParam, req.params);
    const adv = ownAdventure(req, id);
    enforce(limits.upload, clientKey(req));
    const { name } = parse(z.object({ name: z.string().trim().min(1).max(120) }), req.body);
    const copyId = await copyAdventure(db, config.dataDir, {
      sourceId: id,
      gmId: adv.gmId,
      name,
      inviteToken: newId(18),
    });
    return { adventure: summary(getAdventure(db, copyId)!) };
  });

  app.patch('/api/adventures/:id', async (req) => {
    const { id } = parse(idParam, req.params);
    ownAdventure(req, id);
    const { name } = parse(z.object({ name: z.string().trim().min(1).max(120) }), req.body);
    db.prepare('UPDATE adventures SET name = ? WHERE id = ?').run(name, id);
    const adv = getAdventure(db, id)!;
    rooms.broadcastEntity(id, 'adventure', toAdventure(adv));
    return { adventure: summary(adv) };
  });

  app.delete('/api/adventures/:id', async (req) => {
    const { id } = parse(idParam, req.params);
    ownAdventure(req, id);
    rooms.closeWhere(id, () => true, 4404, 'Abenteuer gelöscht');
    rooms.setStage(id, null);
    db.prepare('DELETE FROM adventures WHERE id = ?').run(id);
    removeAdventureFiles(config.dataDir, id);
    clearHistory(id);
    rooms.returns.clear(id);
    registerTemplates(id, []);
    return { ok: true };
  });

  app.post('/api/adventures/:id/invite', async (req) => {
    const { id } = parse(idParam, req.params);
    ownAdventure(req, id);
    db.prepare('UPDATE adventures SET invite_token = ? WHERE id = ?').run(newId(18), id);
    const adv = getAdventure(db, id)!;
    rooms.broadcastEntity(id, 'adventure', toAdventure(adv));
    // Wer über den alten Link anfragte, könnte die Bestätigung nicht mehr abholen.
    rooms.returns.clear(id);
    rooms.sendReturns(id);
    return { adventure: summary(adv) };
  });

  /* ---------- Beitritt für Spieler ---------- */

  const byInvite = (req: FastifyRequest, token: string): AdventureRow => {
    enforce(limits.join, clientKey(req));
    return invited(token);
  };
  const invited = (token: string): AdventureRow => {
    const r = db.prepare('SELECT * FROM adventures WHERE invite_token = ?').get(token) as
      Record<string, unknown> | undefined;
    if (!r) fail(404, 'inviteInvalid');
    return toAdventureRow(r);
  };

  app.get('/api/join/:token', async (req) => {
    const { token } = parse(z.object({ token: z.string().min(1).max(64) }), req.params);
    const adv = byInvite(req, token);
    const existing = playerFromToken(db, adv.id, req.cookies[playerCookie(adv.id)]);
    const request = rooms.returns.check(adv.id, req.cookies[returnCookie(adv.id)]);
    return {
      adventureId: adv.id,
      adventureName: adv.name,
      playerName: existing?.name ?? null,
      returnCode: request?.code ?? null,
    };
  });

  app.post('/api/join/:token', async (req, reply) => {
    const { token } = parse(z.object({ token: z.string().min(1).max(64) }), req.params);
    const { name: wanted, spectator } = parse(
      z.object({ name: nameSchema, spectator: z.boolean().optional() }),
      req.body,
    );
    const adv = byInvite(req, token);
    const existing = playerFromToken(db, adv.id, req.cookies[playerCookie(adv.id)]);
    const name = uniquePlayerName(db, adv.id, wanted, existing?.id ?? null);
    if (existing) {
      // Rolle (Spieler/Zuschauer) ändert danach nur noch die Spielleitung.
      db.prepare('UPDATE players SET name = ? WHERE id = ?').run(name, existing.id);
      const row = db.prepare('SELECT * FROM players WHERE id = ?').get(existing.id) as Record<
        string,
        unknown
      >;
      rooms.broadcastEntity(adv.id, 'player', toPlayer(row));
      return { adventureId: adv.id };
    }
    const count = (
      db.prepare('SELECT COUNT(*) AS n FROM players WHERE adventure_id = ?').get(adv.id) as {
        n: number;
      }
    ).n;
    if (Number(count) >= MAX_PLAYERS) fail(409, 'tooManyPlayers', { max: MAX_PLAYERS });
    const id = newId();
    const secret = newId(32);
    const color = PLAYER_COLORS[Number(count) % PLAYER_COLORS.length]!;
    db.prepare(
      'INSERT INTO players (id, adventure_id, name, color, token, created_at, spectator) VALUES (?, ?, ?, ?, ?, ?, ?)',
    ).run(id, adv.id, name, color, secret, Date.now(), spectator ? 1 : 0);
    reply.setCookie(playerCookie(adv.id), secret, { ...COOKIE_OPTS, maxAge: 365 * 86400 });
    rooms.broadcastEntity(adv.id, 'player', {
      id,
      name,
      color,
      ...(spectator ? { spectator: true as const } : {}),
    });
    return { adventureId: adv.id };
  });

  /* ---------- Zurück an den Tisch (seatReturns.ts): anfragen, SL bestätigt, abholen ---------- */

  const inviteParam = z.object({ token: z.string().min(1).max(64) });

  // Antwortet immer gleich, ob es den Namen am Tisch gibt oder nicht.
  app.post('/api/join/:token/return', async (req, reply) => {
    const adv = byInvite(req, parse(inviteParam, req.params).token);
    const { name } = parse(z.object({ name: nameSchema }), req.body);
    enforce(limits.returnAsk, clientKey(req));
    const cookieName = returnCookie(adv.id);
    const asked = rooms.returns.ask(adv.id, name, clientKey(req), req.cookies[cookieName]);
    rooms.sendReturns(adv.id);
    if (!asked) fail(409, 'tooManyReturns');
    reply.setCookie(cookieName, asked.secret, { ...COOKIE_OPTS, maxAge: RETURN_MS / 1000 });
    return { code: asked.code };
  });

  app.post('/api/join/:token/return/check', async (req, reply) => {
    enforce(limits.returnCheck, clientKey(req));
    const adv = invited(parse(inviteParam, req.params).token);
    const cookieName = returnCookie(adv.id);
    const request = rooms.returns.check(adv.id, req.cookies[cookieName]);
    if (!request) return { status: 'none' };
    if (request.playerId === null) return { status: 'waiting' };
    // Der Platz kann inzwischen entfernt sein.
    const seat = db
      .prepare('SELECT token FROM players WHERE id = ? AND adventure_id = ?')
      .get(request.playerId, adv.id) as { token: string } | undefined;
    reply.clearCookie(cookieName, COOKIE_OPTS);
    if (!seat) return { status: 'none' };
    reply.setCookie(playerCookie(adv.id), String(seat.token), {
      ...COOKIE_OPTS,
      maxAge: 365 * 86400,
    });
    return { status: 'confirmed', adventureId: adv.id };
  });

  app.delete('/api/join/:token/return', async (req, reply) => {
    const adv = byInvite(req, parse(inviteParam, req.params).token);
    const cookieName = returnCookie(adv.id);
    rooms.returns.withdraw(adv.id, req.cookies[cookieName]);
    reply.clearCookie(cookieName, COOKIE_OPTS);
    rooms.sendReturns(adv.id);
    return { ok: true };
  });

  /** Bestätigen (`playerId`) oder ablehnen (`null`): nur der Besitzer, wie beim persönlichen Link. */
  app.post('/api/adventures/:id/returns/:returnId', async (req) => {
    const { id, returnId } = parse(
      z.object({ id: z.string().max(64), returnId: z.string().max(64) }),
      req.params,
    );
    ownAdventure(req, id);
    const { playerId } = parse(z.object({ playerId: z.string().max(64).nullable() }), req.body);
    if (
      playerId !== null &&
      !db.prepare('SELECT 1 FROM players WHERE id = ? AND adventure_id = ?').get(playerId, id)
    )
      fail(404, 'notFound', { what: 'player' });
    if (!rooms.returns.decide(id, returnId, playerId)) fail(404, 'returnGone');
    rooms.sendReturns(id);
    return { ok: true };
  });

  /** Persönlicher, einmal nutzbarer Link, mit dem ein Spieler (z. B. auf einem anderen Gerät) zurückkommt. */
  app.post('/api/adventures/:id/players/:playerId/link', async (req) => {
    const { id, playerId } = parse(
      z.object({ id: z.string().max(64), playerId: z.string().max(64) }),
      req.params,
    );
    ownAdventure(req, id);
    const code = newId(18);
    const r = db
      .prepare('UPDATE players SET rejoin_code = ? WHERE id = ? AND adventure_id = ?')
      .run(code, playerId, id);
    if (Number(r.changes) === 0) fail(404, 'notFound', { what: 'player' });
    return { path: `/rejoin/${code}` };
  });

  app.post('/api/rejoin/:code', async (req, reply) => {
    enforce(limits.join, clientKey(req));
    const { code } = parse(z.object({ code: z.string().min(1).max(64) }), req.params);
    const r = db
      .prepare('SELECT id, adventure_id, token FROM players WHERE rejoin_code = ?')
      .get(code) as { id: string; adventure_id: string; token: string } | undefined;
    if (!r) fail(404, 'rejoinInvalid');
    db.prepare('UPDATE players SET rejoin_code = NULL WHERE id = ?').run(r.id);
    reply.setCookie(playerCookie(String(r.adventure_id)), String(r.token), {
      ...COOKIE_OPTS,
      maxAge: 365 * 86400,
    });
    return { adventureId: String(r.adventure_id) };
  });

  /* ---------- Zweite Spielleitung (coGm.ts); verwalten darf sie nur der Besitzer ---------- */

  app.get('/api/adventures/:id/cogms', async (req) => {
    const { id } = parse(idParam, req.params);
    ownAdventure(req, id);
    return { coGms: listCoGms(db, id) };
  });

  app.post('/api/adventures/:id/cogms', async (req) => {
    const { id } = parse(idParam, req.params);
    ownAdventure(req, id);
    const invite = inviteCoGm(db, id);
    if (!invite) fail(409, 'tooManyCoGms', { max: MAX_CO_GMS });
    return { id: invite.id, path: `/cogm/${invite.code}` };
  });

  app.delete('/api/adventures/:id/cogms/:coGmId', async (req) => {
    const { id, coGmId } = parse(
      z.object({ id: z.string().max(64), coGmId: z.string().max(64) }),
      req.params,
    );
    ownAdventure(req, id);
    if (!removeCoGm(db, id, coGmId)) fail(404, 'notFoundGeneric');
    // Auch ihre Spieleransichten: Sie hängen am selben Zugang.
    rooms.closeWhere(id, (c) => c.viewer.coGmId === coGmId, 4403, 'Zugang entzogen');
    return { ok: true };
  });

  const codeParam = z.object({ code: z.string().min(1).max(64) });

  app.get('/api/cogm/:code', async (req) => {
    enforce(limits.join, clientKey(req));
    const { code } = parse(codeParam, req.params);
    const id = coGmInvite(db, code);
    const adv = id ? getAdventure(db, id) : null;
    if (!adv) fail(404, 'coGmInvalid');
    // Wer schon leitet (z. B. der Besitzer beim Ausprobieren), verbraucht den Link nicht.
    const leads = viewerFor(req.cookies, adv.id)?.role === 'gm';
    return { adventureId: adv.id, adventureName: adv.name, leads };
  });

  app.post('/api/cogm/:code', async (req, reply) => {
    enforce(limits.join, clientKey(req));
    const { code } = parse(codeParam, req.params);
    const { name } = parse(z.object({ name: nameSchema }), req.body);
    const id = coGmInvite(db, code);
    if (id && viewerFor(req.cookies, id)?.role === 'gm') return { adventureId: id };
    const access = redeemCoGm(db, code, name);
    if (!access) fail(404, 'coGmInvalid');
    reply.setCookie(coGmCookie(access.adventureId), access.token, {
      ...COOKIE_OPTS,
      maxAge: 365 * 86400,
    });
    return { adventureId: access.adventureId };
  });

  /**
   * Wer bin ich in diesem Abenteuer? Besitz geht vor zweiter Spielleitung, die vor Spieler-Cookie.
   * `as` (Spieler-ID): Spieleransicht der SL. Nur für die SL dieses Abenteuers und nur für dessen
   * Spieler, sonst kein Zugang.
   */
  const viewerFor = (
    cookies: Record<string, string | undefined>,
    adventureId: string,
    as?: string | null,
  ): Viewer | null => {
    const adv = getAdventure(db, adventureId);
    if (!adv) return null;
    const gm = gmFromSession(db, cookies[GM_COOKIE]);
    const owner = gm !== null && gm.id === adv.gmId ? gm : null;
    const co = owner ? null : coGmFromToken(db, adventureId, cookies[coGmCookie(adventureId)]);
    if (as != null) return owner || co ? previewViewer(adventureId, as, co?.id) : null;
    if (owner) return { role: 'gm', gmId: owner.id, name: owner.name };
    if (co) return { role: 'gm', gmId: co.id, name: co.name, coGmId: co.id };
    const p = playerFromToken(db, adventureId, cookies[playerCookie(adventureId)]);
    if (!p) return null;
    return {
      role: 'player',
      playerId: p.id,
      name: p.name,
      spectator: p.spectator,
      ...standsForField(db, adventureId, p.id),
    };
  };

  const previewViewer = (
    adventureId: string,
    playerId: string,
    coGmId: string | undefined,
  ): Viewer | null => {
    const r = db
      .prepare('SELECT * FROM players WHERE id = ? AND adventure_id = ?')
      .get(playerId, adventureId) as Record<string, unknown> | undefined;
    if (!r) return null;
    const p = toPlayer(r);
    return {
      role: 'player',
      playerId: p.id,
      name: p.name,
      spectator: p.spectator === true,
      preview: true,
      ...standsForField(db, adventureId, p.id),
      ...(coGmId ? { coGmId } : {}),
    };
  };

  /** Spieleransicht in REST-Aufrufen: `?as=<Spieler-ID>`. */
  const asOf = (req: FastifyRequest): string | null => {
    const as = (req.query as Record<string, unknown>).as;
    return as === undefined ? null : String(as);
  };

  app.get('/api/adventures/:id/access', async (req) => {
    const { id } = parse(idParam, req.params);
    const v = viewerFor(req.cookies, id);
    return { role: v?.role ?? null };
  });

  /** Protokoll (neueste LOG_EXPORT_MAX Einträge, gefiltert wie live) für den Export als Datei. */
  app.get('/api/adventures/:id/log', async (req, reply) => {
    const { id } = parse(idParam, req.params);
    const v = viewerFor(req.cookies, id, asOf(req));
    if (!v) return fail(404, 'notFound', { what: 'adventure' });
    enforce(limits.log, `log:${id}:${clientKey(req)}`);
    reply.header('Cache-Control', 'private, no-store');
    const rows = db
      .prepare(
        'SELECT * FROM messages WHERE adventure_id = ? ORDER BY created_at DESC, rowid DESC LIMIT ?',
      )
      .all(id, LOG_EXPORT_MAX + 1) as Record<string, unknown>[];
    const truncated = rows.length > LOG_EXPORT_MAX;
    const refs = refFilter(() => loadRefNames(db, id));
    const messages = rows
      .slice(0, LOG_EXPORT_MAX)
      .reverse()
      .map(toMessage)
      .map((m) => visibleMessage(v, m, refs))
      .filter((m): m is Message => m !== null);
    return { messages, truncated };
  });

  /** Würfelstatistik und Sitzungsrückblick, je Betrachter gefiltert (siehe stats.ts). */
  app.get('/api/adventures/:id/stats', async (req, reply) => {
    const { id } = parse(idParam, req.params);
    const v = viewerFor(req.cookies, id, asOf(req));
    if (!v) return fail(404, 'notFound', { what: 'adventure' });
    enforce(limits.stats, `stats:${id}:${clientKey(req)}`);
    reply.header('Cache-Control', 'private, no-store');
    return adventureStats(db, id, v);
  });

  /* ---------- Dateien ---------- */

  app.post('/api/adventures/:id/assets', async (req) => {
    const { id } = parse(idParam, req.params);
    ledAdventure(req, id);
    enforce(limits.upload, clientKey(req));
    const maxBytes = (mime: string) => {
      if (mime.startsWith('audio/')) return config.maxAudioBytes;
      if (isVideoMime(mime)) return config.maxVideoBytes;
      return mime === PDF_MIME ? config.maxPdfBytes : config.maxImageBytes;
    };
    const parts = req.files({
      limits: {
        files: 2,
        fileSize: Math.max(
          config.maxImageBytes,
          config.maxAudioBytes,
          config.maxVideoBytes,
          config.maxPdfBytes,
        ),
      },
    });
    let file: { filename: string; mimetype: string; buffer: Buffer } | undefined;
    // Videos bringen ihr Standbild, PDFs ihre erste Seite als zweite Datei „poster“ mit.
    let poster: Buffer | undefined;
    for await (const part of parts) {
      const { fieldname, filename, mimetype } = part;
      const buffer = await part.toBuffer();
      const limit = fieldname === 'poster' ? config.maxImageBytes : maxBytes(mimetype);
      if (buffer.length > limit)
        fail(413, 'fileTooLargeMax', { mb: Math.round(limit / 1024 / 1024) });
      if (fieldname === 'poster') poster = buffer;
      else file = { filename, mimetype, buffer };
    }
    if (!file) fail(400, 'noFile');
    // Zugang kann während des Hochladens entzogen worden sein.
    ledAdventure(req, id);
    const row = await storeAsset(db, config.dataDir, {
      adventureId: id,
      name: file.filename,
      mime: file.mimetype,
      buffer: file.buffer,
      ...(poster && { poster }),
    });
    const asset = publicAsset(row);
    rooms.broadcastCreated(id, 'asset', asset);
    return { asset };
  });

  /** Bild einer PDF-Seite für die Bühne: Spieler bekommen so nur die gezeigte Seite, nie die Datei. */
  app.put('/api/adventures/:id/assets/:assetId/pages/:page', async (req) => {
    const { id, assetId, page } = parse(
      z.object({
        id: z.string().max(64),
        assetId: z.string().max(64),
        page: z.coerce.number().pipe(pdfPage),
      }),
      req.params,
    );
    ledAdventure(req, id);
    enforce(limits.upload, clientKey(req));
    const row = getAssetRow(db, assetId);
    if (!row || row.adventureId !== id || row.kind !== 'pdf')
      return fail(404, 'notFound', { what: 'file' });
    const file = await req.file({ limits: { fileSize: config.maxImageBytes } });
    if (!file) return fail(400, 'noFile');
    const image = await file.toBuffer();
    ledAdventure(req, id);
    await savePdfPage(config.dataDir, row, page, image);
    return { ok: true };
  });

  /* ---------- Map-Builder ---------- */

  const buildBody = z.object({
    name: z.string().trim().min(1).max(80),
    layout: mapLayoutSchema,
    sceneId: z.string().max(64).optional(),
  });

  /** Bauplan → Kartenbild, Wände, Türen und Inhalt; neue Szene oder bestehende ersetzen. */
  app.post('/api/adventures/:id/maps', async (req) => {
    const { id } = parse(idParam, req.params);
    const adv = ledAdventure(req, id);
    enforce(limits.upload, clientKey(req));
    const body = parse(buildBody, req.body);
    if (body.sceneId && !getOne(db, 'scenes', toScene, body.sceneId, id))
      fail(404, 'notFound', { what: 'scene' });
    const built = await buildScene(db, config.dataDir, id, body);
    for (const row of [...built.portraits, built.asset])
      rooms.broadcastCreated(id, 'asset', publicAsset(row));
    const scene = getOne(db, 'scenes', toScene, built.sceneId, id)!;
    rooms.broadcastEntity(id, 'scene', scene);
    for (const e of built.encounterIds)
      rooms.broadcastCreated(id, 'encounter', getOne(db, 'encounters', toEncounter, e, id)!);
    if (!adv.activeSceneId) {
      db.prepare('UPDATE adventures SET active_scene_id = ? WHERE id = ?').run(scene.id, id);
      for (const c of rooms.connections(id)) rooms.sendSnapshot(c);
    }
    return { sceneId: built.sceneId, created: built.created };
  });

  const mapSceneBody = z.object({
    name: z.string().trim().min(1).max(120),
    mapAssetId: z.string().max(64),
    gridSize: z.number().min(GRID_SIZE_MIN).max(GRID_SIZE_MAX).optional(),
    gridOffsetX: gridOffset.optional(),
    gridOffsetY: gridOffset.optional(),
  });

  /** Hochgeladenes Kartenbild → neue Szene; bleibt für Spieler verborgen, bis die SL sie zeigt. */
  app.post('/api/adventures/:id/scenes', async (req) => {
    const { id } = parse(idParam, req.params);
    ledAdventure(req, id);
    const { mapAssetId, ...rest } = parse(mapSceneBody, req.body);
    const asset = getAssetRow(db, mapAssetId);
    if (!asset || asset.adventureId !== id || asset.kind !== 'image')
      return fail(404, 'notFound', { what: 'file' });
    const sceneId = newId();
    insertMapScene(db, id, {
      ...rest,
      id: sceneId,
      assetId: asset.id,
      width: asset.width ?? 2000,
      height: asset.height ?? 1400,
    });
    rooms.broadcastEntity(id, 'scene', getOne(db, 'scenes', toScene, sceneId, id)!);
    return { sceneId };
  });

  /** Universal VTT (.dd2vtt/.uvtt): Karte, Raster, Wände, Türen und Lichter als neue Szene. */
  app.post('/api/adventures/:id/uvtt', async (req) => {
    const { id } = parse(idParam, req.params);
    ledAdventure(req, id);
    enforce(limits.upload, clientKey(req));
    // Bild steckt als Base64 im JSON (gut ein Drittel größer).
    const limit = Math.ceil(config.maxImageBytes * UVTT_BASE64_FACTOR);
    const file = await req.file({ limits: { fileSize: limit } });
    if (!file) fail(400, 'noFile');
    const buffer = await file.toBuffer();
    if (buffer.length > limit)
      fail(413, 'fileTooLargeMax', { mb: Math.round(limit / 1024 / 1024) });
    ledAdventure(req, id);
    const name =
      file.filename
        .replace(/\.[^.]+$/, '')
        .trim()
        .slice(0, 80) || 'Karte';
    const imported = await importUvttScene(db, config.dataDir, id, { name, file: buffer });
    // Schnappschuss statt Einzelnachrichten: Szene samt Kartenbild, pro Empfänger gefiltert.
    for (const c of rooms.connections(id)) rooms.sendSnapshot(c);
    const { asset: _asset, ...counts } = imported;
    return counts;
  });

  /** Texte aus Markdown-Dateien (nur SL), vom Client schon umgewandelt; alles beginnt verdeckt. */
  app.post(
    '/api/adventures/:id/texts',
    {
      bodyLimit: TEXT_IMPORT_BYTES,
      // Vor dem Einlesen der großen Anfrage: Wer nicht leitet, schickt nichts davon.
      onRequest: async (req) => {
        ledAdventure(req, parse(idParam, req.params).id);
        enforce(limits.upload, clientKey(req));
      },
    },
    async (req) => {
      const { id } = parse(idParam, req.params);
      // Während des Hochladens kann die Sitzung geendet haben.
      ledAdventure(req, id);
      const { entries } = parse(textImportSchema, req.body);
      importTexts({ db, rooms, advId: id }, entries);
      return { created: entries.length };
    },
  );

  /** Gespeicherter Bauplan einer Szene (nur SL; verrät die ganze Karte). */
  app.get('/api/adventures/:id/scenes/:sceneId/layout', async (req) => {
    const { id, sceneId } = parse(
      z.object({ id: z.string().max(64), sceneId: z.string().max(64) }),
      req.params,
    );
    ledAdventure(req, id);
    return { layout: sceneLayout(db, id, sceneId) };
  });

  /* ---------- Bibliothek: Dateien aus eigenen anderen Abenteuern ---------- */

  app.get('/api/adventures/:id/library', async (req) => {
    const { id } = parse(idParam, req.params);
    const adv = ownAdventure(req, id);
    const rows = db
      .prepare(
        `SELECT assets.*, adventures.name AS adventure_name FROM assets
         JOIN adventures ON adventures.id = assets.adventure_id
         WHERE adventures.gm_id = ? AND assets.adventure_id != ?
         ORDER BY adventures.name, assets.created_at DESC
         LIMIT ${LIBRARY_LIMIT}`,
      )
      .all(adv.gmId, id) as Record<string, unknown>[];
    const assets: LibraryAsset[] = rows.map((r) => ({
      ...publicAsset(toAssetRow(r as Parameters<typeof toAssetRow>[0])),
      adventureId: String(r.adventure_id),
      adventureName: String(r.adventure_name),
    }));
    return { assets };
  });

  app.post('/api/adventures/:id/library/:assetId', async (req) => {
    const { id, assetId } = parse(
      z.object({ id: z.string().max(64), assetId: z.string().max(64) }),
      req.params,
    );
    const adv = ownAdventure(req, id);
    enforce(limits.upload, clientKey(req));
    const src = getAssetRow(db, assetId);
    const owner = src ? getAdventure(db, src.adventureId) : null;
    if (!src || !owner || owner.gmId !== adv.gmId) fail(404, 'notFound', { what: 'file' });
    const asset = publicAsset(await copyAsset(db, config.dataDir, src, id));
    rooms.broadcastCreated(id, 'asset', asset);
    return { asset };
  });

  /** Bausteine aus eigenen anderen Abenteuern (wie die Bibliothek nur für den Besitzer). */
  app.get('/api/adventures/:id/library-prefabs', async (req) => {
    const { id } = parse(idParam, req.params);
    const adv = ownAdventure(req, id);
    return { prefabs: listLibraryPrefabs(db, adv.gmId, id) };
  });

  app.post('/api/adventures/:id/library-prefabs/:prefabId', async (req) => {
    const { id, prefabId } = parse(
      z.object({ id: z.string().max(64), prefabId: z.string().max(64) }),
      req.params,
    );
    const adv = ownAdventure(req, id);
    enforce(limits.upload, clientKey(req));
    const src = db.prepare('SELECT adventure_id FROM prefabs WHERE id = ?').get(prefabId) as
      { adventure_id: string } | undefined;
    const owner = src ? getAdventure(db, src.adventure_id) : null;
    if (!owner || owner.gmId !== adv.gmId) return fail(404, 'notFound', { what: 'prefab' });
    const source = { id: prefabId, adventureId: owner.id };
    return {
      id: await takePrefab({ db, rooms, advId: id }, source, () => void ownAdventure(req, id)),
    };
  });

  /* ---------- Eigenes Material: Kompendium-Einträge übernehmen ---------- */

  app.get('/api/adventures/:id/library-compendium', async (req) => {
    const { id } = parse(idParam, req.params);
    const adv = ownAdventure(req, id);
    return { entries: listLibraryEntries(db, adv.gmId, id) };
  });

  /** Aus eigenen anderen Abenteuern (nur Besitzer: die zweite Spielleitung kennt sie nicht). */
  app.post('/api/adventures/:id/library-compendium', async (req) => {
    const { id } = parse(idParam, req.params);
    const adv = ownAdventure(req, id);
    enforce(limits.upload, clientKey(req));
    const body = parse(libraryCompendiumSchema, req.body);
    const recheck = () => void ownAdventure(req, id);
    const result = await takeLibraryEntries({ db, rooms, advId: id }, adv.gmId, body, recheck);
    return result ?? fail(404, 'notFound', { what: 'compendium' });
  });

  /** Alle eigenen Einträge als Datei; die zweite Spielleitung sieht sie ohnehin. */
  app.get('/api/adventures/:id/compendium/export', async (req, reply) => {
    const { id } = parse(idParam, req.params);
    const adv = ledAdventure(req, id);
    enforce(limits.materialFile, clientKey(req));
    reply.header('Cache-Control', 'private, no-store');
    reply.header('Content-Type', 'application/zip');
    attachment(reply, `${adv.name} Kompendium`, 'kompendium', 'zip');
    return reply.send(Buffer.from(exportMaterial(db, id)));
  });

  app.post('/api/adventures/:id/compendium/import', async (req) => {
    const { id } = parse(idParam, req.params);
    ledAdventure(req, id);
    enforce(limits.materialFile, clientKey(req));
    const { onSame } = parse(z.object({ onSame: sameNameSchema.optional() }), req.query);
    const file = await req.file();
    if (!file) fail(400, 'noFile');
    const buffer = await file.toBuffer();
    const recheck = () => void ledAdventure(req, id);
    return importMaterial({ db, rooms, advId: id }, buffer, onSame, recheck);
  });

  /* ---------- Kompendium: Porträts für Monster ---------- */

  app.post('/api/adventures/:id/portraits/:kind', async (req) => {
    const { id, kind } = parse(
      z.object({ id: z.string().max(64), kind: z.enum(PORTRAITS) }),
      req.params,
    );
    ledAdventure(req, id);
    enforce(limits.upload, clientKey(req));
    const { row, created } = await ensurePortrait(db, config.dataDir, id, kind);
    const asset = publicAsset(row);
    if (created) rooms.broadcastCreated(id, 'asset', asset);
    return { asset };
  });

  /* ---------- Eigenes Porträt am Charakterbogen (Besitzer und SL) ---------- */

  const sheetParams = z.object({ id: z.string().max(64), characterId: z.string().max(64) });

  /**
   * Bogen, den der Anfragende bearbeiten darf (Besitzer und SL). `load` prüft jedes Mal frisch
   * (Besitzer kann während des Hochladens wechseln).
   */
  const sheetAccess = (req: FastifyRequest, limit: RateLimiter, as: string | null = null) => {
    const { id, characterId } = parse(sheetParams, req.params);
    const load = (): Character => {
      const viewer = viewerFor(req.cookies, id, as);
      if (!viewer) return fail(404, 'notFound', { what: 'adventure' });
      const c = getOne(db, 'characters', toCharacter, characterId, id);
      // NSC-Bögen gibt es für Spieler nicht: gleiche Antwort wie bei unbekannter ID.
      if (!c || (viewer.role === 'player' && !c.ownerPlayerId))
        return fail(404, 'notFound', { what: 'character' });
      if (viewer.role === 'player' && (viewer.spectator || !owns(viewer, c.ownerPlayerId)))
        return fail(403, 'forbidden');
      return c;
    };
    const character = load();
    const viewer = viewerFor(req.cookies, id, as)!;
    enforce(limit, `${id}:${viewerKey(viewer)}`);
    return { ctx: { db, rooms, advId: id }, character, viewer, load };
  };

  app.post('/api/adventures/:id/characters/:characterId/portrait', async (req) => {
    const { ctx, load } = sheetAccess(req, limits.portrait);
    const file = await req.file({ limits: { files: 1, fileSize: PORTRAIT_MAX_BYTES } });
    if (!file) fail(400, 'noFile');
    return { portrait: await storePortrait(ctx, await file.toBuffer(), load) };
  });

  app.delete('/api/adventures/:id/characters/:characterId/portrait', async (req) => {
    const { ctx, character } = sheetAccess(req, limits.portrait);
    removePortrait(ctx, character);
    return { ok: true };
  });

  /* ---------- Gesetzte Monster auffrischen (refresh.ts) ---------- */

  const refreshScope = z.object({
    scene: idParam.shape.id.optional(),
    character: idParam.shape.id.optional(),
  });
  const refreshBody = z.object({ ids: z.array(idParam.shape.id).min(1).max(REFRESH_MAX) });

  app.get('/api/adventures/:id/refresh', async (req) => {
    const { id } = parse(idParam, req.params);
    ledAdventure(req, id);
    enforce(limits.refresh, clientKey(req));
    const { scene, character } = parse(refreshScope, req.query);
    const { sheets, unknown } = previewRefresh(
      { db, rooms, advId: id },
      { sceneId: scene, characterId: character },
    );
    return {
      sheets: sheets.slice(0, REFRESH_MAX),
      unknown: unknown.slice(0, REFRESH_MAX),
    } satisfies RefreshPreview;
  });

  app.post('/api/adventures/:id/refresh', async (req) => {
    const { id } = parse(idParam, req.params);
    ledAdventure(req, id);
    enforce(limits.refresh, clientKey(req));
    const { ids } = parse(refreshBody, req.body);
    return { count: applyRefresh({ db, rooms, advId: id }, ids) };
  });

  /* ---------- Speicherübersicht, Namen und Schlagworte (storage.ts) ---------- */

  app.get('/api/storage', async (req) => {
    const gm = requireGm(req);
    enforce(limits.storage, clientKey(req));
    const rows = db.prepare('SELECT id FROM adventures WHERE gm_id = ?').all(gm.id) as {
      id: string;
    }[];
    const sizes: StorageTotals['sizes'] = {};
    for (const { id } of rows) sizes[id] = await adventureSize(config.dataDir, id);
    return { sizes } satisfies StorageTotals;
  });

  app.get('/api/adventures/:id/storage', async (req) => {
    const { id } = parse(idParam, req.params);
    ledAdventure(req, id);
    enforce(limits.storage, clientKey(req));
    return storageReport({ db, rooms, advId: id });
  });

  app.post('/api/adventures/:id/storage/cleanup', async (req) => {
    const { id } = parse(idParam, req.params);
    ledAdventure(req, id);
    enforce(limits.storage, clientKey(req));
    const { ids } = parse(cleanupSchema, req.body);
    return cleanupAssets({ db, rooms, advId: id }, ids);
  });

  app.post('/api/adventures/:id/assets/tags', async (req) => {
    const { id } = parse(idParam, req.params);
    ledAdventure(req, id);
    enforce(limits.storage, clientKey(req));
    return retagAssets({ db, rooms, advId: id }, parse(retagSchema, req.body));
  });

  app.patch('/api/adventures/:id/assets/:assetId', async (req) => {
    const { id, assetId } = parse(
      z.object({ id: z.string().max(64), assetId: z.string().max(64) }),
      req.params,
    );
    ledAdventure(req, id);
    const body = parse(assetUpdateSchema, req.body);
    const row = getAssetRow(db, assetId);
    if (!row || row.adventureId !== id) fail(404, 'notFound', { what: 'file' });
    db.prepare('UPDATE assets SET name = ?, tags = ? WHERE id = ?').run(
      body.name,
      JSON.stringify(body.tags),
      assetId,
    );
    const asset = publicAsset({ ...row, ...body });
    // Nur an Empfänger, die Dateien sehen: Spieler erführen sonst die ID.
    rooms.broadcastCreated(id, 'asset', asset);
    return { asset };
  });

  app.delete('/api/adventures/:id/assets/:assetId', async (req) => {
    const { id, assetId } = parse(
      z.object({ id: z.string().max(64), assetId: z.string().max(64) }),
      req.params,
    );
    const adv = ledAdventure(req, id);
    const row = getAssetRow(db, assetId);
    if (!row || row.adventureId !== id) fail(404, 'notFound', { what: 'file' });
    deleteAsset(db, config.dataDir, row);
    if (rooms.stage(id)?.assetId === assetId) rooms.setStage(id, null);
    const audio = removeAudioAsset(adv.audio, assetId, Date.now());
    const sceneAudio = removeSceneAudioAsset(adv.sceneAudio, assetId, Date.now());
    db.prepare('UPDATE adventures SET audio = ?, scene_audio = ? WHERE id = ?').run(
      JSON.stringify(audio),
      JSON.stringify(sceneAudio),
      id,
    );
    // Verweise wurden entfernt: alle bekommen einen frischen Zustand.
    for (const c of rooms.connections(id)) rooms.sendSnapshot(c);
    return { ok: true };
  });

  /**
   * Was darf ein Spieler von dieser Datei sehen? Karte der aktiven Szene unter Nebel: nur mit
   * eingebranntem Nebel (Szene). Karte einer anderen vernebelten Szene: gar nicht ('deny'), sonst
   * reicht die alte ID nach einem Szenenwechsel für die unverhüllte Karte. Alles andere: 'raw'.
   * Bewusst streng: Dient dieselbe Datei zugleich als Figur- oder Handout-Bild, fehlt sie dort.
   */
  const playerAssetView = (
    adventureId: string,
    assetId: string,
    viewer: Viewer & { role: 'player' },
  ): { scene: Scene; dark: DarkView | null; explored: Explored | null } | 'deny' | 'raw' => {
    // Gruppe aufgeteilt: „aktiv“ ist die Szene dieses Spielers.
    const activeId = rooms.sceneOfPlayer(adventureId, viewer.playerId);
    const rows = db
      .prepare('SELECT * FROM scenes WHERE adventure_id = ? AND map_asset_id = ?')
      .all(adventureId, assetId) as Record<string, unknown>[];
    const scenes = rows.map(toScene);
    // Ohne Karte ist das Bild nur Hintergrund; ihr „Nebel“ sind verborgene Gruppen.
    const secret = (sc: Scene) => !sc.zones && (sc.fog.enabled || isDarkBurned(sc));
    const active = scenes.find((sc) => sc.id === activeId);
    if (!active) return scenes.some(secret) ? 'deny' : 'raw';
    if (!secret(active)) return 'raw';
    const burned = isDarkBurned(active);
    return {
      scene: active,
      dark: burned ? darkViewFor(active, viewer) : null,
      explored: burned ? loadExplored(db, active, viewer.playerId) : null,
    };
  };

  /** Licht der Figuren, die dieser Spieler sieht, samt Wänden und Sichtlinien (wie seine Karte). */
  const darkViewFor = (scene: Scene, viewer: Viewer & { role: 'player' }): DarkView => {
    const tokens = (
      db.prepare('SELECT * FROM tokens WHERE scene_id = ?').all(scene.id) as Record<
        string,
        unknown
      >[]
    ).map(toToken);
    return playerDarkView(scene, tokens, eyesOf(viewer));
  };

  app.get('/api/assets/:id', async (req, reply: FastifyReply) => {
    const { id } = parse(idParam, req.params);
    const row = getAssetRow(db, id);
    const viewer = row ? viewerFor(req.cookies, row.adventureId, asOf(req)) : null;
    if (!row || !viewer) return fail(404, 'notFound', { what: 'file' });
    reply.header('X-Content-Type-Options', 'nosniff');
    if (row.kind === 'pdf') {
      const answer = pdfAnswer(db, row, viewer, rooms.stage(row.adventureId), req.query);
      if (!answer || !fs.existsSync(assetPath(config.dataDir, answer.file)))
        return fail(404, 'notFound', { what: 'file' });
      reply.header('Cache-Control', 'private, max-age=31536000, immutable');
      reply.type(answer.mime);
      if (answer.download) reply.header('Content-Disposition', answer.download);
      return reply.sendFile(answer.file, { cacheControl: false });
    }
    const view = viewer.role === 'player' ? playerAssetView(row.adventureId, id, viewer) : 'raw';
    if (view === 'deny') return fail(404, 'notFound', { what: 'file' });
    // Bild aus einem Text der SL: nur, solange der Spieler es sieht (textImages.ts).
    const guarded =
      viewer.role === 'player' && view === 'raw' && isTextImage(db, row.adventureId, id);
    if (guarded) {
      enforce(limits.textImage, `text:${viewerKey(viewer)}`);
      if (!rooms.imagesFor(row.adventureId, viewer).has(id))
        return fail(404, 'notFound', { what: 'file' });
    }
    const rawCache = guarded ? 'private, no-cache' : 'private, max-age=31536000, immutable';
    const query = req.query as Record<string, string | undefined>;
    if (query.anim === '1') {
      // Unter Nebel/Dunkelheit bekommen Spieler nur das eingebrannte Standbild, nie die Bewegung.
      const format = view === 'raw' ? animationFormat(id) : null;
      const moving = animationFile(row);
      if (!format || !moving) return fail(404, 'notFound', { what: 'file' });
      reply.header('Cache-Control', rawCache);
      reply.type(ANIMATION_MIMES[format]);
      return reply.sendFile(moving, { cacheControl: false });
    }
    const askedEdge = query.max === undefined ? null : parse(maxEdgeSchema, query.max);
    // Nur verkleinern, wenn das Bild wirklich größer ist (sonst gleiche Arbeit unter neuem Schlüssel).
    const maxEdge =
      askedEdge !== null && Math.max(row.width ?? 0, row.height ?? 0) > askedEdge
        ? askedEdge
        : null;
    if (view !== 'raw') {
      const fogged = view;
      // Je Spieler, nicht je IP: Eine Gruppe im selben WLAN teilt sich sonst das Limit.
      if (viewer.role === 'player') enforce(limits.fogMap, `fog:${viewerKey(viewer)}`);
      reply.header('Cache-Control', 'private, no-cache');
      reply.type('image/jpeg');
      return foggedMap(
        assetPath(config.dataDir, row.file),
        fogged.scene.fog,
        fogged.scene,
        maxEdge,
        fogged.dark,
        fogged.explored,
      );
    }
    if (maxEdge !== null && row.kind === 'image') {
      const who = viewer.role === 'gm' ? viewer.gmId : viewerKey(viewer);
      enforce(limits.fogMap, `resize:${who}`);
      reply.header('Cache-Control', rawCache);
      reply.type('image/webp');
      return resizedImage(assetPath(config.dataDir, row.file), maxEdge);
    }
    const thumb = query.thumb === '1' && row.thumb;
    reply.header('Cache-Control', rawCache);
    reply.type(thumb ? 'image/webp' : row.mime);
    // Eigener Cache-Control-Kopf, nicht den von @fastify/static (public, max-age=0).
    return reply.sendFile(thumb || row.file, { cacheControl: false });
  });

  /** Ausschnitt des Stockwerks darunter, gesehen durch Öffnungen im Boden (siehe below.ts). */
  app.get('/api/scenes/:id/below', async (req, reply: FastifyReply) => {
    const { id } = parse(idParam, req.params);
    const row = db.prepare('SELECT * FROM scenes WHERE id = ?').get(id) as
      Record<string, unknown> | undefined;
    const adventureId = row ? String(row.adventure_id) : '';
    const viewer = row ? viewerFor(req.cookies, adventureId, asOf(req)) : null;
    // Spieler nur von der Szene aus, auf der sie gerade sind.
    const here =
      viewer?.role === 'gm' ||
      (viewer?.role === 'player' && rooms.sceneOfPlayer(adventureId, viewer.playerId) === id);
    if (!row || !viewer || !here) return fail(404, 'notFound', { what: 'file' });
    const who = viewer.role === 'gm' ? viewer.gmId : viewerKey(viewer);
    enforce(limits.fogMap, `below:${who}`);
    const image = belowImage(viewer, toScene(row), rooms.belowSource(adventureId), (assetId) => {
      const asset = getAssetRow(db, assetId);
      return asset ? assetPath(config.dataDir, asset.file) : null;
    });
    if (!image) return fail(404, 'notFound', { what: 'file' });
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('Cache-Control', 'private, no-cache');
    reply.type('image/webp');
    return image;
  });

  /* ---------- Export / Import ---------- */

  /** Antwort als Datei zum Herunterladen; der Name kommt aus Nutzereingaben. */
  const attachment = (reply: FastifyReply, name: string, fallback: string, ext: string): void => {
    const safe = name.replace(/[^\p{L}\p{N} _-]/gu, '').trim() || fallback;
    reply.header(
      'Content-Disposition',
      `attachment; filename="vtt-export.${ext}"; filename*=UTF-8''${encodeURIComponent(safe)}.${ext}`,
    );
  };

  app.get('/api/adventures/:id/export', async (req, reply) => {
    const { id } = parse(idParam, req.params);
    ownAdventure(req, id);
    const result = exportAdventure(db, config.dataDir, id)!;
    reply.header('Content-Type', 'application/zip');
    attachment(reply, result.name, 'abenteuer', 'zip');
    return reply.send(Buffer.from(result.zip));
  });

  app.post('/api/import', async (req) => {
    const gm = requireGm(req);
    enforce(limits.upload, clientKey(req));
    const file = await req.file();
    if (!file) fail(400, 'noFile');
    const buffer = await file.toBuffer();
    // Buffer ist schon ein Uint8Array: keine zweite Kopie im Speicher.
    const id = await importAdventure(db, config.dataDir, gm.id, buffer, newId(18));
    return { adventure: summary(getAdventure(db, id)!) };
  });

  /** Einzelner Charakter als Datei (Besitzer und SL). */
  app.get('/api/adventures/:id/characters/:characterId/export', async (req, reply) => {
    const { ctx, character, viewer } = sheetAccess(req, limits.characterFile, asOf(req));
    reply.header('Cache-Control', 'private, no-store');
    reply.header('Content-Type', 'application/json; charset=utf-8');
    attachment(reply, character.name, 'charakter', 'vttchar');
    return reply.send(characterFile(db, editionOf(ctx), character, viewer.role === 'gm'));
  });

  /** Charakterdatei einlesen (nur SL): kommt als NSC herein. */
  app.post('/api/adventures/:id/characters/import', async (req) => {
    const { id } = parse(idParam, req.params);
    ledAdventure(req, id);
    enforce(limits.upload, clientKey(req));
    const file = await req.file({ limits: { files: 1, fileSize: CHARACTER_FILE_MAX_BYTES } });
    if (!file) fail(400, 'noFile');
    const recheck = () => void ledAdventure(req, id);
    const buffer = await file.toBuffer();
    return { id: await importCharacter({ db, rooms, advId: id }, buffer, recheck) };
  });

  /* ---------- Gebauter Client (Produktion) ---------- */

  if (config.clientDir && fs.existsSync(config.clientDir)) {
    const clientDir = config.clientDir;
    await app.register(fastifyStatic, {
      root: clientDir,
      prefix: '/',
      decorateReply: false,
      wildcard: false,
      index: false,
    });
    app.setNotFoundHandler((req, reply) => {
      if (req.method !== 'GET' || req.url.startsWith('/api/') || req.url.startsWith('/ws')) {
        return reply.status(404).send(codedBody('notFoundGeneric'));
      }
      return reply.type('text/html').send(fs.createReadStream(`${clientDir}/index.html`));
    });
  }

  /* ---------- Echtzeit (WebSocket) ---------- */

  const wss = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 });

  app.server.on('upgrade', (req: IncomingMessage, socket, head) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    if (url.pathname !== '/ws') return socket.destroy();
    if (config.production && req.headers.origin) {
      const originHost = (() => {
        try {
          return new URL(req.headers.origin!).host;
        } catch {
          return '';
        }
      })();
      const host = (req.headers['x-forwarded-host'] as string | undefined) ?? req.headers.host;
      if (originHost !== host) return socket.destroy();
    }
    const adventureId = url.searchParams.get('adventure') ?? '';
    const cookies = parseCookies(req.headers.cookie);
    const viewer = viewerFor(cookies, adventureId, url.searchParams.get('as'));
    // Zugang über die Anmeldung der SL: endet mit deren Sitzung.
    const byLogin = viewer && (viewer.role === 'gm' || viewer.preview) && !viewer.coGmId;
    const session = byLogin ? cookies[GM_COOKIE] : undefined;
    wss.handleUpgrade(req, socket, head, (ws) => {
      if (!viewer) return ws.close(4401, 'Kein Zugang');
      if (rooms.isFull(adventureId, viewer)) return ws.close(4429, 'Zu viele Verbindungen');
      attach(ws, { ws, viewer, adventureId, session });
    });
  });

  const actionBudget = new ActionBudget();
  const budgetKeyOf = (c: Conn) =>
    `${c.adventureId}|${c.viewer.role === 'gm' ? `gm:${c.viewer.gmId}` : viewerKey(c.viewer)}`;

  function attach(ws: WebSocket, conn: Conn) {
    let alive = true;
    const budgetKey = budgetKeyOf(conn);
    const ping = setInterval(() => {
      if (!alive) return ws.terminate();
      alive = false;
      ws.ping();
    }, 30_000);
    ws.on('pong', () => (alive = true));
    const who = { adventure: conn.adventureId, role: conn.viewer.role, name: conn.viewer.name };
    app.log.info(who, 'ws verbunden');
    ws.on('close', (code) => {
      clearInterval(ping);
      rooms.leave(conn);
      app.log.info({ ...who, code }, 'ws getrennt');
    });
    ws.on('message', (raw) => {
      // Zugang entzogen: Bis der Browser das Schließen bestätigt, kämen sonst noch Aktionen durch.
      if (ws.readyState !== ws.OPEN) return;
      if (!actionBudget.take(budgetKey)) {
        app.log.warn(who, 'ws zu viele Aktionen');
        return rooms.send(conn, wsError(new CodedError('tooManyActions')));
      }
      let data: unknown;
      try {
        data = JSON.parse(String(raw));
      } catch {
        return rooms.send(conn, wsError(new CodedError('invalidMessage')));
      }
      const parsed = clientMessage.safeParse(data);
      if (!parsed.success) {
        if (!isAnonymous(data))
          app.log.debug(
            {
              ...who,
              issues: parsed.error.issues.slice(0, 3).map((i) => ({ path: i.path, code: i.code })),
            },
            'ws ungültig',
          );
        return rooms.send(conn, wsError(new CodedError('invalidInput')));
      }
      const started = performance.now();
      try {
        handleAction(db, rooms, conn, parsed.data);
        // X-Karte, Linien und Schleier: auch das Serverprotokoll nennt keinen Absender.
        if (!isAnonymous(parsed.data))
          app.log.debug({ ...who, type: parsed.data.type, ms: elapsed(started) }, 'ws aktion');
      } catch (err) {
        if (err instanceof ActionError) {
          if (!isAnonymous(parsed.data))
            app.log.debug({ ...who, type: parsed.data.type, code: err.code }, 'ws abgelehnt');
          return rooms.send(conn, wsError(err));
        }
        app.log.error(err);
        rooms.send(conn, wsError(new CodedError('internal')));
      }
    });
    rooms.join(conn);
    sendHistory(rooms, conn);
  }

  // Offene WebSockets vor dem Schließen des HTTP-Servers beenden: Sonst wartet server.close()
  // ewig auf sie, und Strg+C bzw. `docker stop` hängen, solange ein Browser offen ist.
  app.addHook('preClose', async () => {
    for (const ws of wss.clients) ws.terminate();
    wss.close();
  });
  app.addHook('onClose', async () => {
    clearInterval(sessionSweep);
    clearInterval(sessionCheck);
    clearInterval(torchSweep);
    clearInterval(returnSweep);
    clearInterval(absenceSweep);
    dailyBackups?.stop();
    fullBackups.discard();
    db.close();
  });

  return { app, db, rooms };
}

export type { Snapshot };
