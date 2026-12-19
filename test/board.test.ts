import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { BOARD, tileAt, neighbors, TOTAL_POINTS } from '../src/core/board.js';

describe('board', () => {
  it('should have 37 hex tiles with unique coordinates', () => {
    assert.equal(BOARD.length, 37);
    assert.equal(new Set(BOARD.map((t) => `${t.q},${t.r}`)).size, 37);
  });

  it('should index tiles in order', () => {
    BOARD.forEach((t, i) => assert.equal(t.index, i));
  });

  it('should put the 3-point peak in the center', () => {
    const center = tileAt(0, 0);
    assert.equal(center?.kind, 'peak');
    assert.equal(center?.points, 3);
  });

  it('should have six 2-point auls and 1 point everywhere else', () => {
    assert.equal(BOARD.filter((t) => t.kind === 'aul' && t.points === 2).length, 6);
    assert.ok(BOARD.filter((t) => t.kind !== 'aul' && t.kind !== 'peak').every((t) => t.points === 1));
    assert.equal(TOTAL_POINTS, 3 + 6 * 2 + 30);
  });

  it('should find six neighbors for the center and fewer at the edge', () => {
    assert.equal(neighbors(tileAt(0, 0)!.index).length, 6);
    assert.ok(neighbors(tileAt(3, 0)!.index).length < 6);
  });

  it('should give every special tile a name', () => {
    for (const t of BOARD.filter((x) => x.points > 1)) assert.ok(t.name.length > 0, String(t.index));
  });
});
