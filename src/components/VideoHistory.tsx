import {
  AlertCircle,
  Ban,
  CheckCircle2,
  Download,
  History,
  Play,
  RotateCcw,
  Search,
  Trash2,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import type { HistoryEntry, VideoRecord } from '../shared/types.ts';

interface VideoHistoryProps {
  history: HistoryEntry[];
  videos: VideoRecord[];
  isLoading: boolean;
  onPlayVideo: (video: VideoRecord) => void;
  onReusePrompt: (entry: HistoryEntry) => void;
  onDeleteEntry: (entryId: string) => Promise<void>;
}

function formatDateTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function VideoHistory({
  history,
  videos,
  isLoading,
  onPlayVideo,
  onReusePrompt,
  onDeleteEntry,
}: VideoHistoryProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'completed' | 'failed' | 'cancelled'>(
    'all'
  );

  const videoMap = useMemo(() => {
    const map = new Map<string, VideoRecord>();
    for (const v of videos) map.set(v.id, v);
    return map;
  }, [videos]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return history.filter((entry) => {
      if (statusFilter !== 'all' && entry.status !== statusFilter) return false;
      if (!q) return true;
      return (
        entry.title.toLowerCase().includes(q) ||
        entry.prompt.toLowerCase().includes(q) ||
        entry.modelName.toLowerCase().includes(q) ||
        entry.providerName.toLowerCase().includes(q)
      );
    });
  }, [history, searchQuery, statusFilter]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter history by title, prompt, or provider..."
            className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#0B0F1A] border border-white/[0.09] text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-sky-500"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#0B0F1A] border border-white/[0.08] rounded-xl self-start">
          {(
            [
              ['all', 'All Runs'],
              ['completed', 'Completed'],
              ['failed', 'Failed'],
              ['cancelled', 'Cancelled'],
            ] as Array<['all' | 'completed' | 'failed' | 'cancelled', string]>
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              onClick={() => setStatusFilter(val)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                statusFilter === val
                  ? 'bg-sky-500/20 text-sky-300 border border-sky-500/30'
                  : 'text-slate-400 hover:text-white border border-transparent'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {!isLoading && filtered.length === 0 ? (
        <div className="rounded-2xl border border-white/[0.08] bg-[#0B0F1A] py-16 px-6 text-center space-y-3">
          <div className="w-12 h-12 rounded-xl bg-white/[0.04] border border-white/[0.08] flex items-center justify-center mx-auto">
            <History className="w-6 h-6 text-sky-400" />
          </div>
          <h2 className="font-display text-lg font-semibold text-white">
            No video history recorded
          </h2>
          <p className="text-sm text-slate-400 max-w-md mx-auto">
            Every generation attempt across configured providers, settings, and output status appears here for quick replay and prompt reuse.
          </p>
        </div>
      ) : (
        <div className="rounded-xl border border-white/[0.08] bg-[#0B0F1A] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-white/[0.08] text-xs font-medium text-slate-400">
                  <th className="py-3.5 px-4">Project &amp; Prompt</th>
                  <th className="py-3.5 px-4 whitespace-nowrap">Provider &amp; Model</th>
                  <th className="py-3.5 px-4 whitespace-nowrap">Settings</th>
                  <th className="py-3.5 px-4 whitespace-nowrap">Status</th>
                  <th className="py-3.5 px-4 whitespace-nowrap">Est. Cost</th>
                  <th className="py-3.5 px-4 whitespace-nowrap">Created</th>
                  <th className="py-3.5 px-4 text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06] text-sm">
                {filtered.map((entry) => {
                  const linkedVideo = entry.videoId ? videoMap.get(entry.videoId) : undefined;
                  return (
                    <tr
                      key={entry.id}
                      className="hover:bg-white/[0.02] transition-colors"
                    >
                      <td className="py-3.5 px-4 max-w-xs">
                        <div className="font-medium text-white truncate">{entry.title}</div>
                        <div className="text-xs text-slate-400 truncate mt-0.5">
                          {entry.prompt}
                        </div>
                        {entry.status === 'failed' && entry.errorMessage && (
                          <div className="text-xs text-rose-400 mt-1 truncate">
                            {entry.errorMessage}
                          </div>
                        )}
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="text-xs font-medium text-slate-200">
                          {entry.providerName}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {entry.modelName} ·{' '}
                          {entry.mode === 'image-to-video' ? 'Image to Video' : 'Text to Video'}
                        </div>
                      </td>

                      <td className="py-3.5 px-4 text-xs font-mono tabular-nums text-slate-400 whitespace-nowrap">
                        {entry.aspectRatio} · {entry.duration} · {entry.resolution} ·{' '}
                        {entry.quality}
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        {entry.status === 'completed' ? (
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-400">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Completed</span>
                          </span>
                        ) : entry.status === 'cancelled' ? (
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-400">
                            <Ban className="w-3.5 h-3.5" />
                            <span>Cancelled</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-400">
                            <AlertCircle className="w-3.5 h-3.5" />
                            <span>Failed</span>
                          </span>
                        )}
                      </td>

                      <td className="py-3.5 px-4 text-xs font-mono tabular-nums text-slate-300 whitespace-nowrap">
                        {entry.estimatedCostUsd > 0
                          ? `$${entry.estimatedCostUsd.toFixed(2)}`
                          : '—'}
                      </td>

                      <td className="py-3.5 px-4 text-xs font-mono tabular-nums text-slate-400 whitespace-nowrap">
                        {formatDateTime(entry.createdAt)}
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1.5">
                          {linkedVideo && (
                            <>
                              <button
                                type="button"
                                onClick={() => onPlayVideo(linkedVideo)}
                                title="Play video"
                                className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-white/[0.08] transition-colors"
                              >
                                <Play className="w-4 h-4" />
                              </button>
                              <a
                                href={linkedVideo.downloadUrl}
                                download
                                title="Download MP4"
                                className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-white/[0.08] transition-colors"
                              >
                                <Download className="w-4 h-4" />
                              </a>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => onReusePrompt(entry)}
                            title="Reuse prompt and settings"
                            className="p-2 rounded-lg text-slate-300 hover:text-sky-300 hover:bg-sky-500/10 transition-colors"
                          >
                            <RotateCcw className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void onDeleteEntry(entry.id)}
                            title="Remove history entry"
                            className="p-2 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
