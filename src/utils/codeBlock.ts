export interface EditorCodeSegment {
  type: 'code';
  key: string;
  rawStart: number;
  rawEnd: number;
  codeIndex: number;
  rawBlock: string;
  language: string;
  code: string;
}

export interface CodeBlockMatch {
  start: number;
  end: number;
  rawBlock: string;
  language: string;
  code: string;
}

export interface CodeLanguageOption {
  value: string;
  label: string;
}

export const CODE_LANGUAGE_OPTIONS: CodeLanguageOption[] = [
  { value: '', label: 'Plain Text' },
  { value: 'javascript', label: 'JavaScript' },
  { value: 'typescript', label: 'TypeScript' },
  { value: 'tsx', label: 'TSX / React' },
  { value: 'python', label: 'Python' },
  { value: 'bash', label: 'Bash / Shell' },
  { value: 'json', label: 'JSON' },
  { value: 'html', label: 'HTML' },
  { value: 'css', label: 'CSS' },
  { value: 'sql', label: 'SQL' },
  { value: 'rust', label: 'Rust' },
  { value: 'go', label: 'Go' },
  { value: 'java', label: 'Java' },
  { value: 'c', label: 'C' },
  { value: 'cpp', label: 'C++' },
  { value: 'csharp', label: 'C#' },
  { value: 'php', label: 'PHP' },
  { value: 'ruby', label: 'Ruby' },
  { value: 'yaml', label: 'YAML' },
  { value: 'toml', label: 'TOML' },
  { value: 'dockerfile', label: 'Dockerfile' },
  { value: 'markdown', label: 'Markdown' },
];

const LANGUAGE_ALIAS_MAP: Record<string, string> = {
  js: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  ts: 'typescript',
  py: 'python',
  sh: 'bash',
  shell: 'bash',
  zsh: 'bash',
  yml: 'yaml',
  md: 'markdown',
  'c++': 'cpp',
  cs: 'csharp',
  docker: 'dockerfile',
  txt: '',
  text: '',
  plaintext: '',
};

export function normalizeLanguageOption(language: string): string {
  const lower = language.trim().toLowerCase();
  if (lower in LANGUAGE_ALIAS_MAP) {
    return LANGUAGE_ALIAS_MAP[lower];
  }
  return lower;
}

export const DEFAULT_NEW_CODE_BLOCK = '```javascript\n```';

const OPENING_FENCE_RE = /^\s*(`{3,}|~{3,})([^\n]*)$/;

/**
 * Finds all closed fenced code blocks (```lang ... ``` or ~~~lang ... ~~~)
 * inside a slice of Markdown text, skipping `concept` diagram blocks.
 */
export function findCodeBlocksInSlice(
  fullMarkdown: string,
  sliceStart: number,
  sliceEnd: number,
): CodeBlockMatch[] {
  const slice = fullMarkdown.slice(sliceStart, sliceEnd);
  if (!slice.includes('```') && !slice.includes('~~~')) return [];

  const lines = slice.split('\n');
  const lineStarts: number[] = [];
  let offset = 0;
  for (const line of lines) {
    lineStarts.push(offset);
    offset += line.length + 1;
  }

  const matches: CodeBlockMatch[] = [];
  let i = 0;

  while (i < lines.length) {
    const openMatch = OPENING_FENCE_RE.exec(lines[i]);
    if (!openMatch) {
      i += 1;
      continue;
    }

    const fence = openMatch[1];
    const fenceChar = fence[0];
    const fenceLen = fence.length;
    const info = openMatch[2].trim();

    // CommonMark: backtick fence info strings cannot contain backticks (inline code)
    if (fenceChar === '`' && info.includes('`')) {
      i += 1;
      continue;
    }

    const language = info.split(/\s+/)[0] ?? '';

    // Find matching closing fence of at least `fenceLen` identical fence chars
    let closeIdx = -1;
    for (let j = i + 1; j < lines.length; j += 1) {
      const trimmed = lines[j].trim();
      if (
        trimmed.length >= fenceLen &&
        trimmed.split('').every((ch) => ch === fenceChar)
      ) {
        closeIdx = j;
        break;
      }
    }

    if (closeIdx === -1) {
      // Unclosed fence — leave as plain text
      i += 1;
      continue;
    }

    // Defensive check: concept diagrams are handled separately
    if (language.toLowerCase() === 'concept') {
      i = closeIdx + 1;
      continue;
    }

    const localStart = lineStarts[i];
    const localEnd = lineStarts[closeIdx] + lines[closeIdx].length;
    const rawBlock = slice.slice(localStart, localEnd);
    const code = lines.slice(i + 1, closeIdx).join('\n');

    matches.push({
      start: sliceStart + localStart,
      end: sliceStart + localEnd,
      rawBlock,
      language,
      code,
    });

    i = closeIdx + 1;
  }

  return matches;
}

/**
 * Serializes a language and code string into a valid CommonMark fenced code block,
 * automatically choosing a fence longer than any backtick run inside the code.
 */
export function serializeCodeBlock(language: string, code: string): string {
  const cleanCode = code.replace(/\r\n/g, '\n');
  const cleanLang = language.replace(/[\r\n`~\s]+/g, '').trim();

  let maxRun = 0;
  const runs = cleanCode.match(/`+/g);
  if (runs) {
    for (const run of runs) {
      if (run.length > maxRun) maxRun = run.length;
    }
  }

  const fence = '`'.repeat(Math.max(3, maxRun + 1));
  if (cleanCode.length === 0) {
    return `${fence}${cleanLang}\n${fence}`;
  }
  return `${fence}${cleanLang}\n${cleanCode}\n${fence}`;
}

export function replaceCodeBlockInMarkdown(
  markdown: string,
  segment: EditorCodeSegment,
  nextLanguage: string,
  nextCode: string,
): string {
  const serialized = serializeCodeBlock(nextLanguage, nextCode);
  return markdown.slice(0, segment.rawStart) + serialized + markdown.slice(segment.rawEnd);
}

export function deleteCodeBlockInMarkdown(
  markdown: string,
  segment: EditorCodeSegment,
): string {
  const before = markdown.slice(0, segment.rawStart).replace(/\n+$/, '');
  const after = markdown.slice(segment.rawEnd).replace(/^\n+/, '');
  if (!before) return after;
  if (!after) return before;
  return `${before}\n\n${after}`;
}
