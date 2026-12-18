import {
  Download,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { apiFetch } from '../lib/apiClient.ts';
import type { VideoRecord } from '../shared/types.ts';

interface VideoPlayerProps {
  video: VideoRecord;
  onRegenerate?: (video: VideoRecord) => void;
  onThumbnailCaptured?: (videoId: string, thumbnailUrl: string) => void;
  autoCaptureThumbnail?: boolean;
}

function formatSeconds(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function VideoPlayer({
  video,
  onRegenerate,
  onThumbnailCaptured,
  autoCaptureThumbnail = true,
}: VideoPlayerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const capturedForIdRef = useRef<string | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [volume, setVolume] = useState(1);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(0);
  }, [video.id]);

  useEffect(() => {
    const handleFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', handleFsChange);
    return () => document.removeEventListener('fullscreenchange', handleFsChange);
  }, []);

  const togglePlay = async () => {
    const el = videoRef.current;
    if (!el) return;
    if (el.paused || el.ended) {
      try {
        await el.play();
      } catch {
        // ignore autoplay interruption
      }
    } else {
      el.pause();
    }
  };

  const toggleMute = () => {
    const el = videoRef.current;
    if (!el) return;
    const nextMuted = !isMuted;
    el.muted = nextMuted;
    setIsMuted(nextMuted);
  };

  const handleVolumeChange = (nextVol: number) => {
    const el = videoRef.current;
    if (!el) return;
    el.volume = nextVol;
    el.muted = nextVol === 0;
    setVolume(nextVol);
    setIsMuted(nextVol === 0);
  };

  const handleSeek = (nextTime: number) => {
    const el = videoRef.current;
    if (!el) return;
    el.currentTime = nextTime;
    setCurrentTime(nextTime);
  };

  const toggleFullscreen = async () => {
    const target = containerRef.current;
    if (!target) return;
    try {
      if (!document.fullscreenElement) {
        await target.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // fullscreen blocked or unsupported
    }
  };

  const captureFirstFrameThumbnail = async () => {
    if (!autoCaptureThumbnail || video.thumbnailUrl || capturedForIdRef.current === video.id) {
      return;
    }
    const el = videoRef.current;
    if (!el || el.videoWidth === 0 || el.videoHeight === 0) return;

    capturedForIdRef.current = video.id;
    try {
      const maxWidth = 640;
      const scale = Math.min(1, maxWidth / el.videoWidth);
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(el.videoWidth * scale);
      canvas.height = Math.round(el.videoHeight * scale);
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(el, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
      const res = await apiFetch(`/api/videos/${video.id}/thumbnail`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dataUrl }),
      });
      if (res.ok) {
        const data = (await res.json()) as { thumbnailUrl?: string };
        if (data.thumbnailUrl && onThumbnailCaptured) {
          onThumbnailCaptured(video.id, data.thumbnailUrl);
        }
      }
    } catch {
      // non-fatal thumbnail capture error
    }
  };

  const isPortrait = video.aspectRatio === '9:16';

  return (
    <div ref={containerRef} className="bg-[#0B0E17] border border-white/[0.08] rounded-xl overflow-hidden">
      <div className="relative bg-black flex items-center justify-center">
        <video
          ref={videoRef}
          src={video.videoUrl}
          playsInline
          preload="metadata"
          onClick={togglePlay}
          onPlay={() => setIsPlaying(true)}
          onPause={() => setIsPlaying(false)}
          onEnded={() => setIsPlaying(false)}
          onTimeUpdate={() => {
            if (videoRef.current) setCurrentTime(videoRef.current.currentTime);
          }}
          onLoadedMetadata={() => {
            if (videoRef.current) setDuration(videoRef.current.duration);
          }}
          onLoadedData={() => {
            void captureFirstFrameThumbnail();
          }}
          className={`w-full cursor-pointer object-contain ${
            isFullscreen
              ? 'max-h-[calc(100vh-110px)]'
              : isPortrait
                ? 'max-h-[520px] mx-auto'
                : 'max-h-[460px]'
          }`}
        />

        {!isPlaying && (
          <button
            type="button"
            onClick={togglePlay}
            aria-label="Play video"
            className="absolute inset-0 m-auto w-16 h-16 rounded-full bg-gradient-to-br from-sky-500 to-indigo-600 hover:from-sky-400 hover:to-indigo-500 text-white flex items-center justify-center transition-transform duration-150 hover:scale-105 shadow-lg"
          >
            <Play className="w-7 h-7 fill-current ml-0.5" />
          </button>
        )}
      </div>

      <div className="p-4 space-y-3 border-t border-white/[0.08]">
        <div className="flex items-center gap-3">
          <span className="text-xs font-mono tabular-nums text-slate-400 w-10">
            {formatSeconds(currentTime)}
          </span>
          <input
            type="range"
            min={0}
            max={duration || 1}
            step={0.05}
            value={Math.min(currentTime, duration || 1)}
            onChange={(e) => handleSeek(Number(e.target.value))}
            aria-label="Seek video timeline"
            className="flex-1 h-1.5 accent-sky-500 bg-slate-800 rounded-lg cursor-pointer"
          />
          <span className="text-xs font-mono tabular-nums text-slate-400 w-10 text-right">
            {formatSeconds(duration)}
          </span>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={togglePlay}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-white/[0.06] hover:bg-white/[0.12] text-white transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
            >
              {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
              <span>{isPlaying ? 'Pause' : 'Play'}</span>
            </button>

            <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-white/[0.04] border border-white/[0.06]">
              <button
                type="button"
                onClick={toggleMute}
                aria-label={isMuted ? 'Unmute video' : 'Mute video'}
                className="text-slate-300 hover:text-white p-1"
              >
                {isMuted || volume === 0 ? (
                  <VolumeX className="w-4 h-4" />
                ) : (
                  <Volume2 className="w-4 h-4" />
                )}
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={isMuted ? 0 : volume}
                onChange={(e) => handleVolumeChange(Number(e.target.value))}
                aria-label="Volume"
                className="w-20 h-1 accent-sky-500 bg-slate-700 rounded cursor-pointer"
              />
            </div>

            <button
              type="button"
              onClick={toggleFullscreen}
              aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
              className="inline-flex items-center justify-center p-2 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-slate-200 transition-colors min-h-[40px] min-w-[40px]"
            >
              {isFullscreen ? (
                <Minimize2 className="w-4 h-4" />
              ) : (
                <Maximize2 className="w-4 h-4" />
              )}
            </button>
          </div>

          <div className="flex items-center gap-2">
            {onRegenerate && (
              <button
                type="button"
                onClick={() => onRegenerate(video)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium text-slate-200 bg-white/[0.06] hover:bg-white/[0.12] transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Regenerate</span>
              </button>
            )}

            <a
              href={video.downloadUrl}
              download
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold text-white bg-gradient-to-r from-sky-500 via-indigo-600 to-violet-600 hover:from-sky-400 hover:to-violet-500 transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download MP4</span>
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
