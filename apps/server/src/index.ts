import { APP_VERSION } from '@vtt/shared';
import { buildApp } from './app';
import { loadConfig } from './config';
import { lanAddresses, startupError, startupLines } from './startup';

const config = loadConfig();
const { app } = await buildApp(config);
try {
  await app.listen({ port: config.port, host: config.host });
} catch (e) {
  const text = startupError(e, config.port);
  if (!text) throw e;
  console.error(text);
  process.exit(1);
}
for (const line of startupLines(APP_VERSION, config, lanAddresses())) console.log(line);

/** Spätestens dann beenden, falls beim Herunterfahren doch etwas hängt. */
const SHUTDOWN_TIMEOUT_MS = 5000;

for (const sig of ['SIGINT', 'SIGTERM'] as const) {
  process.on(sig, () => {
    setTimeout(() => process.exit(1), SHUTDOWN_TIMEOUT_MS).unref();
    void app.close().then(() => process.exit(0));
  });
}
