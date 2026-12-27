import React, { useEffect, useRef } from 'react';
import { EditorContent, useEditor, type Editor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Highlight from '@tiptap/extension-highlight';
import TextAlign from '@tiptap/extension-text-align';
import { TaskItem, TaskList } from '@tiptap/extension-list';
import { Placeholder } from '@tiptap/extensions';
import {
  markdownSegmentToHtml,
  tiptapJsonToMarkdown,
  type RichJsonNode,
} from '../utils/richMarkdown';

export interface RichFormatState {
  h1: boolean;
  h2: boolean;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  highlight: boolean;
  code: boolean;
  bulletList: boolean;
  orderedList: boolean;
  taskList: boolean;
  align: 'left' | 'center' | 'right';
  canUndo: boolean;
  canRedo: boolean;
}

export const EMPTY_RICH_FORMAT_STATE: RichFormatState = {
  h1: false,
  h2: false,
  bold: false,
  italic: false,
  underline: false,
  highlight: false,
  code: false,
  bulletList: false,
  orderedList: false,
  taskList: false,
  align: 'left',
  canUndo: false,
  canRedo: false,
};

export function areFormatStatesEqual(a: RichFormatState, b: RichFormatState): boolean {
  return (
    a.h1 === b.h1 &&
    a.h2 === b.h2 &&
    a.bold === b.bold &&
    a.italic === b.italic &&
    a.underline === b.underline &&
    a.highlight === b.highlight &&
    a.code === b.code &&
    a.bulletList === b.bulletList &&
    a.orderedList === b.orderedList &&
    a.taskList === b.taskList &&
    a.align === b.align &&
    a.canUndo === b.canUndo &&
    a.canRedo === b.canRedo
  );
}

export function readEditorFormatState(editor: Editor | null): RichFormatState {
  if (!editor || editor.isDestroyed) return EMPTY_RICH_FORMAT_STATE;
  const align: 'left' | 'center' | 'right' = editor.isActive({ textAlign: 'center' })
    ? 'center'
    : editor.isActive({ textAlign: 'right' })
      ? 'right'
      : 'left';

  return {
    h1: editor.isActive('heading', { level: 1 }),
    h2: editor.isActive('heading', { level: 2 }),
    bold: editor.isActive('bold'),
    italic: editor.isActive('italic'),
    underline: editor.isActive('underline'),
    highlight: editor.isActive('highlight'),
    code: editor.isActive('code'),
    bulletList: editor.isActive('bulletList'),
    orderedList: editor.isActive('orderedList'),
    taskList: editor.isActive('taskList'),
    align,
    canUndo: editor.can().undo(),
    canRedo: editor.can().redo(),
  };
}

interface RichTextSegmentProps {
  segmentKey: string;
  markdown: string;
  externalSyncRev: number;
  placeholder: string;
  editorFontClass: string;
  fontSize: number;
  minHeightClass: string;
  stretchHeight?: boolean;
  onRegisterEditor: (key: string, editor: Editor | null) => void;
  onFocusSegment: (key: string, editor: Editor) => void;
  onFormatStateChange: (state: RichFormatState) => void;
  onChangeMarkdown: (segmentKey: string, nextMarkdown: string) => void;
  onContextMenuSegment?: (e: React.MouseEvent, editor: Editor) => void;
}

const RichTextSegmentInner: React.FC<RichTextSegmentProps> = ({
  segmentKey,
  markdown,
  externalSyncRev,
  placeholder,
  editorFontClass,
  fontSize,
  minHeightClass,
  stretchHeight = false,
  onRegisterEditor,
  onFocusSegment,
  onFormatStateChange,
  onChangeMarkdown,
  onContextMenuSegment,
}) => {
  const lastEmittedRef = useRef<string>(markdown);
  const lastSyncRevRef = useRef<number>(externalSyncRev);
  const lastFormatRef = useRef<RichFormatState>(EMPTY_RICH_FORMAT_STATE);
  const segmentKeyRef = useRef(segmentKey);
  segmentKeyRef.current = segmentKey;

  const onChangeRef = useRef(onChangeMarkdown);
  onChangeRef.current = onChangeMarkdown;
  const onFocusRef = useRef(onFocusSegment);
  onFocusRef.current = onFocusSegment;
  const onFormatRef = useRef(onFormatStateChange);
  onFormatRef.current = onFormatStateChange;
  const onContextMenuRef = useRef(onContextMenuSegment);
  onContextMenuRef.current = onContextMenuSegment;

  const emitFormatIfChanged = (ed: Editor) => {
    const next = readEditorFormatState(ed);
    if (!areFormatStatesEqual(lastFormatRef.current, next)) {
      lastFormatRef.current = next;
      onFormatRef.current(next);
    }
  };

  const editor = useEditor({
    immediatelyRender: false,
    parseOptions: {
      preserveWhitespace: 'full',
    },
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3, 4] },
        codeBlock: false,
        link: {
          openOnClick: false,
          autolink: true,
          HTMLAttributes: {
            rel: 'noopener noreferrer',
            target: '_blank',
          },
        },
      }),
      Highlight,
      TextAlign.configure({
        types: ['heading', 'paragraph'],
      }),
      TaskList,
      TaskItem.configure({
        nested: true,
      }),
      Placeholder.configure({
        placeholder,
      }),
    ],
    content: markdownSegmentToHtml(markdown),
    editorProps: {
      attributes: {
        class: 'opennote-rich-prose outline-none w-full flex-1',
        spellcheck: 'false',
      },
    },
    onFocus: ({ editor: ed }) => {
      onFocusRef.current(segmentKeyRef.current, ed);
      const next = readEditorFormatState(ed);
      lastFormatRef.current = next;
      onFormatRef.current(next);
    },
    onSelectionUpdate: ({ editor: ed }) => {
      emitFormatIfChanged(ed);
    },
    onUpdate: ({ editor: ed }) => {
      const nextMd = tiptapJsonToMarkdown(ed.getJSON() as RichJsonNode);
      if (nextMd !== lastEmittedRef.current) {
        lastEmittedRef.current = nextMd;
        onChangeRef.current(segmentKeyRef.current, nextMd);
      }
      emitFormatIfChanged(ed);
    },
  });

  // Register editor instance with parent SegmentedMarkdownEditor
  useEffect(() => {
    onRegisterEditor(segmentKey, editor);
    return () => {
      onRegisterEditor(segmentKey, null);
    };
  }, [segmentKey, editor, onRegisterEditor]);

  // Only sync content into TipTap when an EXTERNAL change occurred (Undo/Redo, Sync v2, MCP, block delete/insert),
  // NEVER on our own local typing — prevents Enter/Space/caret/selection glitches!
  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    if (externalSyncRev === lastSyncRevRef.current) return;
    lastSyncRevRef.current = externalSyncRev;
    if (markdown === lastEmittedRef.current) return;
    lastEmittedRef.current = markdown;
    editor.commands.setContent(markdownSegmentToHtml(markdown), {
      emitUpdate: false,
      parseOptions: { preserveWhitespace: 'full' },
    });
    if (editor.isFocused) {
      emitFormatIfChanged(editor);
    }
  }, [editor, markdown, externalSyncRev]);

  return (
    <div
      style={{ fontSize: `${fontSize}px` }}
      onContextMenu={(e) => {
        if (editor && onContextMenuRef.current) {
          onContextMenuRef.current(e, editor);
        }
      }}
      className={`w-full flex flex-col ${editorFontClass} ${minHeightClass} ${
        stretchHeight ? 'flex-1' : ''
      }`}
    >
      <EditorContent
        editor={editor}
        className={`w-full flex flex-col ${stretchHeight ? 'flex-1' : ''}`}
      />
    </div>
  );
};

export const RichTextSegment = React.memo(RichTextSegmentInner);
