import type { ProviderCredentials } from '../config.js';

const DEFAULT_MODEL_OPENAI = 'gpt-4o';
const REQUEST_TIMEOUT_MS = 30_000;
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);

function validateBaseUrl(rawUrl: string): string {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error(`Invalid base URL: ${rawUrl}`);
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error(
      `Unsupported base URL protocol "${parsed.protocol}". Use https:// (or http:// for loopback hosts only).`
    );
  }

  const hostname = parsed.hostname.toLowerCase();
  if (parsed.protocol === 'http:' && !LOOPBACK_HOSTS.has(hostname)) {
    throw new Error(
      `Insecure http:// base URL is only allowed for loopback hosts (localhost, 127.0.0.1, [::1]); use https:// for "${hostname}".`
    );
  }

  if (parsed.username || parsed.password) {
    throw new Error('Base URL must not contain embedded credentials.');
  }

  return parsed.toString().replace(/\/+$/, '');
}

export async function generate(
  systemPrompt: string,
  userMessage: string,
  credentials: ProviderCredentials,
  provider: 'openai' | 'ollama',
  model?: string
): Promise<string> {
  if (provider === 'ollama' && !model) {
    throw new Error(
      'Ollama requires a model. Use --model to specify one (e.g. --model llama3).'
    );
  }

  const apiKey = provider === 'ollama' ? 'ollama' : credentials.apiKey;
  let baseURL =
    provider === 'ollama'
      ? (credentials.baseUrl ?? 'http://localhost:11434/v1')
      : 'https://api.openai.com/v1';

  baseURL = validateBaseUrl(baseURL);

  if (provider === 'ollama' && credentials.baseUrl && !baseURL.endsWith('/v1')) {
    baseURL = `${baseURL}/v1`;
  }

  const res = await fetch(`${baseURL}/chat/completions`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: model ?? DEFAULT_MODEL_OPENAI,
      max_tokens: 1024,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userMessage },
      ],
    }),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });

  if (!res.ok) {
    throw new Error(`${provider} API error: ${res.status} ${await res.text()}`);
  }

  const data = await res.json();
  return data.choices?.[0]?.message?.content ?? '';
}
