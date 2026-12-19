import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { bellAt, turnAt, phaseAt } from '../src/core/schedule.js';

const g = { id: 'g', startAtSec: 10_000, turnSeconds: 600, turns: 3, minBidZats: 1 };

describe('schedule', () => {
  it('should ring turn k at start plus k turns', () => {
    assert.equal(bellAt(g, 1), 10_600);
    assert.equal(bellAt(g, 3), 11_800);
  });

  it('should report the open turn, or none before the start and after the end', () => {
    assert.equal(turnAt(g, 9_999), null);
    assert.equal(turnAt(g, 10_000), 1);
    assert.equal(turnAt(g, 10_599), 1);
    assert.equal(turnAt(g, 10_600), 2);
    assert.equal(turnAt(g, 11_800), null);
  });

  it('should name the phase, with last call before each bell', () => {
    assert.equal(phaseAt(g, 9_000, 120), 'waiting');
    assert.equal(phaseAt(g, 10_100, 120), 'open');
    assert.equal(phaseAt(g, 10_500, 120), 'last-call');
    assert.equal(phaseAt(g, 12_000, 120), 'over');
  });
});
