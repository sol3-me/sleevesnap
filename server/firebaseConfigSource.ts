import { cert, initializeApp } from 'firebase-admin/app';
import { getRemoteConfig } from 'firebase-admin/remote-config';
import type { LiveConfigSource, RawLiveConfig } from './liveConfig.js';

const PARAMETERS = [
  'scan_limits',
  'gemini_model',
  'openrouter_model',
  'live_lookup',
  'sleeve_straightening',
] as const satisfies readonly (keyof RawLiveConfig)[];

/**
 * Reads the *server* Remote Config template (the console keeps it separate
 * from the client one). Unlike token verification this needs a service
 * account, so it gets its own named app rather than sharing the auth one.
 *
 * `encodedKey` is the service-account JSON, base64-encoded because env files
 * hold one line per value. Throws if it isn't a usable key.
 */
export function createFirebaseConfigSource(encodedKey: string): LiveConfigSource {
  const serviceAccount = JSON.parse(Buffer.from(encodedKey, 'base64').toString('utf8')) as Record<string, string>;
  const app = initializeApp({ credential: cert(serviceAccount), projectId: serviceAccount.project_id }, 'live-config');
  const template = getRemoteConfig(app).initServerTemplate();

  return {
    async load() {
      await template.load();
      const config = template.evaluate();
      const raw: RawLiveConfig = {};
      for (const name of PARAMETERS) {
        const value = config.getValue(name);
        if (value.getSource() === 'remote') raw[name] = value.asString();
      }
      return raw;
    },
  };
}
