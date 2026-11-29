import {describe, expect, it} from 'vitest';
import {defaultTheme, validateTheme} from '../src/defaults';

describe('theme import boundary', () => {
  it('round-trips the bundled theme through its public JSON format', () => {
    expect(validateTheme(JSON.parse(JSON.stringify(defaultTheme)))).toEqual(defaultTheme);
  });

  it('fills omitted optional settings with defaults', () => {
    expect(validateTheme({version: 1, id: 'my-theme', name: 'My theme'})).toEqual({
      ...defaultTheme, id: 'my-theme', name: 'My theme',
    });
  });

  it.each([null, undefined, false, 1, 'theme', [], [defaultTheme]])('rejects non-object input %j', value => {
    expect(() => validateTheme(value)).toThrow();
  });

  it.each([undefined, null, 0, 2, '1'])('rejects unsupported version %j', version => {
    expect(() => validateTheme({...defaultTheme, version})).toThrow(/version/i);
  });

  it('drops unknown properties, including prototype-related JSON keys', () => {
    const imported = JSON.parse(JSON.stringify(defaultTheme).slice(0, -1) + ',"target":"C:\\\\unsafe.exe","script":"alert(1)","constructor":{"x":1},"__proto__":{"polluted":true}}');
    const result = validateTheme(imported);
    expect(result).not.toHaveProperty('target');
    expect(result).not.toHaveProperty('script');
    expect(Object.hasOwn(result, 'constructor')).toBe(false);
    expect(Object.hasOwn(result, '__proto__')).toBe(false);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it.each(['accent', 'primary', 'background', 'surface', 'text'] as const)('rejects unsafe or malformed %s colors', key => {
    for (const value of ['red', '#fff', '#12345678', 'url(https://example.test/image)', '#12zz00', null, 123]) {
      expect(() => validateTheme({...defaultTheme, [key]: value})).toThrow();
    }
  });

  const bounds = [
    ['fontSize', 12, 30], ['radius', 0, 32], ['opacity', 0.5, 1],
    ['blur', 0, 40], ['animationSpeed', 0.25, 3], ['cardWidth', 160, 480],
    ['columns', 2, 10], ['heroHeight', 280, 800], ['density', 0.65, 1.5],
  ] as const;

  it.each(bounds)('accepts %s boundary values without changing them', (key, min, max) => {
    expect(validateTheme({...defaultTheme, [key]: min})[key]).toBe(min);
    expect(validateTheme({...defaultTheme, [key]: max})[key]).toBe(max);
  });

  it.each(bounds)('rejects invalid %s values instead of silently clamping', (key, min, max) => {
    for (const value of [min - 0.01, max + 0.01, NaN, Infinity, -Infinity, '18', null, false]) {
      expect(() => validateTheme({...defaultTheme, [key]: value}), `${key}=${String(value)}`).toThrow();
    }
  });

  it('rejects fractional column counts that cannot form a valid CSS grid', () => {
    expect(() => validateTheme({...defaultTheme, columns: 3.5})).toThrow();
  });

  it.each([
    ['layout', 'desktop'], ['navigation', 'bottom'], ['cardRatio', 'cinema'], ['artworkFit', 'stretch'],
    ['animations', 'true'], ['focusEffects', 1], ['hoverEffects', null], ['shadows', []],
    ['name', ' '], ['id', ''], ['font', {}], ['backgroundImage', 42],
    ['sections', 'recent'], ['hiddenSections', [null]], ['sections', Array(33).fill('recent')],
  ])('rejects malformed %s', (key, value) => {
    expect(() => validateTheme({...defaultTheme, [key]: value})).toThrow();
  });

  it('does not mutate the input or bundled defaults when validating custom values', () => {
    const before = structuredClone(defaultTheme);
    const input = {...defaultTheme, accent: '#ABCDEF', name: 'Custom', sections: ['favorites']};
    const snapshot = structuredClone(input);
    expect(validateTheme(input).accent).toBe('#ABCDEF');
    expect(input).toEqual(snapshot);
    expect(defaultTheme).toEqual(before);
  });
});
