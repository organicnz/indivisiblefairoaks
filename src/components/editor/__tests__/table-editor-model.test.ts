// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  clampTablePosition,
  parseRawTableHead,
  parseRawTableRows,
  rawTableHeadValue,
  rawTableRowsValue,
  tablePositionOptions,
  withRawTableHead,
  withRawTableRows,
} from '@/components/editor/blocks/table/table-editor-model';

describe('table editor model', () => {
  it('builds stable position options for delete selects', () => {
    expect(tablePositionOptions(3)).toEqual([
      { key: 'position-1', index: 0 },
      { key: 'position-2', index: 1 },
      { key: 'position-3', index: 2 },
    ]);
    expect(tablePositionOptions(0)).toEqual([]);
  });

  it('clamps a remembered delete target to the current count', () => {
    expect(clampTablePosition(5, 3)).toBe(2);
    expect(clampTablePosition(-2, 3)).toBe(0);
    expect(clampTablePosition(1, 3)).toBe(1);
    expect(clampTablePosition(0, 0)).toBe(0);
  });

  it('strips inline tags and formats header and rows as plain CSV', () => {
    expect(rawTableHeadValue(['<strong>Date</strong>', 'Action'])).toBe('Date, Action');
    expect(
      rawTableRowsValue([
        ['<em>Nov 5</em>', 'Rally'],
        ['Dec 12', '<p>Town hall</p>'],
      ])
    ).toBe('Nov 5, Rally\nDec 12, Town hall');
  });

  it('parses trimmed CSV headers and rows, dropping blank lines and empty headers', () => {
    expect(parseRawTableHead(' Date , , Action , ')).toEqual(['Date', 'Action']);
    expect(parseRawTableRows('Nov 5, Rally\n\n Dec 12 , Town hall ,\n')).toEqual([
      ['Nov 5', 'Rally'],
      ['Dec 12', 'Town hall', ''],
    ]);
  });

  it('merges raw edits into the normalized table without touching the other half', () => {
    const normalized = { head: ['A'], rows: [['1']] };
    expect(withRawTableHead(normalized, 'A, B')).toEqual({
      head: ['A', 'B'],
      rows: [['1']],
    });
    expect(withRawTableRows(normalized, '1, 2\n3, 4')).toEqual({
      head: ['A'],
      rows: [
        ['1', '2'],
        ['3', '4'],
      ],
    });
  });
});
