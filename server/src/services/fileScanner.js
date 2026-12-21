import path from 'node:path';

export const SKIP_DIRS = new Set([
  'node_modules',
  '.git',
  '.hg',
  '.svn',
  'dist',
  'build',
  '.next',
  '.nuxt',
  '.output',
  '.svelte-kit',
  'out',
  'coverage',
  '.cache',
  '.parcel-cache',
  '.turbo',
  '__pycache__',
  '.pytest_cache',
  '.mypy_cache',
  '.ruff_cache',
  'venv',
  '.venv',
  'env',
  'vendor',
  'target',
  'bin',
  'obj',
  '.idea',
  '.vscode',
]);

export const SKIP_FILENAMES = new Set([
  'package-lock.json',
  'yarn.lock',
  'pnpm-lock.yaml',
  'bun.lockb',
  'bun.lock',
  'composer.lock',
  'Gemfile.lock',
  'Cargo.lock',
  'poetry.lock',
  'Pipfile.lock',
  'uv.lock',
  '.DS_Store',
  'Thumbs.db',
]);

export const BINARY_EXTENSIONS = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.bmp', '.ico', '.webp', '.avif', '.tiff', '.psd',
  '.mp3', '.mp4', '.wav', '.avi', '.mov', '.mkv', '.webm', '.flac', '.ogg', '.m4a',
  '.zip', '.tar', '.gz', '.bz2', '.xz', '.7z', '.rar',
  '.pdf', '.doc', '.docx', '.xls', '.xlsx', '.ppt', '.pptx',
  '.exe', '.dll', '.so', '.dylib', '.bin', '.o', '.a', '.class', '.jar', '.war', '.pyc', '.pyo',
  '.woff', '.woff2', '.ttf', '.otf', '.eot',
  '.sqlite', '.sqlite3', '.db', '.mdb',
  '.map',
]);

export const ALLOWED_CODE_EXTENSIONS = new Set([
  '.js', '.jsx', '.mjs', '.cjs',
  '.ts', '.tsx', '.mts', '.cts',
  '.py', '.java', '.kt', '.go', '.rs', '.rb', '.php', '.cs', '.cpp', '.c', '.h', '.hpp',
  '.sql', '.graphql', '.gql', '.prisma',
  '.html', '.css', '.scss', '.sass', '.less',
  '.json', '.yaml', '.yml', '.toml', '.xml',
  '.md', '.mdx', '.txt', '.sh', '.bash', '.dockerfile',
]);

export function isEnvFile(filename) {
  const base = path.basename(filename).toLowerCase();
  if (base === '.env.example' || base === '.env.sample' || base === '.env.template') {
    return false;
  }
  return base === '.env' || base.startsWith('.env.') || base.endsWith('.env');
}

export function shouldSkipDirectory(dirName) {
  return SKIP_DIRS.has(dirName) || SKIP_DIRS.has(dirName.toLowerCase());
}

export function shouldSkipFile(relativePath) {
  const normalized = relativePath.replace(/\\/g, '/');
  const parts = normalized.split('/');
  const base = parts[parts.length - 1];
  const baseLower = base.toLowerCase();

  for (let i = 0; i < parts.length - 1; i += 1) {
    if (shouldSkipDirectory(parts[i])) {
      return { skip: true, reason: 'skipped_dir' };
    }
  }

  if (isEnvFile(base)) {
    return { skip: true, reason: 'env_file' };
  }

  if (SKIP_FILENAMES.has(base) || SKIP_FILENAMES.has(baseLower) || baseLower.endsWith('.lock')) {
    return { skip: true, reason: 'lock_file' };
  }

  if (baseLower.endsWith('.min.js') || baseLower.endsWith('.min.css')) {
    return { skip: true, reason: 'minified_asset' };
  }

  const ext = path.extname(baseLower);
  if (BINARY_EXTENSIONS.has(ext)) {
    return { skip: true, reason: 'binary_ext' };
  }

  const isDockerfile = baseLower === 'dockerfile' || baseLower.startsWith('dockerfile.');
  const isReadme = baseLower.startsWith('readme');
  if (!ALLOWED_CODE_EXTENSIONS.has(ext) && !isDockerfile && !isReadme) {
    return { skip: true, reason: 'unsupported_ext' };
  }

  return { skip: false, reason: null };
}

export function isBinaryBuffer(buffer) {
  const sampleLength = Math.min(buffer.length, 4096);
  for (let i = 0; i < sampleLength; i += 1) {
    if (buffer[i] === 0) return true;
  }
  return false;
}

const SECRET_PATTERNS = [
  {
    name: 'private_key',
    regex: /-----BEGIN (?:RSA |EC |DSA |OPENSSH |PGP )?PRIVATE KEY-----[\s\S]*?-----END (?:RSA |EC |DSA |OPENSSH |PGP )?PRIVATE KEY-----/g,
    replace: '[REDACTED:PRIVATE_KEY]',
  },
  {
    name: 'anthropic_key',
    regex: /\bsk-ant-[A-Za-z0-9_-]{20,}\b/g,
    replace: '[REDACTED:ANTHROPIC_KEY]',
  },
  {
    name: 'openai_key',
    regex: /\bsk-(?:proj-)?[A-Za-z0-9_-]{24,}\b/g,
    replace: '[REDACTED:OPENAI_KEY]',
  },
  {
    name: 'aws_access_key',
    regex: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g,
    replace: '[REDACTED:AWS_ACCESS_KEY]',
  },
  {
    name: 'github_token',
    regex: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{30,}\b|\bgithub_pat_[A-Za-z0-9_]{30,}\b/g,
    replace: '[REDACTED:GITHUB_TOKEN]',
  },
  {
    name: 'slack_token',
    regex: /\bxox[baprs]-[A-Za-z0-9-]{20,}\b/g,
    replace: '[REDACTED:SLACK_TOKEN]',
  },
  {
    name: 'google_api_key',
    regex: /\bAIza[0-9A-Za-z_-]{35}\b/g,
    replace: '[REDACTED:GOOGLE_API_KEY]',
  },
  {
    name: 'jwt',
    regex: /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g,
    replace: '[REDACTED:JWT]',
  },
  {
    name: 'db_uri_credentials',
    regex: /\b((?:mongodb(?:\+srv)?|postgres(?:ql)?|mysql|rediss?):\/\/)([^:\s/@]+):([^@\s/]+)@/gi,
    replace: '$1[REDACTED:USER]:[REDACTED:PASSWORD]@',
  },
  {
    name: 'generic_secret_assignment',
    regex: /((?:["']?(?:api[_-]?key|secret|password|auth[_-]?token|access[_-]?token|client[_-]?secret|private[_-]?key|jwt[_-]?secret)["']?)\s*[:=]\s*["'])([^"'\r\n]{12,})(["'])/gi,
    replace: '$1[REDACTED:SECRET]$3',
  },
];

export function redactSecrets(content) {
  let text = content;
  let count = 0;

  for (const pattern of SECRET_PATTERNS) {
    text = text.replace(pattern.regex, (...args) => {
      count += 1;
      if (typeof pattern.replace === 'string' && pattern.replace.includes('$1')) {
        return pattern.replace.replace(/\$(\d)/g, (_, idx) => args[Number(idx)] ?? '');
      }
      return pattern.replace;
    });
  }

  return { text, redactedCount: count };
}
