import { expect, test } from 'bun:test';
import { activeResetNotices, parseResetNotices } from '../src/services/api/quotaResetNotices';

const now = Date.parse('2026-12-19T12:00:00Z');
const minute = 60_000;
const iso = (offset: number) => new Date(now + offset * minute).toISOString();
const notice = {
  provider: 'codex',
  path: '/n/x-123/',
  posted_at: iso(-60),
  status: 'announced',
  expected_at: iso(10),
  qualifier: 'before',
};
const read = (notices: unknown[], generated = 0) =>
  parseResetNotices({ generated_at: iso(generated), notices }, now);

test('only accepts SI Rumors post paths, supported providers and explicit timing qualifiers', () => {
  const paths = [
    '//evil.test/',
    '/n/../',
    '/n/a/?x',
    '/n/a#b/',
    '/n/%2f/',
    'https://sirumors.com/n/a/',
  ];
  const report = read([
    ...paths.map((path) => ({ ...notice, path })),
    { ...notice, provider: 'other' },
    { ...notice, qualifier: 'after' },
    { ...notice, expected_at: 'invalid' },
    ...['by', 'before', 'around', 'at'].map((qualifier) => ({ ...notice, qualifier })),
  ]);
  const active = activeResetNotices(report, now);
  expect(active.map((entry) => entry.qualifier)).toEqual(['by', 'before', 'around', 'at']);
  expect(active[0].href).toBe('https://sirumors.com/n/x-123/');
});

test('a report has no countdown, exposes only the local count and outlives an elapsed announcement', () => {
  const report = read([
    notice,
    { ...notice, provider: 'claude', status: 'reported', observed_count: 2, accounts: ['private'] },
  ]);
  expect(activeResetNotices(report, now)).toHaveLength(2);
  const remaining = activeResetNotices(report, now + 10 * minute);
  expect(remaining).toHaveLength(1);
  expect(remaining[0]).toMatchObject({
    provider: 'claude',
    observedCount: 2,
    postedMs: now - 60 * minute,
  });
  expect(remaining[0].expectedMs).toBeUndefined();
  expect(remaining[0]).not.toHaveProperty('accounts');
  expect(activeResetNotices(report, now + 15 * minute)).toEqual([]);
});

test('refetching stale data does not renew it and future timestamps cannot extend its lifetime', () => {
  const report = { ...notice, expected_at: iso(60) };
  expect(activeResetNotices(read([report], -15), now)).toEqual([]);
  expect(activeResetNotices(read([report], 10), now + 15 * minute)).toEqual([]);
  expect(activeResetNotices(read([]), now)).toEqual([]);
  expect(activeResetNotices(parseResetNotices({}, now), now)).toEqual([]);
});
