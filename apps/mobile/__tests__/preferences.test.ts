const mockStore = new Map<string, string>();

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async (k: string) => mockStore.get(k) ?? null),
  setItem: jest.fn(async (k: string, v: string) => {
    mockStore.set(k, v);
  }),
  removeItem: jest.fn(async (k: string) => {
    mockStore.delete(k);
  }),
}));

import {
  hasRiderPin,
  loadLanguage,
  loadRiderGoal,
  saveLanguage,
  saveRiderGoal,
  saveRiderPin,
  verifyRiderPin,
} from '../src/storage/preferences';

test('hashes and verifies 4-digit rider PIN accurately', async () => {
  expect(await hasRiderPin('rider-1')).toBe(false);
  await saveRiderPin('rider-1', '4821');
  expect(await hasRiderPin('rider-1')).toBe(true);
  expect(await verifyRiderPin('rider-1', '4821')).toBe(true);
  expect(await verifyRiderPin('rider-1', '0000')).toBe(false);
});

test('persists and loads rider savings goal and language', async () => {
  await saveRiderGoal('rider-1', { id: 'bike', title: 'Own the bike', targetUsd: 1200 });
  const loaded = await loadRiderGoal('rider-1');
  expect(loaded).toEqual({ id: 'bike', title: 'Own the bike', targetUsd: 1200 });

  expect(await loadLanguage()).toBe('en');
  await saveLanguage('sw');
  expect(await loadLanguage()).toBe('sw');
});
