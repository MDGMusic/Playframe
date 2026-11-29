// @vitest-environment jsdom
import {beforeEach, describe, expect, it, vi} from 'vitest';
import {defaultState, defaultTheme, demoEntries} from '../src/defaults';
import type {AppState, Entry} from '../src/types';

const key = 'console-deck-preview-v1';
const fixture: Entry = {
  id: 'fixture-entry', name: 'QA fixture', kind: 'game', source: 'manual',
  target: 'C:\\QA\\fixture.exe', args: [], description: 'A test record, not a real installed game.',
  categories: [], collections: [], favorite: false, addedAt: 1, playtime: 0,
};

describe('browser bridge boundaries and persistence', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.resetModules();
  });

  it('starts empty without inventing library data', async () => {
    const {bridge} = await import('../src/bridge');
    expect(await bridge.loadState()).toBeNull();
  });

  it('persists real records but excludes demonstration entries', async () => {
    const {bridge} = await import('../src/bridge');
    const state: AppState = structuredClone({...defaultState, entries: [fixture, ...demoEntries]});
    await bridge.saveState(state);
    const loaded = await bridge.loadState();
    expect(loaded?.entries).toEqual([fixture]);
    expect(loaded?.settings).toEqual(state.settings);
    expect(state.entries).toHaveLength(5);
  });

  it('snapshots each save and commits the most recently queued preference', async () => {
    const {bridge} = await import('../src/bridge');
    const first = structuredClone(defaultState);
    first.settings.appName = 'First';
    const saveFirst = bridge.saveState(first);
    first.settings.appName = 'Mutated after save';
    const second = structuredClone(defaultState);
    second.settings.appName = 'Last';
    await Promise.all([saveFirst, bridge.saveState(second)]);
    expect((await bridge.loadState())?.settings.appName).toBe('Last');
  });

  it.each(['not JSON', '{}', '{"version":2,"entries":[],"settings":{},"themes":[]}'])('rejects malformed saved data %s', async raw => {
    const {bridge} = await import('../src/bridge');
    localStorage.setItem(key, raw);
    await expect(bridge.loadState()).rejects.toThrow(/invalid/i);
  });

  it('validates saved themes before returning state', async () => {
    const {bridge} = await import('../src/bridge');
    localStorage.setItem(key, JSON.stringify({...defaultState, themes: [{...defaultTheme, accent: 'red'}]}));
    await expect(bridge.loadState()).rejects.toThrow(/invalid/i);
  });

  it('refuses native launch/discovery/file/startup actions in browser preview', async () => {
    const {bridge} = await import('../src/bridge');
    for (const operation of [
      () => bridge.launchEntry(fixture.id), () => bridge.scanLibrary(),
      () => bridge.chooseTarget(), () => bridge.chooseArtwork(),
      () => bridge.setAutostart(true), () => bridge.selectMonitor(0),
      () => bridge.windowAction('exit'),
    ]) {
      await expect(operation()).rejects.toThrow(/Windows desktop application/i);
    }
  });
});
