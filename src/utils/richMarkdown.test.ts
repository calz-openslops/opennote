import test from 'node:test';
import assert from 'node:assert/strict';
import {
  inlineMarkdownToHtml,
  markdownSegmentToHtml,
  tiptapJsonToMarkdown,
} from './richMarkdown';

test('markdownSegmentToHtml converts headings, inline marks, checklists, lists, and alignment to clean HTML', () => {
  const md = [
    '# Project Plan',
    '',
    'This has **bold**, *italic*, <u>underline</u>, ==highlight==, and `code`.',
    '',
    '- [ ] Draft spec',
    '- [x] Ship desktop app',
    '',
    '<div align="center">',
    '## Centered Title',
    '</div>',
  ].join('\n');

  const html = markdownSegmentToHtml(md);
  assert.ok(html.includes('<h1>Project Plan</h1>'));
  assert.ok(html.includes('<strong>bold</strong>'));
  assert.ok(html.includes('<em>italic</em>'));
  assert.ok(html.includes('<u>underline</u>'));
  assert.ok(html.includes('<mark>highlight</mark>'));
  assert.ok(html.includes('<code>code</code>'));
  assert.ok(html.includes('data-type="taskList"'));
  assert.ok(html.includes('data-checked="false"'));
  assert.ok(html.includes('data-checked="true"'));
  assert.ok(html.includes('<h2 style="text-align: center">Centered Title</h2>'));
  // Ensure raw Markdown/HTML wrapper syntax never leaks
  assert.ok(!html.includes('==highlight=='));
  assert.ok(!html.includes('<div align'));
});

test('inlineMarkdownToHtml safely escapes raw HTML except underline tags', () => {
  const html = inlineMarkdownToHtml('Safe <u>underlined</u> & <script>alert(1)</script> text');
  assert.ok(html.includes('<u>underlined</u>'));
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(!html.includes('<script>'));
});

test('tiptapJsonToMarkdown serializes rich headings, marks, task lists, nested lists, and alignment back to Markdown', () => {
  const md = tiptapJsonToMarkdown({
    type: 'doc',
    content: [
      {
        type: 'heading',
        attrs: { level: 1, textAlign: 'left' },
        content: [{ type: 'text', text: 'Roadmap' }],
      },
      {
        type: 'paragraph',
        attrs: { textAlign: 'center' },
        content: [
          { type: 'text', text: 'Important ', marks: [{ type: 'bold' }] },
          { type: 'text', text: 'note', marks: [{ type: 'underline' }, { type: 'highlight' }] },
        ],
      },
      {
        type: 'taskList',
        content: [
          {
            type: 'taskItem',
            attrs: { checked: false },
            content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Todo item' }] }],
          },
          {
            type: 'taskItem',
            attrs: { checked: true },
            content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Done item' }] }],
          },
        ],
      },
      {
        type: 'orderedList',
        attrs: { start: 1 },
        content: [
          {
            type: 'listItem',
            content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Step one' }] }],
          },
          {
            type: 'listItem',
            content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Step two' }] }],
          },
        ],
      },
    ],
  });

  assert.ok(md.includes('# Roadmap'));
  assert.ok(md.includes('<div align="center">\n**Important** ==<u>note</u>==\n</div>'));
  assert.ok(md.includes('- [ ] Todo item'));
  assert.ok(md.includes('- [x] Done item'));
  assert.ok(md.includes('1. Step one\n2. Step two'));
});

test('intentional blank lines (multiple Enter presses) and multiple spaces round-trip cleanly', () => {
  const md = tiptapJsonToMarkdown({
    type: 'doc',
    content: [
      { type: 'paragraph', content: [{ type: 'text', text: 'First   line' }] },
      { type: 'paragraph' },
      { type: 'paragraph', content: [{ type: 'text', text: 'After blank line' }] },
    ],
  });

  assert.equal(md, 'First   line\n\n<br>\n\nAfter blank line');

  const html = markdownSegmentToHtml(md);
  assert.equal(html, '<p>First   line</p><p></p><p>After blank line</p>');

  // Normal adjacent paragraphs remain clean standard Markdown with no <br>
  const normalMd = tiptapJsonToMarkdown({
    type: 'doc',
    content: [
      { type: 'paragraph', content: [{ type: 'text', text: 'Para one' }] },
      { type: 'paragraph', content: [{ type: 'text', text: 'Para two' }] },
    ],
  });
  assert.equal(normalMd, 'Para one\n\nPara two');
});
