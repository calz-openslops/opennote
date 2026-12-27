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
  placeholder: string;
  editorFontClass: string;
  fontSize: number;
  minHeightClass: string;
  onRegisterEditor: (key: string, editor: Editor | null) => void;
  onFocusSegment: (key: string, editor: Editor) => void;
  onFormatStateChange: (state: RichFormatState) => void;
  onChangeMarkdown: (nextMarkdown: string) => void;
  onContextMenuSegment?: (e: React.MouseEvent, editor: Editor) => void;
}

export const RichTextSegment: React.FC<RichTextSegmentProps> = ({
  segmentKey,
  markdown,
  placeholder,
  editorFontClass,
  fontSize,
  minHeightClass,
  onRegisterEditor,
  onFocusSegment,
  onFormatStateChange,
  onChangeMarkdown,
  onContextMenuSegment,
}) => {
  const lastEmittedRef = useRef<string>(markdown);
  const onChangeRef = useRef(onChangeMarkdown);
  onChangeRef.current = onChangeMarkdown;
  const onFocusRef = useRef(onFocusSegment);
  onFocusRef.current = onFocusSegment;
  const onFormatRef = useRef(onFormatStateChange);
  onFormatRef.current = onFormatStateChange;

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3, 4] },
        link: {
          openOnClick: true,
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
        class: `opennote-rich-prose outline-none w-full ${minHeightClass} ${editorFontClass}`,
      },
    },
    onFocus: ({ editor: ed }) => {
      onFocusRef.current(segmentKey, ed);
      onFormatRef.current(readEditorFormatState(ed));
    },
    onSelectionUpdate: ({ editor: ed }) => {
      onFormatRef.current(readEditorFormatState(ed));
    },
    onTransaction: ({ editor: ed }) => {
      if (ed.isFocused) {
        onFormatRef.current(readEditorFormatState(ed));
      }
    },
    onUpdate: ({ editor: ed }) => {
      const nextMd = tiptapJsonToMarkdown(ed.getJSON() as RichJsonNode);
      if (nextMd !== lastEmittedRef.current) {
        lastEmittedRef.current = nextMd;
        onChangeRef.current(nextMd);
      }
      onFormatRef.current(readEditorFormatState(ed));
    },
  });

  // Register editor instance with parent SegmentedMarkdownEditor
  useEffect(() => {
    onRegisterEditor(segmentKey, editor);
    return () => {
      onRegisterEditor(segmentKey, null);
    };
  }, [segmentKey, editor, onRegisterEditor]);

  // Keep font class & minHeight synced when user changes font family or segment layout
  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    editor.setOptions({
      editorProps: {
        attributes: {
          class: `opennote-rich-prose outline-none w-full ${minHeightClass} ${editorFontClass}`,
        },
      },
    });
  }, [editor, editorFontClass, minHeightClass]);

  // Sync external Markdown changes (switching notes, remote Sync v2, MCP updates, etc.)
  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    if (markdown === lastEmittedRef.current) return;
    lastEmittedRef.current = markdown;
    editor.commands.setContent(markdownSegmentToHtml(markdown), { emitUpdate: false });
    if (editor.isFocused) {
      onFormatRef.current(readEditorFormatState(editor));
    }
  }, [editor, markdown]);

  return (
    <div
      style={{ fontSize: `${fontSize}px` }}
      onContextMenu={(e) => {
        if (editor && onContextMenuSegment) {
          onContextMenuSegment(e, editor);
        }
      }}
      className="w-full"
    >
      <EditorContent editor={editor} />
    </div>
  );
};
