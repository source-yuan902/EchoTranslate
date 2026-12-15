import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('专业词表是一个完整的 JSON 数组，每行是一对中英文词条', () => {
  const file = readFileSync(new URL('../glossary.json', import.meta.url), 'utf8');
  const rows = JSON.parse(file);
  assert.ok(Array.isArray(rows));
  for (const [i, row] of rows.entries()) {
    assert.ok(
      Array.isArray(row) &&
        row.length === 2 &&
        row.every((term) => typeof term === 'string' && term.trim()),
      '请检查第 ' + (i + 1) + ' 条词汇'
    );
  }
});
