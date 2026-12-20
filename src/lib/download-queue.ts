export interface DownloadQueueItem {
  id: string;
  assetId: string;
  title: string;
  format: "original" | "mp4" | "mp3" | "m4a";
  quality: "best" | "720p" | "480p";
  label: string;
  status: "queued" | "downloading" | "done";
  addedAt: string;
}

const QUEUE_STORAGE_KEY = "omnipulse_dl_queue_v1";

function notifyQueueChanged(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("omnipulse:dl-queue-changed"));
  }
}

export function getDownloadQueue(): DownloadQueueItem[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(QUEUE_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as DownloadQueueItem[]) : [];
  } catch {
    return [];
  }
}

function saveDownloadQueue(items: DownloadQueueItem[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(QUEUE_STORAGE_KEY, JSON.stringify(items.slice(0, 50)));
  } catch {
    // ignore storage quota errors
  }
  notifyQueueChanged();
}

export function enqueueDownloadJob(params: {
  assetId: string;
  title: string;
  format: "original" | "mp4" | "mp3" | "m4a";
  quality: "best" | "720p" | "480p";
  label: string;
}): DownloadQueueItem {
  const existing = getDownloadQueue();
  const duplicate = existing.find(
    (q) =>
      q.assetId === params.assetId &&
      q.format === params.format &&
      q.quality === params.quality &&
      q.status !== "done",
  );
  if (duplicate) return duplicate;

  const job: DownloadQueueItem = {
    id: `dlq_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    assetId: params.assetId,
    title: params.title,
    format: params.format,
    quality: params.quality,
    label: params.label,
    status: "queued",
    addedAt: new Date().toISOString(),
  };
  saveDownloadQueue([job, ...existing]);
  return job;
}

export function updateDownloadJobStatus(
  id: string,
  status: DownloadQueueItem["status"],
): void {
  const next = getDownloadQueue().map((item) =>
    item.id === id ? { ...item, status } : item,
  );
  saveDownloadQueue(next);
}

export function removeDownloadJob(id: string): void {
  saveDownloadQueue(getDownloadQueue().filter((item) => item.id !== id));
}

export function clearCompletedDownloadJobs(): void {
  saveDownloadQueue(
    getDownloadQueue().filter((item) => item.status !== "done"),
  );
}
