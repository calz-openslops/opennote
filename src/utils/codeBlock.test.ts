import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_NEW_CODE_BLOCK,
  deleteCodeBlockInMarkdown,
  findCodeBlocksInSlice,
  normalizeLanguageOption,
  replaceCodeBlockInMarkdown,
  serializeCodeBlock,
} from './codeBlock';
import { splitMarkdownIntoUnifiedSegments } from './table';

test('serializeCodeBlock and findCodeBlocksInSlice preserve exact spaces, blank lines, and nested backticks', () => {
  const sample = [
    'function greet(name: string) {',
    '  const msg = `Hello, ${name} `;',
    '  return msg;',
    '}',
  ].join('\n');

  const fenced = serializeCodeBlock('typescript', sample);
  assert.ok(fenced.startsWith('```typescript\n'));
  assert.ok(fenced.endsWith('\n```'));

  const found = findCodeBlocksInSlice(fenced, 0, fenced.length);
  assert.equal(found.length, 1);
  assert.equal(found[0].language, 'typescript');
  assert.equal(found[0].code, sample);

  // Nested triple backticks automatically bump fence length to 4
  const nestedMd = 'Here is code:\n```js\nconsole.log(1);\n```';
  const nestedFenced = serializeCodeBlock('markdown', nestedMd);
  assert.ok(nestedFenced.startsWith('````markdown\n'));
  assert.ok(nestedFenced.endsWith('\n````'));

  const nestedFound = findCodeBlocksInSlice(nestedFenced, 0, nestedFenced.length);
  assert.equal(nestedFound.length, 1);
  assert.equal(nestedFound[0].code, nestedMd);
});

test('empty code block and DEFAULT_NEW_CODE_BLOCK round-trip cleanly', () => {
  const found = findCodeBlocksInSlice(DEFAULT_NEW_CODE_BLOCK, 0, DEFAULT_NEW_CODE_BLOCK.length);
  assert.equal(found.length, 1);
  assert.equal(found[0].language, 'javascript');
  assert.equal(found[0].code, '');

  const serializedEmpty = serializeCodeBlock('python', '');
  assert.equal(serializedEmpty, '```python\n```');
  const foundEmpty = findCodeBlocksInSlice(serializedEmpty, 0, serializedEmpty.length);
  assert.equal(foundEmpty.length, 1);
  assert.equal(foundEmpty[0].code, '');
});

test('splitMarkdownIntoUnifiedSegments extracts code blocks alongside tables and diagrams without overlap', () => {
  const md = [
    '# API Guide',
    '',
    '```typescript',
    'const port = 10083;',
    'console.log("opennote", port);',
    '```',
    '',
    '| Endpoint | Method |',
    '| --- | --- |',
    '| /api/sync/v2 | POST |',
    '',
    '```bash',
    '# Not a table | pipe | test',
    'curl http://localhost:10083/api/health',
    '```',
    '',
    'End of note.',
  ].join('\n');

  const segments = splitMarkdownIntoUnifiedSegments(md);
  const codeSegs = segments.filter((s) => s.type === 'code');
  const tableSegs = segments.filter((s) => s.type === 'table');

  assert.equal(codeSegs.length, 2);
  assert.equal(tableSegs.length, 1);
  assert.equal(codeSegs[0].language, 'typescript');
  assert.equal(codeSegs[0].codeIndex, 1);
  assert.ok(codeSegs[0].code.includes('const port = 10083;'));
  assert.equal(codeSegs[1].language, 'bash');
  assert.equal(codeSegs[1].codeIndex, 2);

  // Replace language & code
  const updated = replaceCodeBlockInMarkdown(
    md,
    codeSegs[0],
    'python',
    'port = 10083\nprint("opennote", port)',
  );
  assert.ok(updated.includes('```python\nport = 10083\nprint("opennote", port)\n```'));
  assert.ok(updated.includes('| /api/sync/v2 | POST |'));
  assert.ok(updated.includes('curl http://localhost:10083/api/health'));

  // Delete second code block cleanly
  const reseg = splitMarkdownIntoUnifiedSegments(updated);
  const secondCode = reseg.find((s) => s.type === 'code' && s.codeIndex === 2);
  assert.ok(secondCode && secondCode.type === 'code');
  const deleted = deleteCodeBlockInMarkdown(updated, secondCode);
  assert.ok(!deleted.includes('curl http://localhost:10083/api/health'));
  assert.ok(deleted.includes('# API Guide'));
  assert.ok(deleted.includes('End of note.'));
});

test('inline triple-backtick spans and unclosed fences are not misparsed as code blocks', () => {
  const md = 'Inline ```code snippet``` stays prose.\n\n```python\nunclosed code block';
  const found = findCodeBlocksInSlice(md, 0, md.length);
  assert.equal(found.length, 0);
});

test('normalizeLanguageOption maps common aliases cleanly', () => {
  assert.equal(normalizeLanguageOption('JS'), 'javascript');
  assert.equal(normalizeLanguageOption('ts'), 'typescript');
  assert.equal(normalizeLanguageOption('py'), 'python');
  assert.equal(normalizeLanguageOption('sh'), 'bash');
  assert.equal(normalizeLanguageOption('yml'), 'yaml');
  assert.equal(normalizeLanguageOption('text'), '');
  assert.equal(normalizeLanguageOption('elixir'), 'elixir');
});
