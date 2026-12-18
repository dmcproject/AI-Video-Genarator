import { Download, Film, Play, Plus, RotateCcw, Search, Trash2, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { GenerationMode, VideoRecord } from '../shared/types.ts';
import { VideoPlayer } from './VideoPlayer.tsx';

interface VideoGalleryProps {
  videos: VideoRecord[];
  isLoading: boolean;
  selectedVideo: VideoRecord | null;
  onSelectVideo: (video: VideoRecord | null) => void;
  onDeleteVideo: (videoId: string) => Promise<void>;
  onRegenerate: (video: VideoRecord) => void;
  onCreateNew: () => void;
  onThumbnailCaptured: (videoId: string, thumbnailUrl: string) => void;
  autoCaptureThumbnails: boolean;
}

function formatDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function VideoGallery({
  videos,
  isLoading,
  selectedVideo,
  onSelectVideo,
  onDeleteVideo,
  onRegenerate,
  onCreateNew,
  onThumbnailCaptured,
  autoCaptureThumbnails,
}: VideoGalleryProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [modeFilter, setModeFilter] = useState<'all' | GenerationMode>('all');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const filteredVideos = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return videos.filter((video) => {
      if (modeFilter !== 'all' && video.mode !== modeFilter) return false;
      if (!q) return true;
      return (
        video.title.toLowerCase().includes(q) ||
        video.prompt.toLowerCase().includes(q) ||
        video.modelName.toLowerCase().includes(q) ||
        video.providerName.toLowerCase().includes(q)
      );
    });
  }, [videos, searchQuery, modeFilter]);

  const handleConfirmDelete = async (id: string) => {
    setDeletingId(id);
    try {
      await onDeleteVideo(id);
      setConfirmDeleteId(null);
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by title, prompt, provider, or model..."
            className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#0B0F1A] border border-white/[0.09] text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-sky-500"
          />
        </div>

        <div className="flex items-center gap-1 p-1 bg-[#0B0F1A] border border-white/[0.08] rounded-xl self-start">
          {(
            [
              ['all', 'All Videos'],
              ['text-to-video', 'Text to Video'],
              ['image-to-video', 'Image to Video'],
            ] as Array<['all' | GenerationMode, string]>
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              onClick={() => setModeFilter(val)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                modeFilter === val
                  ? 'bg-sky-500/20 text-sky-300 border border-sky-500/30'
                  : 'text-slate-400 hover:text-white border border-transparent'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Loading Skeleton */}
      {isLoading && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="rounded-xl border border-white/[0.08] bg-[#0B0F1A] overflow-hidden"
            >
              <div className="aspect-video bg-slate-900/70" />
              <div className="p-4 space-y-2.5">
                <div className="h-4 w-2/3 bg-slate-800/80 rounded" />
                <div className="h-3 w-1/2 bg-slate-800/50 rounded" />
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Empty State */}
      {!isLoading && filteredVideos.length === 0 && (
        <div className="rounded-2xl border border-white/[0.08] bg-[#0B0F1A] py-16 px-6 text-center space-y-4">
          <div className="w-12 h-12 rounded-xl bg-white/[0.04] border border-white/[0.08] flex items-center justify-center mx-auto">
            <Film className="w-6 h-6 text-sky-400" />
          </div>
          <div className="space-y-1 max-w-md mx-auto">
            <h2 className="font-display text-lg font-semibold text-white">
              {videos.length === 0 ? 'No generated videos yet' : 'No matching videos'}
            </h2>
            <p className="text-sm text-slate-400">
              {videos.length === 0
                ? 'Your generated AI videos will be saved here with MP4 downloads, previews, and regeneration controls.'
                : 'Try adjusting your search query or mode filter.'}
            </p>
          </div>
          {videos.length === 0 && (
            <button
              type="button"
              onClick={onCreateNew}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-semibold text-white bg-gradient-to-r from-sky-500 via-indigo-600 to-violet-600 hover:from-sky-400 hover:to-violet-500 transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>Generate First Video</span>
            </button>
          )}
        </div>
      )}

      {/* Video Grid */}
      {!isLoading && filteredVideos.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {filteredVideos.map((video) => (
            <article
              key={video.id}
              className="rounded-xl border border-white/[0.08] bg-[#0B0F1A] overflow-hidden flex flex-col"
            >
              <button
                type="button"
                onClick={() => onSelectVideo(video)}
                className="group relative aspect-video bg-black overflow-hidden text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
              >
                {video.thumbnailUrl ? (
                  <img
                    src={video.thumbnailUrl}
                    alt={video.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                  />
                ) : (
                  <div className="w-full h-full bg-gradient-to-br from-[#0F1629] via-[#0B0E1A] to-[#1D1230] flex flex-col items-center justify-center gap-2">
                    <Film className="w-8 h-8 text-sky-400/70" />
                    <span className="text-xs text-slate-400">Click to play</span>
                  </div>
                )}

                <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent opacity-85 group-hover:opacity-100 transition-opacity flex items-end justify-between p-3">
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-white">
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>Play</span>
                  </span>
                  <span className="text-xs font-mono tabular-nums text-slate-200">
                    {video.duration} · {video.aspectRatio}
                  </span>
                </div>
              </button>

              <div className="p-4 flex-1 flex flex-col justify-between gap-4">
                <div className="space-y-1.5">
                  <h3 className="font-display text-base font-semibold text-white truncate">
                    {video.title}
                  </h3>
                  <p className="text-xs text-sky-300/90 truncate">
                    {video.providerName} · {video.modelName}
                  </p>
                  <p className="text-xs text-slate-400 tabular-nums">
                    {formatDate(video.createdAt)} · {video.duration} · {video.resolution} ·{' '}
                    {video.quality}
                  </p>
                </div>

                {confirmDeleteId === video.id ? (
                  <div className="flex items-center justify-between gap-2 pt-3 border-t border-white/[0.07]">
                    <span className="text-xs text-rose-300">Delete permanently?</span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="px-2.5 py-1.5 rounded-md text-xs text-slate-300 hover:text-white bg-white/[0.06]"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={deletingId === video.id}
                        onClick={() => handleConfirmDelete(video.id)}
                        className="px-2.5 py-1.5 rounded-md text-xs font-medium text-white bg-rose-600 hover:bg-rose-500 disabled:opacity-50"
                      >
                        {deletingId === video.id ? 'Deleting…' : 'Delete'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-2 pt-3 border-t border-white/[0.07]">
                    <div className="flex items-center gap-1.5">
                      <a
                        href={video.downloadUrl}
                        download
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-white bg-white/[0.06] hover:bg-white/[0.12] transition-colors whitespace-nowrap"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>MP4</span>
                      </a>

                      <button
                        type="button"
                        onClick={() => onRegenerate(video)}
                        title="Regenerate with same settings"
                        className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg text-xs font-medium text-slate-300 hover:text-white bg-white/[0.04] hover:bg-white/[0.1] transition-colors whitespace-nowrap"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Reuse</span>
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(video.id)}
                      aria-label={`Delete ${video.title}`}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors whitespace-nowrap"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete</span>
                    </button>
                  </div>
                )}
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Cinema Preview Modal */}
      {selectedVideo && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={selectedVideo.title}
        >
          <div className="w-full max-w-4xl bg-[#0B0E17] border border-white/[0.1] rounded-2xl overflow-hidden shadow-2xl max-h-[92vh] overflow-y-auto">
            <div className="px-5 py-4 flex items-center justify-between gap-4 border-b border-white/[0.08]">
              <div className="min-w-0">
                <h2 className="font-display text-lg font-semibold text-white truncate">
                  {selectedVideo.title}
                </h2>
                <p className="text-xs text-slate-400 tabular-nums mt-0.5">
                  {selectedVideo.providerName} · {selectedVideo.modelName} ·{' '}
                  {formatDate(selectedVideo.createdAt)} · {selectedVideo.duration} ·{' '}
                  {selectedVideo.resolution} · {selectedVideo.aspectRatio}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onSelectVideo(null)}
                aria-label="Close video player"
                className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.08] transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <VideoPlayer
                video={selectedVideo}
                onRegenerate={(vid) => {
                  onSelectVideo(null);
                  onRegenerate(vid);
                }}
                onThumbnailCaptured={onThumbnailCaptured}
                autoCaptureThumbnail={autoCaptureThumbnails}
              />

              <div className="text-xs text-slate-400 leading-relaxed bg-[#07090F] border border-white/[0.07] rounded-xl p-3.5">
                <span className="text-slate-200 font-medium">Prompt: </span>
                {selectedVideo.prompt}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
