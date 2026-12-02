const GITHUB_URL_PATTERN = /^https?:\/\/github\.com\/([^/]+)\/([^/?#]+)/;
const GITHUB_SEGMENT_PATTERN = /^[A-Za-z0-9._-]+$/;
const FETCH_TIMEOUT_MS = 15_000;
const MAX_RESPONSE_BYTES = 1024 * 1024; // 1 MB

const README_FILENAMES = [
  'README.md',
  'readme.md',
  'README.rst',
  'readme.rst',
  'README.txt',
  'readme.txt',
  'README',
  'readme',
];

function validateGitHubSegment(value: string, field: string): void {
  if (!GITHUB_SEGMENT_PATTERN.test(value) || value === '.' || value === '..') {
    throw new Error(`Invalid GitHub ${field}: "${value}"`);
  }
}

async function readResponseWithLimit(response: Response, maxBytes: number): Promise<string> {
  const contentLengthHeader = response.headers.get('content-length');
  if (contentLengthHeader !== null) {
    const contentLength = Number(contentLengthHeader);
    if (Number.isFinite(contentLength) && contentLength > maxBytes) {
      throw new Error(`README exceeds maximum allowed size (${maxBytes} bytes).`);
    }
  }

  if (!response.body) {
    const text = await response.text();
    if (Buffer.byteLength(text, 'utf-8') > maxBytes) {
      throw new Error(`README exceeds maximum allowed size (${maxBytes} bytes).`);
    }
    return text;
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        totalBytes += value.byteLength;
        if (totalBytes > maxBytes) {
          await reader.cancel();
          throw new Error(`README exceeds maximum allowed size (${maxBytes} bytes).`);
        }
        chunks.push(value);
      }
    }
  } finally {
    reader.releaseLock();
  }

  return Buffer.concat(chunks, totalBytes).toString('utf-8');
}

export async function fetchReadme(input: string): Promise<string> {
  const trimmed = input.trim();

  const match = trimmed.match(GITHUB_URL_PATTERN);
  if (match) {
    const [, owner, repo] = match;
    const repoName = repo.replace(/\.git$/, '');
    validateGitHubSegment(owner, 'owner');
    validateGitHubSegment(repoName, 'repository');
    return fetchFromGitHub(owner, repoName);
  }

  // Raw text input — return as-is
  return trimmed;
}

async function fetchFromGitHub(owner: string, repo: string): Promise<string> {
  validateGitHubSegment(owner, 'owner');
  validateGitHubSegment(repo, 'repository');

  for (const filename of README_FILENAMES) {
    const url = `https://raw.githubusercontent.com/${owner}/${repo}/HEAD/${filename}`;
    const response = await fetch(url, {
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (response.ok) {
      return readResponseWithLimit(response, MAX_RESPONSE_BYTES);
    }
  }
  throw new Error(
    `Could not find a README in ${owner}/${repo}. Make sure the repository exists and is public.`
  );
}
