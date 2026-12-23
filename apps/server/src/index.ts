import { APP_VERSION } from '@vtt/shared';
import { buildApp } from './app';
import { loadConfig } from './config';

const config = loadConfig();
const { app } = await buildApp(config);
await app.listen({ port: config.port, host: config.host });
console.log(
  `Virtueller Spieltisch ${APP_VERSION} läuft auf http://${config.host === '0.0.0.0' ? 'localhost' : config.host}:${config.port}`,
);

/** Spätestens dann beenden, falls beim Herunterfahren doch etwas hängt. */
const SHUTDOWN_TIMEOUT_MS = 5000;

for (const sig of ['SIGINT', 'SIGTERM'] as const) {
  process.on(sig, () => {
    setTimeout(() => process.exit(1), SHUTDOWN_TIMEOUT_MS).unref();
    void app.close().then(() => process.exit(0));
  });
}
