import React, {
  forwardRef,
  useCallback,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { Editor } from '@tiptap/react';
import {
  ChevronDown,
  ChevronRight,
  Code2,
  Copy,
  Edit3,
  Shapes,
  Trash2,
} from 'lucide-react';
import type { ConceptDiagram, ThemeMode } from '../types';
import { applyTextSegmentEdit, type EditorTextSegment } from '../utils/diagram';
import {
  deleteCodeBlockInMarkdown,
  replaceCodeBlockInMarkdown,
} from '../utils/codeBlock';
import {
  deleteTableInMarkdown,
  replaceTableInMarkdown,
  splitMarkdownIntoUnifiedSegments,
} from '../utils/table';
import { ConceptCanvas } from './ConceptCanvas';
import { InlineCodeCard } from './InlineCodeCard';
import { InlineTableCard } from './InlineTableCard';
import {
  EMPTY_RICH_FORMAT_STATE,
  RichTextSegment,
  areFormatStatesEqual,
  readEditorFormatState,
  type RichFormatState,
} from './RichTextSegment';

export interface SegmentedMarkdownEditorHandle {
  focusGlobalRange: (globalStart: number, globalEnd?: number) => void;
  getGlobalSelection: () => { start: number; end: number };
  getSelectedPlainText: () => string;
  toggleHeading: (level: 1 | 2) => void;
  toggleBold: () => void;
  toggleItalic: () => void;
  toggleUnderline: () => void;
  toggleHighlight: () => void;
  toggleCode: () => void;
  toggleBulletList: () => void;
  toggleOrderedList: () => void;
  toggleTaskList: () => void;
  setTextAlign: (align: 'left' | 'center' | 'right') => void;
  insertText: (text: string) => void;
  insertBlockMarkdown: (rawBlock: string) => void;
  undo: () => boolean;
  redo: () => boolean;
}

interface SegmentedMarkdownEditorProps {
  content: string;
  theme: ThemeMode;
  editorFontClass: string;
  fontSize: number;
  onChangeContent: (
    nextContent: string,
    cursorStart: number,
    cursorEnd: number,
  ) => void;
  onFormatStateChange?: (state: RichFormatState) => void;
  onUndo: () => void;
  onRedo: () => void;
  onContextMenuRich?: (
    e: React.MouseEvent,
    selectedText: string,
    editor: Editor,
  ) => void;
  onEditDiagram: (diagram: ConceptDiagram) => void;
  onDeleteDiagram: (diagramId: string) => void;
  onContextMenuDiagram?: (e: React.MouseEvent, diagram: ConceptDiagram) => void;
  onCopyText?: (text: string, notice: string) => void;
}

export const SegmentedMarkdownEditor = forwardRef<
  SegmentedMarkdownEditorHandle,
  SegmentedMarkdownEditorProps
>(
  (
    {
      content,
      theme,
      editorFontClass,
      fontSize,
      onChangeContent,
      onFormatStateChange,
      onUndo,
      onRedo,
      onContextMenuRich,
      onEditDiagram,
      onDeleteDiagram,
      onContextMenuDiagram,
      onCopyText,
    },
    ref,
  ) => {
    const segments = useMemo(
      () => splitMarkdownIntoUnifiedSegments(content),
      [content],
    );
    const hasEmbeddedBlocks = useMemo(
      () =>
        segments.some(
          (s) => s.type === 'diagram' || s.type === 'table' || s.type === 'code',
        ),
      [segments],
    );

    const editorsMapRef = useRef<Map<string, Editor>>(new Map());
    const activeSegmentKeyRef = useRef<string | null>(null);
    const contentRef = useRef(content);
    contentRef.current = content;
    const segmentsRef = useRef(segments);
    segmentsRef.current = segments;

    // Distinguish local edits inside this editor from external content updates (Sync v2, MCP, Undo/Redo)
    const lastLocalContentRef = useRef<string | null>(content);
    const externalSyncRevRef = useRef(0);
    if (content !== lastLocalContentRef.current) {
      lastLocalContentRef.current = content;
      externalSyncRevRef.current += 1;
    }
    const externalSyncRev = externalSyncRevRef.current;

    const pointerDownPosRef = useRef<{ x: number; y: number } | null>(null);
    const onChangeContentRef = useRef(onChangeContent);
    onChangeContentRef.current = onChangeContent;
    const onContextMenuRichRef = useRef(onContextMenuRich);
    onContextMenuRichRef.current = onContextMenuRich;

    const [collapsedDiagramKeys, setCollapsedDiagramKeys] = useState<Set<string>>(
      () => new Set(),
    );
    const [codeExpandedKeys, setCodeExpandedKeys] = useState<Set<string>>(
      () => new Set(),
    );

    const registerEditor = useCallback((key: string, editor: Editor | null) => {
      if (editor) {
        editorsMapRef.current.set(key, editor);
      } else {
        editorsMapRef.current.delete(key);
      }
    }, []);

    const getActiveEditor = useCallback((): Editor | null => {
      const currentKey = activeSegmentKeyRef.current;
      if (currentKey) {
        const found = editorsMapRef.current.get(currentKey);
        if (found && !found.isDestroyed) return found;
      }
      const textSegs = segmentsRef.current.filter(
        (s): s is EditorTextSegment => s.type === 'text',
      );
      const last = textSegs[textSegs.length - 1];
      if (last) {
        const found = editorsMapRef.current.get(last.key);
        if (found && !found.isDestroyed) return found;
      }
      return null;
    }, []);

    const getActiveTextSegment = useCallback((): EditorTextSegment | null => {
      const textSegs = segmentsRef.current.filter(
        (s): s is EditorTextSegment => s.type === 'text',
      );
      if (textSegs.length === 0) return null;
      const currentKey = activeSegmentKeyRef.current;
      if (currentKey) {
        const matched = textSegs.find((s) => s.key === currentKey);
        if (matched) return matched;
      }
      return textSegs[textSegs.length - 1];
    }, []);

    const runOnActiveEditor = useCallback(
      (fn: (editor: Editor) => void) => {
        const ed = getActiveEditor();
        if (!ed) return;
        fn(ed);
        onFormatStateChange?.(readEditorFormatState(ed));
      },
      [getActiveEditor, onFormatStateChange],
    );

    useImperativeHandle(
      ref,
      () => ({
        focusGlobalRange: () => {
          const ed = getActiveEditor();
          ed?.commands.focus();
        },
        getGlobalSelection: () => {
          const seg = getActiveTextSegment();
          const pos = seg ? seg.displayEnd : contentRef.current.length;
          return { start: pos, end: pos };
        },
        getSelectedPlainText: () => {
          const ed = getActiveEditor();
          if (!ed) return '';
          const { from, to } = ed.state.selection;
          return from === to ? '' : ed.state.doc.textBetween(from, to, '\n');
        },
        toggleHeading: (level) =>
          runOnActiveEditor((ed) => ed.chain().focus().toggleHeading({ level }).run()),
        toggleBold: () => runOnActiveEditor((ed) => ed.chain().focus().toggleBold().run()),
        toggleItalic: () => runOnActiveEditor((ed) => ed.chain().focus().toggleItalic().run()),
        toggleUnderline: () =>
          runOnActiveEditor((ed) => ed.chain().focus().toggleUnderline().run()),
        toggleHighlight: () =>
          runOnActiveEditor((ed) => ed.chain().focus().toggleHighlight().run()),
        toggleCode: () => runOnActiveEditor((ed) => ed.chain().focus().toggleCode().run()),
        toggleBulletList: () =>
          runOnActiveEditor((ed) => ed.chain().focus().toggleBulletList().run()),
        toggleOrderedList: () =>
          runOnActiveEditor((ed) => ed.chain().focus().toggleOrderedList().run()),
        toggleTaskList: () =>
          runOnActiveEditor((ed) => ed.chain().focus().toggleTaskList().run()),
        setTextAlign: (align) =>
          runOnActiveEditor((ed) => ed.chain().focus().setTextAlign(align).run()),
        insertText: (text) =>
          runOnActiveEditor((ed) => ed.chain().focus().insertContent(text).run()),
        insertBlockMarkdown: (rawBlock) => {
          const cur = contentRef.current;
          const seg = getActiveTextSegment();
          const trimmedBlock = rawBlock.trim();
          lastLocalContentRef.current = null;
          if (!seg) {
            const next = cur.trim()
              ? `${cur.trimEnd()}\n\n${trimmedBlock}\n\n`
              : `${trimmedBlock}\n\n`;
            onChangeContentRef.current(next, next.length, next.length);
            return;
          }
          const insertAt = seg.displayEnd;
          const before = cur.slice(0, insertAt).replace(/\n+$/, '');
          const after = cur.slice(insertAt).replace(/^\n+/, '');
          const next = [before, trimmedBlock, after].filter(Boolean).join('\n\n');
          const nextPos = before ? before.length + 2 + trimmedBlock.length : trimmedBlock.length;
          onChangeContentRef.current(next, nextPos, nextPos);
        },
        undo: () => {
          const ed = getActiveEditor();
          if (ed && ed.can().undo()) {
            ed.chain().focus().undo().run();
            onFormatStateChange?.(readEditorFormatState(ed));
            return true;
          }
          onUndo();
          return false;
        },
        redo: () => {
          const ed = getActiveEditor();
          if (ed && ed.can().redo()) {
            ed.chain().focus().redo().run();
            onFormatStateChange?.(readEditorFormatState(ed));
            return true;
          }
          onRedo();
          return false;
        },
      }),
      [
        getActiveEditor,
        getActiveTextSegment,
        onChangeContent,
        onFormatStateChange,
        onRedo,
        onUndo,
        runOnActiveEditor,
      ],
    );

    const toggleDiagramCollapsed = (key: string) => {
      setCollapsedDiagramKeys((prev) => {
        const next = new Set(prev);
        if (next.has(key)) next.delete(key);
        else next.add(key);
        return next;
      });
    };

    const toggleDiagramCode = (key: string) => {
      setCodeExpandedKeys((prev) => {
        const next = new Set(prev);
        if (next.has(key)) next.delete(key);
        else next.add(key);
        return next;
      });
    };

    const handleContainerPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
      pointerDownPosRef.current = { x: e.clientX, y: e.clientY };
    };

    const handleContainerClick = (e: React.MouseEvent<HTMLDivElement>) => {
      // Never disturb drag-selections or clicks inside editors/cards/controls
      const down = pointerDownPosRef.current;
      pointerDownPosRef.current = null;
      if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4) {
        return;
      }
      const domSel = window.getSelection();
      if (domSel && !domSel.isCollapsed) {
        return;
      }
      const target = e.target as HTMLElement | null;
      if (
        target &&
        target.closest('.ProseMirror, input, textarea, select, button, a, [data-testid^="editor-"]')
      ) {
        return;
      }

      const textSegs = segmentsRef.current.filter(
        (s): s is EditorTextSegment => s.type === 'text',
      );
      const lastSeg = textSegs[textSegs.length - 1];
      if (!lastSeg) return;
      const ed = editorsMapRef.current.get(lastSeg.key);
      if (!ed || ed.isDestroyed) return;
      // Only jump to end if user clicked genuinely below the last editor surface
      const rect = ed.view.dom.getBoundingClientRect();
      if (e.clientY >= rect.bottom) {
        ed.commands.focus('end');
      }
    };

    const handleFormatState = useCallback(
      (state: RichFormatState) => {
        onFormatStateChange?.(state);
      },
      [onFormatStateChange],
    );

    const handleFocusSegment = useCallback(
      (key: string, ed: Editor) => {
        activeSegmentKeyRef.current = key;
        onFormatStateChange?.(readEditorFormatState(ed));
      },
      [onFormatStateChange],
    );

    const handleSegmentMarkdownChange = useCallback(
      (segmentKey: string, nextSegmentMd: string) => {
        const liveSeg = segmentsRef.current.find(
          (s): s is EditorTextSegment => s.type === 'text' && s.key === segmentKey,
        );
        if (!liveSeg) return;
        const result = applyTextSegmentEdit(
          contentRef.current,
          liveSeg,
          nextSegmentMd,
          nextSegmentMd.length,
          nextSegmentMd.length,
        );
        lastLocalContentRef.current = result.content;
        onChangeContentRef.current(
          result.content,
          result.globalSelStart,
          result.globalSelEnd,
        );
      },
      [],
    );

    const handleSegmentContextMenu = useCallback((e: React.MouseEvent, ed: Editor) => {
      if (!onContextMenuRichRef.current) return;
      const { from, to } = ed.state.selection;
      const selectedText =
        from === to ? '' : ed.state.doc.textBetween(from, to, '\n');
      onContextMenuRichRef.current(e, selectedText, ed);
    }, []);

    return (
      <div
        onPointerDown={handleContainerPointerDown}
        onClick={handleContainerClick}
        className="flex-1 flex flex-col min-w-0 min-h-0 overflow-y-auto bg-white dark:bg-slate-950"
      >
        <div
          className="flex-1 flex flex-col w-full mx-auto max-w-4xl p-6 2xl:px-10 gap-1"
        >
          {segments.map((seg, idx) => {
            if (seg.type === 'diagram') {
              const isCollapsed = collapsedDiagramKeys.has(seg.key);
              const isCodeOpen = codeExpandedKeys.has(seg.key);
              const title = seg.diagram.title || 'Concept Diagram';
              const shapeCount = seg.diagram.nodes.length;
              const edgeCount = seg.diagram.edges.length;

              return (
                <div
                  key={seg.key}
                  data-testid={`editor-diagram-dropdown-${seg.diagramIndex}`}
                  className="my-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 overflow-hidden shrink-0"
                >
                  <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-slate-200/70 dark:border-slate-800/80">
                    <button
                      type="button"
                      onClick={() => toggleDiagramCollapsed(seg.key)}
                      aria-expanded={!isCollapsed}
                      aria-label={`Toggle Diagram ${seg.diagramIndex} (${title}) preview`}
                      className="flex-1 min-w-0 flex items-center gap-2 text-left text-xs font-medium text-slate-800 dark:text-slate-100 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors"
                    >
                      {isCollapsed ? (
                        <ChevronRight className="w-4 h-4 shrink-0 text-slate-500" />
                      ) : (
                        <ChevronDown className="w-4 h-4 shrink-0 text-indigo-600 dark:text-indigo-400" />
                      )}
                      <Shapes className="w-3.5 h-3.5 shrink-0 text-indigo-600 dark:text-indigo-400" />
                      <span className="font-semibold whitespace-nowrap shrink-0">
                        Diagram {seg.diagramIndex}
                      </span>
                      <span className="text-slate-400 dark:text-slate-500">·</span>
                      <span className="truncate text-slate-600 dark:text-slate-300">
                        {title}
                      </span>
                      <span className="hidden sm:inline text-[11px] text-slate-400 dark:text-slate-500 tabular-nums shrink-0">
                        ({shapeCount} shapes · {edgeCount} arrows)
                      </span>
                    </button>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => toggleDiagramCode(seg.key)}
                        aria-expanded={isCodeOpen}
                        title="Toggle diagram JSON block"
                        className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium transition-colors ${
                          isCodeOpen
                            ? 'bg-slate-200 dark:bg-slate-800 text-slate-900 dark:text-white'
                            : 'text-slate-500 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-800'
                        }`}
                      >
                        <Code2 className="w-3 h-3" />
                        <span className="hidden sm:inline">Code</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onEditDiagram(seg.diagram)}
                        aria-label={`Edit Diagram ${seg.diagramIndex} in studio`}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium text-indigo-600 dark:text-indigo-300 hover:bg-indigo-100/70 dark:hover:bg-indigo-950/60"
                      >
                        <Edit3 className="w-3 h-3" />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteDiagram(seg.diagram.id)}
                        aria-label={`Delete Diagram ${seg.diagramIndex}`}
                        title="Delete diagram"
                        className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {!isCollapsed && (
                    <div
                      onDoubleClick={() => onEditDiagram(seg.diagram)}
                      className="bg-white dark:bg-slate-950"
                    >
                      <ConceptCanvas
                        diagram={seg.diagram}
                        theme={theme}
                        readOnly
                        height={320}
                        onRequestEdit={() => onEditDiagram(seg.diagram)}
                        onRequestDelete={() => onDeleteDiagram(seg.diagram.id)}
                        onContextMenu={
                          onContextMenuDiagram
                            ? (e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                onContextMenuDiagram(e, seg.diagram);
                              }
                            : undefined
                        }
                      />
                    </div>
                  )}

                  {isCodeOpen && (
                    <div className="border-t border-slate-200 dark:border-slate-800 bg-slate-950 text-slate-200">
                      <div className="flex items-center justify-between px-3 py-1.5 border-b border-slate-800 text-[11px] text-slate-400">
                        <span className="inline-flex items-center gap-1.5">
                          <Code2 className="w-3.5 h-3.5 text-indigo-400" />
                          Stored Markdown Diagram Block (readable by MCP agents)
                        </span>
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await navigator.clipboard.writeText(seg.rawBlock);
                              onCopyText?.(
                                seg.rawBlock,
                                `Copied Diagram ${seg.diagramIndex} JSON block.`,
                              );
                            } catch {
                              // Clipboard blocked
                            }
                          }}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200"
                        >
                          <Copy className="w-3 h-3" />
                          Copy Code
                        </button>
                      </div>
                      <pre className="p-3 text-xs font-mono leading-relaxed overflow-x-auto max-h-72">
                        <code>{seg.rawBlock}</code>
                      </pre>
                    </div>
                  )}
                </div>
              );
            }

            if (seg.type === 'table') {
              return (
                <InlineTableCard
                  key={seg.key}
                  segment={seg}
                  onChangeTable={(nextTable) => {
                    const nextContent = replaceTableInMarkdown(contentRef.current, seg, nextTable);
                    lastLocalContentRef.current = nextContent;
                    onChangeContent(nextContent, seg.rawStart, seg.rawStart);
                  }}
                  onDeleteTable={() => {
                    const nextContent = deleteTableInMarkdown(contentRef.current, seg);
                    lastLocalContentRef.current = null;
                    const nextCursor = Math.min(seg.rawStart, nextContent.length);
                    onChangeContent(nextContent, nextCursor, nextCursor);
                  }}
                  onCopyText={onCopyText}
                />
              );
            }

            if (seg.type === 'code') {
              return (
                <InlineCodeCard
                  key={seg.key}
                  segment={seg}
                  onChangeCode={(nextLanguage, nextCode) => {
                    const nextContent = replaceCodeBlockInMarkdown(
                      contentRef.current,
                      seg,
                      nextLanguage,
                      nextCode,
                    );
                    lastLocalContentRef.current = nextContent;
                    onChangeContent(nextContent, seg.rawStart, seg.rawStart);
                  }}
                  onDeleteCode={() => {
                    const nextContent = deleteCodeBlockInMarkdown(
                      contentRef.current,
                      seg,
                    );
                    lastLocalContentRef.current = null;
                    const nextCursor = Math.min(seg.rawStart, nextContent.length);
                    onChangeContent(nextContent, nextCursor, nextCursor);
                  }}
                  onCopyText={onCopyText}
                />
              );
            }

            const isOnlySegment = !hasEmbeddedBlocks;
            const isLastSegment = idx === segments.length - 1;
            const minHeightClass = isOnlySegment
              ? 'min-h-[380px]'
              : isLastSegment
                ? 'min-h-[160px]'
                : 'min-h-[28px]';
            const placeholder = isOnlySegment
              ? 'Start typing your note...'
              : isLastSegment
                ? 'Continue writing here...'
                : '';

            return (
              <RichTextSegment
                key={seg.key}
                segmentKey={seg.key}
                markdown={seg.text}
                externalSyncRev={externalSyncRev}
                placeholder={placeholder}
                editorFontClass={editorFontClass}
                fontSize={fontSize}
                minHeightClass={minHeightClass}
                stretchHeight={isLastSegment}
                onRegisterEditor={registerEditor}
                onFocusSegment={handleFocusSegment}
                onFormatStateChange={handleFormatState}
                onChangeMarkdown={handleSegmentMarkdownChange}
                onContextMenuSegment={handleSegmentContextMenu}
              />
            );
          })}
        </div>
      </div>
    );
  },
);

SegmentedMarkdownEditor.displayName = 'SegmentedMarkdownEditor';
export { EMPTY_RICH_FORMAT_STATE, areFormatStatesEqual, type RichFormatState };
