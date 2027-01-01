import { apiFetch } from './api';

export interface FastCheckBatchRowResult {
  id: number;
  itemCode: string;
  check_status: string;
  check_message: string;
  elapsedMs: number;
  rateLimited: boolean;
}

export interface FastCheckProgress {
  checkedCount: number;
  totalTarget: number;
  liveCount: number;
  chunkResults: FastCheckBatchRowResult[];
}

export interface FastCheckSummary {
  checkedCount: number;
  totalTarget: number;
  liveCount: number;
  stoppedEarly: boolean;
  stopReason: string;
  cancelled: boolean;
}

/**
 * Chạy Check nhanh toàn bộ các acc khả dụng khớp bộ lọc theo từng cụm nhỏ (chunk = 10 acc/request)
 * với delay 2000ms giữa mỗi acc để tránh timeout HTTP và không spam Gateway 1001/1003.
 */
export async function runChunkedFastCheck(opts: {
  idsEndpoint: string;
  batchEndpoint: string;
  delayMs?: number;
  chunkSize?: number;
  shouldStop: () => boolean;
  onProgress: (progress: FastCheckProgress) => void;
}): Promise<FastCheckSummary> {
  const { idsEndpoint, batchEndpoint, delayMs = 2000, chunkSize = 10, shouldStop, onProgress } = opts;

  const { ids } = await apiFetch<{ ids: number[]; total: number }>(idsEndpoint);
  const totalTarget = ids.length;
  if (totalTarget === 0) {
    return {
      checkedCount: 0,
      totalTarget: 0,
      liveCount: 0,
      stoppedEarly: false,
      stopReason: '',
      cancelled: false,
    };
  }

  let checkedCount = 0;
  let liveCount = 0;
  let stoppedEarly = false;
  let stopReason = '';
  let cancelled = false;

  onProgress({ checkedCount: 0, totalTarget, liveCount: 0, chunkResults: [] });

  for (let i = 0; i < ids.length; i += chunkSize) {
    if (shouldStop()) {
      cancelled = true;
      break;
    }

    const chunk = ids.slice(i, i + chunkSize);
    const res = await apiFetch<{
      checkedCount: number;
      liveCount: number;
      stoppedEarly: boolean;
      stopReason: string;
      results: FastCheckBatchRowResult[];
    }>(batchEndpoint, {
      method: 'POST',
      body: JSON.stringify({ ids: chunk, delayMs }),
    });

    checkedCount += res.checkedCount;
    liveCount += res.liveCount;
    onProgress({
      checkedCount,
      totalTarget,
      liveCount,
      chunkResults: res.results || [],
    });

    if (res.stoppedEarly) {
      stoppedEarly = true;
      stopReason = res.stopReason || '';
      break;
    }

    if (shouldStop()) {
      cancelled = true;
      break;
    }
  }

  return { checkedCount, totalTarget, liveCount, stoppedEarly, stopReason, cancelled };
}
