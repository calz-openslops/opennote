import {
  splitMarkdownIntoEditorSegments,
  type EditorDiagramSegment,
  type EditorTextSegment,
} from './diagram';
import {
  findCodeBlocksInSlice,
  type CodeBlockMatch,
  type EditorCodeSegment,
} from './codeBlock';

export type TableColumnAlign = 'left' | 'center' | 'right';

export interface TableData {
  headers: string[];
  alignments: TableColumnAlign[];
  rows: string[][];
}

export interface EditorTableSegment {
  type: 'table';
  key: string;
  rawStart: number;
  rawEnd: number;
  tableIndex: number;
  rawBlock: string;
  table: TableData;
}

export type UnifiedEditorSegment =
  | EditorTextSegment
  | EditorDiagramSegment
  | EditorTableSegment
  | EditorCodeSegment;

const SEPARATOR_LINE_RE = /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*$/;
const SINGLE_COL_SEP_RE = /^\s*\|\s*:?-{3,}:?\s*\|\s*$/;

function splitPipeCells(line: string): string[] {
  let trimmed = line.trim();
  if (trimmed.startsWith('|')) trimmed = trimmed.slice(1);
  if (trimmed.endsWith('|') && !trimmed.endsWith('\\|')) trimmed = trimmed.slice(0, -1);

  const cells: string[] = [];
  let cur = '';
  for (let i = 0; i < trimmed.length; i += 1) {
    const ch = trimmed[i];
    if (ch === '\\' && trimmed[i + 1] === '|') {
      cur += '|';
      i += 1;
    } else if (ch === '|') {
      cells.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  cells.push(cur.trim());
  return cells;
}

function parseAlignments(sepLine: string, colCount: number): TableColumnAlign[] {
  const rawCells = splitPipeCells(sepLine);
  const out: TableColumnAlign[] = [];
  for (let i = 0; i < colCount; i += 1) {
    const token = (rawCells[i] ?? '---').trim();
    const startsColon = token.startsWith(':');
    const endsColon = token.endsWith(':');
    if (startsColon && endsColon) {
      out.push('center');
    } else if (endsColon) {
      out.push('right');
    } else {
      out.push('left');
    }
  }
  return out;
}

function isSeparatorLine(line: string): boolean {
  return SEPARATOR_LINE_RE.test(line) || SINGLE_COL_SEP_RE.test(line);
}

function normalizeRow(cells: string[], colCount: number): string[] {
  const out = cells.slice(0, colCount);
  while (out.length < colCount) {
    out.push('');
  }
  return out;
}

export function parseMarkdownTableBlock(rawBlock: string): TableData | null {
  const lines = rawBlock.split('\n');
  if (lines.length < 2) return null;
  if (!lines[0].includes('|') || !isSeparatorLine(lines[1])) return null;

  const headers = splitPipeCells(lines[0]);
  if (headers.length === 0) return null;
  const colCount = headers.length;
  const alignments = parseAlignments(lines[1], colCount);
  const rows: string[][] = [];

  for (let i = 2; i < lines.length; i += 1) {
    if (!lines[i].trim()) break;
    rows.push(normalizeRow(splitPipeCells(lines[i]), colCount));
  }

  return { headers, alignments, rows };
}

function escapeCell(value: string): string {
  return value.replace(/\r?\n/g, ' ').replace(/\|/g, '\\|').trim();
}

export function serializeMarkdownTable(table: TableData): string {
  const colCount = Math.max(1, table.headers.length);
  const headers = normalizeRow(table.headers, colCount).map(escapeCell);
  const sep = Array.from({ length: colCount }, (_, i) => {
    const align = table.alignments[i] ?? 'left';
    if (align === 'center') return ':---:';
    if (align === 'right') return '---:';
    return '---';
  });
  const lines = [
    `| ${headers.join(' | ')} |`,
    `| ${sep.join(' | ')} |`,
    ...table.rows.map((row) => {
      const cells = normalizeRow(row, colCount).map(escapeCell);
      return `| ${cells.join(' | ')} |`;
    }),
  ];
  return lines.join('\n');
}

interface TableMatch {
  start: number;
  end: number;
  rawBlock: string;
  table: TableData;
}

/**
 * Finds all valid GFM Markdown tables inside a slice of markdown text,
 * ignoring any content inside fenced code blocks (```...``` or ~~~...~~~).
 */
function findTablesInSlice(
  fullMarkdown: string,
  sliceStart: number,
  sliceEnd: number,
  excludedRanges: Array<{ start: number; end: number }> = [],
): TableMatch[] {
  const slice = fullMarkdown.slice(sliceStart, sliceEnd);
  if (!slice.includes('|')) return [];

  const isExcluded = (absPos: number): boolean =>
    excludedRanges.some((r) => absPos >= r.start && absPos < r.end);

  const lineStarts: number[] = [];
  const lines = slice.split('\n');
  let offset = 0;
  for (const line of lines) {
    lineStarts.push(offset);
    offset += line.length + 1;
  }

  const matches: TableMatch[] = [];
  let inFence = false;
  let i = 0;

  while (i < lines.length) {
    const absLineStart = sliceStart + lineStarts[i];
    if (isExcluded(absLineStart)) {
      i += 1;
      continue;
    }

    const line = lines[i];
    if (/^\s*(```|~~~)/.test(line)) {
      inFence = !inFence;
      i += 1;
      continue;
    }

    if (
      !inFence &&
      i + 1 < lines.length &&
      !isExcluded(sliceStart + lineStarts[i + 1]) &&
      line.includes('|') &&
      isSeparatorLine(lines[i + 1])
    ) {
      const startLineIdx = i;
      let endLineIdx = i + 1;
      while (
        endLineIdx + 1 < lines.length &&
        !isExcluded(sliceStart + lineStarts[endLineIdx + 1]) &&
        lines[endLineIdx + 1].trim().length > 0 &&
        lines[endLineIdx + 1].includes('|') &&
        !/^\s*(```|~~~)/.test(lines[endLineIdx + 1])
      ) {
        endLineIdx += 1;
      }

      const localStart = lineStarts[startLineIdx];
      const localEnd = lineStarts[endLineIdx] + lines[endLineIdx].length;
      const rawBlock = slice.slice(localStart, localEnd);
      const parsed = parseMarkdownTableBlock(rawBlock);
      if (parsed) {
        matches.push({
          start: sliceStart + localStart,
          end: sliceStart + localEnd,
          rawBlock,
          table: parsed,
        });
        i = endLineIdx + 1;
        continue;
      }
    }

    i += 1;
  }

  return matches;
}

function computeTextBounds(
  markdown: string,
  rawStart: number,
  rawEnd: number,
  hasPrevBlock: boolean,
  hasNextBlock: boolean,
): { displayStart: number; displayEnd: number; text: string } {
  let displayStart = rawStart;
  let displayEnd = rawEnd;

  if (hasPrevBlock) {
    let removed = 0;
    while (displayStart < displayEnd && markdown[displayStart] === '\n' && removed < 2) {
      displayStart += 1;
      removed += 1;
    }
  }

  if (hasNextBlock) {
    let removed = 0;
    while (displayEnd > displayStart && markdown[displayEnd - 1] === '\n' && removed < 2) {
      displayEnd -= 1;
      removed += 1;
    }
  }

  return {
    displayStart,
    displayEnd,
    text: markdown.slice(displayStart, displayEnd),
  };
}

/**
 * Splits a Markdown document into alternating editable prose segments,
 * live Concept Diagram blocks, live interactive Table blocks, and live
 * programming Code blocks, keeping exact character offsets into the source.
 */
export function splitMarkdownIntoUnifiedSegments(markdown: string): UnifiedEditorSegment[] {
  const baseSegments = splitMarkdownIntoEditorSegments(markdown);

  type BlockItem =
    | { kind: 'diagram'; seg: EditorDiagramSegment }
    | { kind: 'table'; match: TableMatch }
    | { kind: 'code'; match: CodeBlockMatch };

  const blocks: BlockItem[] = [];

  for (const seg of baseSegments) {
    if (seg.type === 'diagram') {
      blocks.push({ kind: 'diagram', seg });
    } else {
      const codeMatches = findCodeBlocksInSlice(markdown, seg.rawStart, seg.rawEnd);
      const tableMatches = findTablesInSlice(markdown, seg.rawStart, seg.rawEnd, codeMatches);
      for (const c of codeMatches) {
        blocks.push({ kind: 'code', match: c });
      }
      for (const m of tableMatches) {
        blocks.push({ kind: 'table', match: m });
      }
    }
  }

  if (blocks.length === 0) {
    return baseSegments;
  }

  const getBlockStart = (blk: BlockItem): number =>
    blk.kind === 'diagram' ? blk.seg.rawStart : blk.match.start;
  const getBlockEnd = (blk: BlockItem): number =>
    blk.kind === 'diagram' ? blk.seg.rawEnd : blk.match.end;

  blocks.sort((a, b) => getBlockStart(a) - getBlockStart(b));

  const unified: UnifiedEditorSegment[] = [];
  let cursor = 0;
  let tableCounter = 0;
  let codeCounter = 0;

  blocks.forEach((blk, idx) => {
    const blkStart = getBlockStart(blk);
    const blkEnd = getBlockEnd(blk);
    if (blkStart < cursor) return;

    const hasPrev = idx > 0;
    const bounds = computeTextBounds(markdown, cursor, blkStart, hasPrev, true);

    if (idx === 0 || bounds.text.length > 0 || blkStart > cursor) {
      unified.push({
        type: 'text',
        key: `text-${idx}`,
        rawStart: cursor,
        rawEnd: blkStart,
        displayStart: bounds.displayStart,
        displayEnd: bounds.displayEnd,
        text: bounds.text,
        hasPrevDiagram: hasPrev,
        hasNextDiagram: true,
      });
    }

    if (blk.kind === 'diagram') {
      unified.push(blk.seg);
    } else if (blk.kind === 'table') {
      tableCounter += 1;
      unified.push({
        type: 'table',
        key: `table-${tableCounter}`,
        rawStart: blk.match.start,
        rawEnd: blk.match.end,
        tableIndex: tableCounter,
        rawBlock: blk.match.rawBlock,
        table: blk.match.table,
      });
    } else {
      codeCounter += 1;
      unified.push({
        type: 'code',
        key: `code-${codeCounter}`,
        rawStart: blk.match.start,
        rawEnd: blk.match.end,
        codeIndex: codeCounter,
        rawBlock: blk.match.rawBlock,
        language: blk.match.language,
        code: blk.match.code,
      });
    }

    cursor = blkEnd;
  });

  // Always include a trailing prose segment so users can click below the last embedded block and type
  const tailBounds = computeTextBounds(markdown, cursor, markdown.length, true, false);
  unified.push({
    type: 'text',
    key: `text-${blocks.length}`,
    rawStart: cursor,
    rawEnd: markdown.length,
    displayStart: tailBounds.displayStart,
    displayEnd: tailBounds.displayEnd,
    text: tailBounds.text,
    hasPrevDiagram: true,
    hasNextDiagram: false,
  });

  return unified;
}

export function replaceTableInMarkdown(
  markdown: string,
  segment: EditorTableSegment,
  nextTable: TableData,
): string {
  const serialized = serializeMarkdownTable(nextTable);
  return markdown.slice(0, segment.rawStart) + serialized + markdown.slice(segment.rawEnd);
}

export function deleteTableInMarkdown(
  markdown: string,
  segment: EditorTableSegment,
): string {
  const before = markdown.slice(0, segment.rawStart).replace(/\n+$/, '');
  const after = markdown.slice(segment.rawEnd).replace(/^\n+/, '');
  if (!before) return after;
  if (!after) return before;
  return `${before}\n\n${after}`;
}
