import { parseMarkdownBlocks, type MarkdownBlock } from './markdown';

export interface RichJsonMark {
  type: string;
  attrs?: Record<string, unknown>;
}

export interface RichJsonNode {
  type?: string;
  attrs?: Record<string, unknown>;
  content?: RichJsonNode[];
  marks?: RichJsonMark[];
  text?: string;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function escapeAttr(text: string): string {
  return escapeHtml(text).replace(/'/g, '&#39;');
}

/**
 * Converts inline Markdown (bold, italic, underline, highlight, strike, code, links)
 * to safe semantic HTML for TipTap, supporting nested formatting cleanly.
 */
export function inlineMarkdownToHtml(raw: string): string {
  // Handle code spans first so markers inside `...` are never parsed as formatting
  const codeParts = raw.split(/(`[^`]+`)/g);
  return codeParts
    .map((part) => {
      if (part.startsWith('`') && part.endsWith('`') && part.length >= 2) {
        return `<code>${escapeHtml(part.slice(1, -1))}</code>`;
      }
      return convertInlineFormattedText(part);
    })
    .join('');
}

function convertInlineFormattedText(text: string): string {
  // Temporarily protect valid <u>...</u> tags before escaping HTML
  const U_OPEN = '\u0001UOPEN\u0001';
  const U_CLOSE = '\u0001UCLOSE\u0001';
  let s = text.replace(/<u>([\s\S]*?)<\/u>/gi, `${U_OPEN}$1${U_CLOSE}`);
  s = escapeHtml(s);
  s = s.replaceAll(U_OPEN, '<u>').replaceAll(U_CLOSE, '</u>');

  // Links: [label](url)
  s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+|mailto:[^)\s]+)\)/g, (_m, label, href) => {
    return `<a href="${escapeAttr(href)}">${label}</a>`;
  });

  // Highlight: ==text==
  s = s.replace(/==([^=\n]+)==/g, '<mark>$1</mark>');
  // Bold: **text**
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  // Strikethrough: ~~text~~
  s = s.replace(/~~([^~]+)~~/g, '<s>$1</s>');
  // Italic: *text* (avoid matching inside bold or stray asterisks)
  s = s.replace(/(?<!\*)\*([^*\n]+)\*(?!\*)/g, '<em>$1</em>');

  return s;
}

function alignAttr(align?: 'left' | 'center' | 'right'): string {
  if (!align || align === 'left') return '';
  return ` style="text-align: ${align}"`;
}

function renderListItemsHtml(
  items: Array<{ text: string; checked?: boolean; num?: number; depth?: number }>,
  ordered: boolean,
): string {
  const isTaskList = items.some((i) => typeof i.checked === 'boolean');
  if (isTaskList) {
    const liHtml = items
      .map((item) => {
        const checked = Boolean(item.checked);
        return `<li data-type="taskItem" data-checked="${checked ? 'true' : 'false'}"><p>${inlineMarkdownToHtml(item.text)}</p></li>`;
      })
      .join('');
    return `<ul data-type="taskList">${liHtml}</ul>`;
  }

  // Group nested list items cleanly by depth
  const buildNested = (
    list: Array<{ text: string; num?: number; depth?: number }>,
    startIndex: number,
    baseDepth: number,
  ): { html: string; nextIndex: number } => {
    const parts: string[] = [];
    let i = startIndex;
    while (i < list.length) {
      const depth = list[i].depth ?? 0;
      if (depth < baseDepth) break;
      if (depth > baseDepth) {
        const nested = buildNested(list, i, depth);
        if (parts.length > 0) {
          parts[parts.length - 1] = parts[parts.length - 1].replace(
            /<\/li>$/,
            `${nested.html}</li>`,
          );
        } else {
          parts.push(`<li>${nested.html}</li>`);
        }
        i = nested.nextIndex;
        continue;
      }
      parts.push(`<li><p>${inlineMarkdownToHtml(list[i].text)}</p></li>`);
      i += 1;
    }

    const firstNum = ordered ? list[startIndex]?.num : undefined;
    const tag = ordered ? 'ol' : 'ul';
    const startAttr = ordered && firstNum && firstNum !== 1 ? ` start="${firstNum}"` : '';
    return {
      html: `<${tag}${startAttr}>${parts.join('')}</${tag}>`,
      nextIndex: i,
    };
  };

  return buildNested(items, 0, items[0]?.depth ?? 0).html;
}

function renderBlockToHtml(block: MarkdownBlock, align?: 'left' | 'center' | 'right'): string {
  switch (block.type) {
    case 'heading': {
      const lvl = Math.min(4, Math.max(1, block.level));
      return `<h${lvl}${alignAttr(align)}>${inlineMarkdownToHtml(block.text)}</h${lvl}>`;
    }
    case 'paragraph': {
      if (/^<br\s*\/?>$/i.test(block.text.trim())) {
        return '<p></p>';
      }
      const lines = block.text.split('\n').map((l) => inlineMarkdownToHtml(l));
      return `<p${alignAttr(align)}>${lines.join('<br>')}</p>`;
    }
    case 'blockquote': {
      const inner = block.lines
        .map((l) => `<p>${inlineMarkdownToHtml(l)}</p>`)
        .join('');
      return `<blockquote>${inner}</blockquote>`;
    }
    case 'code': {
      const langClass = block.lang ? ` class="language-${escapeAttr(block.lang)}"` : '';
      return `<pre><code${langClass}>${escapeHtml(block.code)}</code></pre>`;
    }
    case 'list':
      return renderListItemsHtml(block.items, block.ordered);
    case 'aligned':
      return block.blocks.map((child) => renderBlockToHtml(child, block.align)).join('');
    case 'hr':
      return '<hr>';
    default:
      return '';
  }
}

/**
 * Converts a Markdown prose segment into clean semantic HTML for TipTap v3.
 */
export function markdownSegmentToHtml(markdown: string): string {
  if (!markdown.trim()) {
    return '<p></p>';
  }
  const blocks = parseMarkdownBlocks(markdown);
  if (blocks.length === 0) {
    return '<p></p>';
  }
  return blocks.map((b) => renderBlockToHtml(b)).join('');
}

function serializeInlineNodes(nodes?: RichJsonNode[]): string {
  if (!nodes || nodes.length === 0) return '';
  return nodes
    .map((node) => {
      if (node.type === 'hardBreak') {
        return '\n';
      }
      if (node.type !== 'text') {
        return serializeInlineNodes(node.content);
      }
      const rawText = node.text ?? '';
      const marks = node.marks ?? [];
      if (!rawText || marks.length === 0) return rawText;

      // Keep leading/trailing whitespace outside Markdown emphasis markers so round-trips stay valid
      const leadMatch = rawText.match(/^\s*/);
      const trailMatch = rawText.match(/\s*$/);
      const leading = leadMatch ? leadMatch[0] : '';
      const trailing = trailMatch ? trailMatch[0] : '';
      let out = rawText.slice(leading.length, rawText.length - trailing.length);
      if (!out) return rawText;

      // Apply code mark innermost, then link, then stylistic marks deterministically
      const hasMark = (t: string) => marks.some((m) => m.type === t);
      const linkMark = marks.find((m) => m.type === 'link');

      if (hasMark('code')) {
        out = `\`${out}\``;
      }
      if (linkMark && typeof linkMark.attrs?.href === 'string' && linkMark.attrs.href) {
        out = `[${out}](${linkMark.attrs.href})`;
      }
      if (hasMark('underline')) {
        out = `<u>${out}</u>`;
      }
      if (hasMark('italic')) {
        out = `*${out}*`;
      }
      if (hasMark('bold')) {
        out = `**${out}**`;
      }
      if (hasMark('strike')) {
        out = `~~${out}~~`;
      }
      if (hasMark('highlight')) {
        out = `==${out}==`;
      }
      return `${leading}${out}${trailing}`;
    })
    .join('');
}

function wrapAlignmentIfNeeded(markdown: string, textAlign?: unknown): string {
  if (textAlign === 'center' || textAlign === 'right') {
    return `<div align="${textAlign}">\n${markdown}\n</div>`;
  }
  return markdown;
}

function serializeListNode(node: RichJsonNode, depth = 0): string {
  const indent = '  '.repeat(depth);
  const items = node.content ?? [];
  const startNum =
    node.type === 'orderedList' && typeof node.attrs?.start === 'number'
      ? Math.max(1, node.attrs.start)
      : 1;

  const lines: string[] = [];
  items.forEach((item, idx) => {
    const children = item.content ?? [];
    const firstBlock = children[0];
    const firstText = firstBlock ? serializeInlineNodes(firstBlock.content) : '';

    let prefix = '- ';
    if (node.type === 'orderedList') {
      prefix = `${startNum + idx}. `;
    } else if (node.type === 'taskList' || item.type === 'taskItem') {
      const checked = Boolean(item.attrs?.checked);
      prefix = checked ? '- [x] ' : '- [ ] ';
    }

    lines.push(`${indent}${prefix}${firstText}`);

    for (let c = 1; c < children.length; c += 1) {
      const child = children[c];
      if (
        child.type === 'bulletList' ||
        child.type === 'orderedList' ||
        child.type === 'taskList'
      ) {
        lines.push(serializeListNode(child, depth + 1));
      } else {
        const extra = serializeBlockNode(child);
        if (extra) {
          lines.push(`${indent}  ${extra}`);
        }
      }
    }
  });

  return lines.join('\n');
}

function serializeBlockNode(node: RichJsonNode): string {
  switch (node.type) {
    case 'heading': {
      const level =
        typeof node.attrs?.level === 'number'
          ? Math.min(6, Math.max(1, node.attrs.level))
          : 1;
      const text = serializeInlineNodes(node.content);
      const md = `${'#'.repeat(level)} ${text}`.trimEnd();
      return wrapAlignmentIfNeeded(md, node.attrs?.textAlign);
    }
    case 'paragraph': {
      const text = serializeInlineNodes(node.content);
      if (!text) return '';
      return wrapAlignmentIfNeeded(text, node.attrs?.textAlign);
    }
    case 'bulletList':
    case 'orderedList':
    case 'taskList':
      return serializeListNode(node, 0);
    case 'blockquote': {
      const inner = (node.content ?? [])
        .map((c) => serializeBlockNode(c))
        .filter(Boolean)
        .join('\n')
        .split('\n')
        .map((l) => `> ${l}`)
        .join('\n');
      return inner;
    }
    case 'codeBlock': {
      const lang = typeof node.attrs?.language === 'string' ? node.attrs.language : '';
      const code = (node.content ?? []).map((c) => c.text ?? '').join('');
      return `\`\`\`${lang}\n${code}\n\`\`\``;
    }
    case 'horizontalRule':
      return '---';
    default:
      return serializeInlineNodes(node.content);
  }
}

/**
 * Serializes a TipTap / ProseMirror JSON document cleanly back to standard Markdown.
 */
export function tiptapJsonToMarkdown(doc: RichJsonNode): string {
  const blocks = doc.content ?? [];
  if (blocks.length === 0) return '';
  if (
    blocks.length === 1 &&
    blocks[0].type === 'paragraph' &&
    (!blocks[0].content || blocks[0].content.length === 0)
  ) {
    return '';
  }

  const serialized: string[] = [];
  for (const block of blocks) {
    if (block.type === 'paragraph') {
      const text = serializeInlineNodes(block.content);
      if (!text) {
        serialized.push('<br>');
      } else {
        serialized.push(wrapAlignmentIfNeeded(text, block.attrs?.textAlign));
      }
      continue;
    }
    const out = serializeBlockNode(block);
    serialized.push(out);
  }

  const hasRealContent = serialized.some((s) => s !== '<br>' && s.trim().length > 0);
  if (!hasRealContent) return '';
  return serialized.join('\n\n');
}
