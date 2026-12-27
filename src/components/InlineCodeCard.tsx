import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Code2,
  Copy,
  Trash2,
} from 'lucide-react';
import {
  CODE_LANGUAGE_OPTIONS,
  normalizeLanguageOption,
  type EditorCodeSegment,
} from '../utils/codeBlock';

interface InlineCodeCardProps {
  segment: EditorCodeSegment;
  onChangeCode: (nextLanguage: string, nextCode: string) => void;
  onDeleteCode: () => void;
  onCopyText?: (text: string, notice: string) => void;
}

/**
 * Inline interactive code block card rendered directly inside the unified single-note editor
 * (same visual pattern as Concept Diagrams and Tables) backed by standard Markdown code fences.
 */
export const InlineCodeCard: React.FC<InlineCodeCardProps> = ({
  segment,
  onChangeCode,
  onDeleteCode,
  onCopyText,
}) => {
  const [collapsed, setCollapsed] = useState(false);
  const [copied, setCopied] = useState(false);
  const [localCode, setLocalCode] = useState(segment.code);
  const lastEmittedCodeRef = useRef(segment.code);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  // Sync external updates (Sync v2, undo/redo, MCP updates) without disturbing local cursor
  useEffect(() => {
    if (segment.code !== lastEmittedCodeRef.current) {
      lastEmittedCodeRef.current = segment.code;
      setLocalCode(segment.code);
    }
  }, [segment.code]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const normalizedLang = normalizeLanguageOption(segment.language);
  const languageOptions = useMemo(() => {
    const known = CODE_LANGUAGE_OPTIONS.some((opt) => opt.value === normalizedLang);
    if (known || !normalizedLang) return CODE_LANGUAGE_OPTIONS;
    return [
      ...CODE_LANGUAGE_OPTIONS,
      { value: normalizedLang, label: segment.language || normalizedLang },
    ];
  }, [normalizedLang, segment.language]);

  const lines = useMemo(() => localCode.split('\n'), [localCode]);
  const lineCount = lines.length;
  const visibleRows = Math.max(3, lineCount);

  const commitCode = (nextCode: string, nextLang = segment.language) => {
    lastEmittedCodeRef.current = nextCode;
    setLocalCode(nextCode);
    onChangeCode(nextLang, nextCode);
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(localCode);
      setCopied(true);
      onCopyText?.(localCode, `Copied Code ${segment.codeIndex} to clipboard.`);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard blocked
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    const el = e.currentTarget;
    const start = el.selectionStart;
    const end = el.selectionEnd;

    // Tab / Shift+Tab indentation inside code blocks
    if (e.key === 'Tab') {
      e.preventDefault();
      if (start === end && !e.shiftKey) {
        const next = localCode.slice(0, start) + '  ' + localCode.slice(end);
        commitCode(next);
        requestAnimationFrame(() => {
          el.selectionStart = el.selectionEnd = start + 2;
        });
        return;
      }

      // Multi-line or Shift+Tab indent/outdent
      const lineStart = localCode.lastIndexOf('\n', start - 1) + 1;
      const lineEndIdx = localCode.indexOf('\n', end);
      const blockEnd = lineEndIdx === -1 ? localCode.length : lineEndIdx;
      const selectedBlock = localCode.slice(lineStart, blockEnd);
      const blockLines = selectedBlock.split('\n');

      let deltaFirst = 0;
      let deltaTotal = 0;
      const transformed = blockLines.map((line, idx) => {
        if (e.shiftKey) {
          if (line.startsWith('  ')) {
            if (idx === 0) deltaFirst = -2;
            deltaTotal -= 2;
            return line.slice(2);
          }
          if (line.startsWith('\t') || line.startsWith(' ')) {
            if (idx === 0) deltaFirst = -1;
            deltaTotal -= 1;
            return line.slice(1);
          }
          return line;
        }
        if (idx === 0) deltaFirst = 2;
        deltaTotal += 2;
        return '  ' + line;
      });

      const next =
        localCode.slice(0, lineStart) + transformed.join('\n') + localCode.slice(blockEnd);
      commitCode(next);
      requestAnimationFrame(() => {
        el.selectionStart = Math.max(lineStart, start + deltaFirst);
        el.selectionEnd = Math.max(el.selectionStart, end + deltaTotal);
      });
      return;
    }

    // Enter preserves current line's leading indentation
    if (e.key === 'Enter' && !e.metaKey && !e.ctrlKey && !e.altKey) {
      const lineStart = localCode.lastIndexOf('\n', start - 1) + 1;
      const currentLineBeforeCursor = localCode.slice(lineStart, start);
      const indentMatch = /^([ \t]+)/.exec(currentLineBeforeCursor);
      if (indentMatch) {
        e.preventDefault();
        const indent = indentMatch[1];
        const next = localCode.slice(0, start) + '\n' + indent + localCode.slice(end);
        const nextPos = start + 1 + indent.length;
        commitCode(next);
        requestAnimationFrame(() => {
          el.selectionStart = el.selectionEnd = nextPos;
        });
      }
    }
  };

  return (
    <div
      data-testid={`editor-code-card-${segment.codeIndex}`}
      className="my-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 overflow-hidden shrink-0"
    >
      {/* Card Header */}
      <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-slate-200/70 dark:border-slate-800/80">
        <button
          type="button"
          onClick={() => setCollapsed((prev) => !prev)}
          aria-expanded={!collapsed}
          aria-label={`Toggle Code ${segment.codeIndex} section`}
          className="flex-1 min-w-0 flex items-center gap-2 text-left text-xs font-medium text-slate-800 dark:text-slate-100 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors"
        >
          {collapsed ? (
            <ChevronRight className="w-4 h-4 shrink-0 text-slate-500" />
          ) : (
            <ChevronDown className="w-4 h-4 shrink-0 text-indigo-600 dark:text-indigo-400" />
          )}
          <Code2 className="w-3.5 h-3.5 shrink-0 text-indigo-600 dark:text-indigo-400" />
          <span className="font-semibold whitespace-nowrap shrink-0">
            Code {segment.codeIndex}
          </span>
          <span className="text-[11px] text-slate-400 dark:text-slate-500 tabular-nums shrink-0">
            ({lineCount} {lineCount === 1 ? 'line' : 'lines'})
          </span>
        </button>

        <div className="flex items-center gap-1.5 shrink-0">
          <select
            aria-label={`Code ${segment.codeIndex} language`}
            value={normalizedLang}
            onChange={(e) => {
              const nextLang = e.target.value;
              onChangeCode(nextLang, localCode);
            }}
            className="px-2 py-1 text-[11px] font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-1 focus:ring-indigo-500/60"
          >
            {languageOptions.map((opt) => (
              <option key={opt.value || '__plain__'} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => void handleCopy()}
            aria-label={`Copy Code ${segment.codeIndex}`}
            title="Copy code"
            className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors"
          >
            {copied ? (
              <>
                <Check className="w-3 h-3 text-emerald-500" />
                <span className="hidden sm:inline text-emerald-600 dark:text-emerald-400">
                  Copied
                </span>
              </>
            ) : (
              <>
                <Copy className="w-3 h-3" />
                <span className="hidden sm:inline">Copy</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onDeleteCode}
            aria-label={`Delete Code ${segment.codeIndex}`}
            title="Delete code section"
            className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Code Editor Surface */}
      {!collapsed && (
        <div
          className="flex bg-[#121a33] dark:bg-[#080f24] text-[#F3F4F4] overflow-hidden"
          onClick={() => textareaRef.current?.focus()}
        >
          {/* Line Numbers Gutter */}
          <div
            aria-hidden="true"
            className="select-none shrink-0 py-3 pl-3 pr-2.5 text-right font-mono text-[13px] leading-6 text-slate-500 border-r border-slate-800/80 bg-[#0e152b] dark:bg-[#060c1d] tabular-nums"
          >
            {Array.from({ length: visibleRows }, (_, idx) => (
              <div key={idx}>{idx + 1}</div>
            ))}
          </div>

          {/* Monospace Code Textarea */}
          <textarea
            ref={textareaRef}
            aria-label={`Code ${segment.codeIndex} editor`}
            value={localCode}
            rows={visibleRows}
            wrap="off"
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            autoComplete="off"
            placeholder="// Write or paste programming code here..."
            onChange={(e) => commitCode(e.target.value)}
            onKeyDown={handleKeyDown}
            style={{ height: `${visibleRows * 24 + 24}px` }}
            className="flex-1 min-w-0 py-3 px-3.5 bg-transparent font-mono text-[13px] leading-6 text-[#F3F4F4] placeholder:text-slate-500 focus:outline-none resize-none overflow-y-hidden overflow-x-auto whitespace-pre"
          />
        </div>
      )}
    </div>
  );
};
