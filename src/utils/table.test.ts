import test from 'node:test';
import assert from 'node:assert/strict';
import {
  deleteTableInMarkdown,
  parseMarkdownTableBlock,
  replaceTableInMarkdown,
  serializeMarkdownTable,
  splitMarkdownIntoUnifiedSegments,
} from './table';

test('parseMarkdownTableBlock and serializeMarkdownTable round-trip alignments and escaped pipes', () => {
  const raw = [
    '| Name | Role | Status |',
    '| :--- | :---: | ---: |',
    '| Alice | Eng \\| Lead | Active |',
    '| Bob | Design | Done |',
  ].join('\n');

  const parsed = parseMarkdownTableBlock(raw);
  assert.ok(parsed);
  assert.deepEqual(parsed.headers, ['Name', 'Role', 'Status']);
  assert.deepEqual(parsed.alignments, ['left', 'center', 'right']);
  assert.equal(parsed.rows.length, 2);
  assert.equal(parsed.rows[0][1], 'Eng | Lead');

  const serialized = serializeMarkdownTable(parsed);
  assert.ok(serialized.includes('Eng \\| Lead'));
  assert.ok(serialized.includes('| --- | :---: | ---: |'));
});

test('splitMarkdownIntoUnifiedSegments extracts tables and diagrams while ignoring fenced code blocks', () => {
  const md = [
    '# Project Notes',
    '',
    '| Feature | Owner |',
    '| --- | --- |',
    '| Sync | Calz |',
    '',
    '```markdown',
    '| Not A Table | Inside Code |',
    '| --- | --- |',
    '| Ignore | Me |',
    '```',
    '',
    'After text.',
  ].join('\n');

  const segments = splitMarkdownIntoUnifiedSegments(md);
  const tables = segments.filter((s) => s.type === 'table');
  assert.equal(tables.length, 1);
  assert.deepEqual(tables[0].table.headers, ['Feature', 'Owner']);
  assert.deepEqual(tables[0].table.rows, [['Sync', 'Calz']]);

  // Edit cell and add row
  const updated = replaceTableInMarkdown(md, tables[0], {
    headers: ['Feature', 'Owner', 'State'],
    alignments: ['left', 'left', 'left'],
    rows: [
      ['Sync', 'Calz', 'Shipped'],
      ['Tables', 'Calz', 'Live'],
    ],
  });
  assert.ok(updated.includes('| Tables | Calz | Live |'));
  assert.ok(updated.includes('| Not A Table | Inside Code |'));
  assert.ok(updated.includes('After text.'));

  // Delete table cleanly preserves surrounding text
  const reseg = splitMarkdownIntoUnifiedSegments(updated);
  const tSeg = reseg.find((s) => s.type === 'table');
  assert.ok(tSeg && tSeg.type === 'table');
  const deleted = deleteTableInMarkdown(updated, tSeg);
  assert.ok(!deleted.includes('| Tables |'));
  assert.ok(deleted.includes('# Project Notes'));
  assert.ok(deleted.includes('After text.'));
});
