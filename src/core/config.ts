import { readFile, writeFile, mkdir, chmod, rename, unlink } from 'fs/promises';
import { randomBytes } from 'crypto';
import { join } from 'path';
import { homedir } from 'os';

export interface ProviderCredentials {
  apiKey?: string;
  baseUrl?: string;
}

export interface TldreadmeConfig {
  defaultProvider?: string;
  providers: Record<string, ProviderCredentials>;
}

const CONFIG_PATH = join(homedir(), '.config', 'tldreadme', 'config.json');

export async function loadConfig(): Promise<TldreadmeConfig> {
  try {
    const content = await readFile(CONFIG_PATH, 'utf-8');
    return JSON.parse(content) as TldreadmeConfig;
  } catch {
    return { providers: {} };
  }
}

export async function saveConfig(config: TldreadmeConfig): Promise<void> {
  const configDir = join(homedir(), '.config', 'tldreadme');
  await mkdir(configDir, { recursive: true, mode: 0o700 });
  await chmod(configDir, 0o700);

  const tmpPath = join(
    configDir,
    `.config.json.${process.pid}.${randomBytes(6).toString('hex')}.tmp`
  );
  try {
    await writeFile(tmpPath, JSON.stringify(config, null, 2), {
      encoding: 'utf-8',
      mode: 0o600,
      flag: 'wx',
    });
    await chmod(tmpPath, 0o600);
    await rename(tmpPath, CONFIG_PATH);
  } catch (err) {
    await unlink(tmpPath).catch(() => {});
    throw err;
  }
}

export async function resolveProvider(
  flagValue?: string
): Promise<{ name: string; credentials: ProviderCredentials }> {
  const config = await loadConfig();
  const name = flagValue ?? config.defaultProvider ?? Object.keys(config.providers)[0];

  if (!name) {
    throw new Error(
      'No provider configured. Run: tldreadme login <provider>\n' +
        'Supported providers: claude, openai, gemini, ollama'
    );
  }

  const credentials = config.providers[name];
  if (!credentials) {
    throw new Error(`Provider "${name}" is not configured. Run: tldreadme login ${name}`);
  }

  return { name, credentials };
}
