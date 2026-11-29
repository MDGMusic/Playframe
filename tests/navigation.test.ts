import {describe, expect, it} from 'vitest';
import {directionalScore, type Rect} from '../src/navigation';

const origin: Rect = {left: 100, top: 100, width: 100, height: 100};
const rect = (left: number, top: number, width = 100, height = 100): Rect => ({left, top, width, height});

describe('spatial controller focus geometry', () => {
  it.each([
    ['ArrowRight', rect(220, 100), rect(-20, 100)],
    ['ArrowLeft', rect(-20, 100), rect(220, 100)],
    ['ArrowDown', rect(100, 220), rect(100, -20)],
    ['ArrowUp', rect(100, -20), rect(100, 220)],
  ])('%s admits a forward candidate and rejects the opposite direction', (direction, forward, behind) => {
    expect(Number.isFinite(directionalScore(origin, forward, direction))).toBe(true);
    expect(directionalScore(origin, behind, direction)).toBe(Infinity);
  });

  it('does not focus the current card or a card with essentially the same center', () => {
    for (const direction of ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']) {
      expect(directionalScore(origin, origin, direction)).toBe(Infinity);
    }
    expect(directionalScore(origin, rect(104, 100), 'ArrowRight')).toBe(Infinity);
  });

  it('prefers the closer card within the same row', () => {
    expect(directionalScore(origin, rect(220, 100), 'ArrowRight'))
      .toBeLessThan(directionalScore(origin, rect(360, 100), 'ArrowRight'));
  });

  it('prefers the next item in the same row over a near diagonal item', () => {
    expect(directionalScore(origin, rect(240, 100), 'ArrowRight'))
      .toBeLessThan(directionalScore(origin, rect(210, 230), 'ArrowRight'));
  });

  it('prefers the next item in the same column over a near diagonal item', () => {
    expect(directionalScore(origin, rect(100, 240), 'ArrowDown'))
      .toBeLessThan(directionalScore(origin, rect(230, 210), 'ArrowDown'));
  });

  it('uses control centers when card sizes differ', () => {
    // Its left edge is forward, but its smaller center is behind the origin center.
    expect(directionalScore(origin, rect(120, 100, 20, 100), 'ArrowRight')).toBe(Infinity);
    expect(Number.isFinite(directionalScore(origin, rect(180, 100, 20, 100), 'ArrowRight'))).toBe(true);
  });

  it('preserves scores if the entire layout moves on screen', () => {
    const target = rect(240, 130);
    const movedOrigin = {...origin, left: origin.left + 900, top: origin.top - 90};
    const movedTarget = {...target, left: target.left + 900, top: target.top - 90};
    expect(directionalScore(movedOrigin, movedTarget, 'ArrowRight'))
      .toBe(directionalScore(origin, target, 'ArrowRight'));
  });

  it('is symmetric when mirrored along the horizontal axis', () => {
    expect(directionalScore(origin, rect(240, 120), 'ArrowRight'))
      .toBe(directionalScore(origin, rect(-40, 120), 'ArrowLeft'));
  });
});
