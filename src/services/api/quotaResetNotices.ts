import { isRecord } from '@/utils/helpers';
import { MINUTE_MS } from '@/utils/time/durations';
import { apiClient } from './client';

export interface ResetNotice {
  provider: 'claude' | 'codex' | 'antigravity';
  status: 'announced' | 'reported';
  href: string;
  postedMs: number;
  expectedMs?: number;
  qualifier?: 'by' | 'before' | 'around' | 'at';
  observedCount: number;
}

const timestamp = (value: unknown) =>
  typeof value === 'string' &&
  /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(value)
    ? Date.parse(value)
    : NaN;

export function parseResetNotices(data: unknown, receivedMs: number) {
  const notices: ResetNotice[] = [];
  if (!isRecord(data) || !Array.isArray(data.notices)) return null;
  const generatedMs = timestamp(data.generated_at);
  if (!Number.isFinite(generatedMs)) return null;
  for (const item of data.notices) {
    if (!isRecord(item)) continue;
    const { provider, status, path, qualifier, observed_count: count } = item;
    const postedMs = timestamp(item.posted_at);
    if (
      (provider !== 'claude' && provider !== 'codex' && provider !== 'antigravity') ||
      (status !== 'announced' && status !== 'reported') ||
      typeof path !== 'string' ||
      !/^\/n\/[a-zA-Z0-9_-]+\/$/.test(path) ||
      !Number.isFinite(postedMs)
    )
      continue;
    const expectedMs =
      status === 'announced' && item.expected_at !== undefined
        ? timestamp(item.expected_at)
        : undefined;
    if (expectedMs !== undefined && !Number.isFinite(expectedMs)) continue;
    if (
      qualifier !== undefined &&
      qualifier !== 'by' &&
      qualifier !== 'before' &&
      qualifier !== 'around' &&
      qualifier !== 'at'
    )
      continue;
    notices.push({
      provider,
      status,
      href: 'https://sirumors.com' + path,
      postedMs,
      expectedMs,
      qualifier,
      observedCount:
        typeof count === 'number' && Number.isSafeInteger(count) && count > 0 ? count : 0,
    });
  }
  return { notices, expiresMs: Math.min(generatedMs, receivedMs) + 15 * MINUTE_MS };
}

export function activeResetNotices(report: ReturnType<typeof parseResetNotices>, nowMs: number) {
  if (!report || nowMs >= report.expiresMs) return [];
  return report.notices.filter(
    (notice) => notice.expectedMs === undefined || notice.expectedMs > nowMs
  );
}

export async function fetchResetNotices() {
  const data = await apiClient.get<unknown>('/observability/quota/reset-notices');
  return parseResetNotices(data, Date.now());
}
