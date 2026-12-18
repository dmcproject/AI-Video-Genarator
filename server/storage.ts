import fs from 'fs';
import path from 'path';
import type { HistoryEntry, VideoRecord } from '../src/shared/types.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const VIDEOS_DIR = path.resolve(DATA_DIR, 'videos');
const THUMBS_DIR = path.resolve(DATA_DIR, 'thumbnails');
const STORE_FILE = path.resolve(DATA_DIR, 'store.json');

const SAFE_ID_PATTERN = /^[a-zA-Z0-9_-]{8,64}$/;

interface PersistedStore {
  videos: VideoRecord[];
  history: HistoryEntry[];
}

function ensureDirectories(): void {
  fs.mkdirSync(VIDEOS_DIR, { recursive: true });
  fs.mkdirSync(THUMBS_DIR, { recursive: true });
}

export function isValidRecordId(id: string): boolean {
  return SAFE_ID_PATTERN.test(id);
}

function resolveConstrainedPath(baseDir: string, fileName: string): string {
  const resolved = path.resolve(baseDir, fileName);
  if (!resolved.startsWith(baseDir + path.sep)) {
    throw new Error('Invalid file path');
  }
  return resolved;
}

export function getVideoFilePath(id: string): string {
  if (!isValidRecordId(id)) {
    throw new Error('Invalid video identifier');
  }
  return resolveConstrainedPath(VIDEOS_DIR, `${id}.mp4`);
}

export function getThumbnailFilePath(id: string): string {
  if (!isValidRecordId(id)) {
    throw new Error('Invalid thumbnail identifier');
  }
  return resolveConstrainedPath(THUMBS_DIR, `${id}.jpg`);
}

function readStore(): PersistedStore {
  ensureDirectories();
  if (!fs.existsSync(STORE_FILE)) {
    return { videos: [], history: [] };
  }
  try {
    const raw = fs.readFileSync(STORE_FILE, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<PersistedStore>;
    return {
      videos: Array.isArray(parsed.videos) ? parsed.videos : [],
      history: Array.isArray(parsed.history) ? parsed.history : [],
    };
  } catch {
    return { videos: [], history: [] };
  }
}

function writeStore(store: PersistedStore): void {
  ensureDirectories();
  const tempFile = `${STORE_FILE}.tmp`;
  fs.writeFileSync(tempFile, JSON.stringify(store, null, 2), 'utf-8');
  fs.renameSync(tempFile, STORE_FILE);
}

export function saveVideoBuffer(id: string, buffer: Buffer): number {
  ensureDirectories();
  const filePath = getVideoFilePath(id);
  fs.writeFileSync(filePath, buffer);
  return buffer.byteLength;
}

export function saveThumbnailBuffer(id: string, buffer: Buffer): void {
  ensureDirectories();
  const filePath = getThumbnailFilePath(id);
  fs.writeFileSync(filePath, buffer);
}

export function listVideos(ownerId?: string, includeAll = false): VideoRecord[] {
  const store = readStore();
  return store.videos
    .filter((video) => {
      if (!includeAll && ownerId && video.ownerId !== ownerId) {
        return false;
      }
      try {
        return fs.existsSync(getVideoFilePath(video.id));
      } catch {
        return false;
      }
    })
    .map((video) => {
      let hasThumb = false;
      try {
        hasThumb = fs.existsSync(getThumbnailFilePath(video.id));
      } catch {
        hasThumb = false;
      }
      return {
        ...video,
        thumbnailUrl: hasThumb ? `/api/videos/${video.id}/thumbnail` : video.thumbnailUrl,
      };
    })
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

export function getVideoById(id: string): VideoRecord | undefined {
  if (!isValidRecordId(id)) return undefined;
  const store = readStore();
  return store.videos.find((v) => v.id === id);
}

export function addVideoRecord(record: VideoRecord): void {
  const store = readStore();
  store.videos = [record, ...store.videos.filter((v) => v.id !== record.id)];
  writeStore(store);
}

export function markVideoThumbnailSaved(id: string): VideoRecord | undefined {
  const store = readStore();
  const idx = store.videos.findIndex((v) => v.id === id);
  if (idx === -1) return undefined;
  store.videos[idx] = {
    ...store.videos[idx],
    thumbnailUrl: `/api/videos/${id}/thumbnail`,
  };
  writeStore(store);
  return store.videos[idx];
}

export function listHistory(ownerId?: string, includeAll = false): HistoryEntry[] {
  const store = readStore();
  return store.history
    .filter((entry) => includeAll || !ownerId || entry.ownerId === ownerId)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

export function addHistoryEntry(entry: HistoryEntry): void {
  const store = readStore();
  store.history = [entry, ...store.history.filter((h) => h.id !== entry.id)].slice(0, 300);
  writeStore(store);
}

export function deleteVideoAndFiles(id: string): boolean {
  if (!isValidRecordId(id)) return false;
  const store = readStore();
  const existed = store.videos.some((v) => v.id === id);
  store.videos = store.videos.filter((v) => v.id !== id);
  store.history = store.history.filter((h) => h.videoId !== id && h.id !== id);
  writeStore(store);

  try {
    const videoPath = getVideoFilePath(id);
    if (fs.existsSync(videoPath)) fs.unlinkSync(videoPath);
  } catch {
    // ignore cleanup error
  }

  try {
    const thumbPath = getThumbnailFilePath(id);
    if (fs.existsSync(thumbPath)) fs.unlinkSync(thumbPath);
  } catch {
    // ignore cleanup error
  }

  return existed;
}

export function getHistoryById(id: string): HistoryEntry | undefined {
  if (!isValidRecordId(id)) return undefined;
  const store = readStore();
  return store.history.find((h) => h.id === id);
}

export function deleteHistoryEntry(id: string): boolean {
  if (!isValidRecordId(id)) return false;
  const store = readStore();
  const prevLen = store.history.length;
  store.history = store.history.filter((h) => h.id !== id);
  writeStore(store);
  return store.history.length !== prevLen;
}
