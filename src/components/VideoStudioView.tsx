import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronUp,
  Film,
  Image as ImageIcon,
  Info,
  KeyRound,
  Loader2,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
  XCircle,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent, DragEvent } from 'react';
import { SAMPLE_REFERENCE_IMAGES, TEXT_PROMPT_TEMPLATES } from '../constants/samples.ts';
import { apiFetch } from '../lib/apiClient.ts';
import { getVideoModelById } from '../shared/models.ts';
import type {
  AspectRatioOption,
  DashboardSection,
  GenerationMode,
  PromptDirectorDetails,
  ProviderStatusSummary,
  UserPreferences,
  VideoDurationOption,
  VideoGenerationJob,
  VideoQualityOption,
  VideoRecord,
  VideoResolutionOption,
} from '../shared/types.ts';
import { VideoPlayer } from './VideoPlayer.tsx';

interface VideoStudioViewProps {
  mode: GenerationMode;
  providers: ProviderStatusSummary[];
  preferences: UserPreferences;
  isSignedIn: boolean;
  isAdmin: boolean;
  prefillRequest: {
    key: number;
    mode: GenerationMode;
    prompt: string;
    negativePrompt?: string;
    modelId?: string;
    aspectRatio?: AspectRatioOption;
    resolution?: VideoResolutionOption;
    quality?: VideoQualityOption;
    duration?: VideoDurationOption;
    imageDataUrl?: string;
    imageMimeType?: string;
    imageName?: string;
  } | null;
  onSignIn: () => void;
  onNavigate: (section: DashboardSection) => void;
  onVideoCompleted: (video: VideoRecord) => void;
  onHistoryRecorded: (job: VideoGenerationJob) => void;
  onThumbnailCaptured: (videoId: string, thumbnailUrl: string) => void;
}

const ACCEPTED_TYPES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

interface UploadedImageState {
  dataUrl: string;
  mimeType: string;
  name: string;
  sizeBytes: number;
  width?: number;
  height?: number;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function VideoStudioView({
  mode,
  providers,
  preferences,
  isSignedIn,
  isAdmin,
  prefillRequest,
  onSignIn,
  onNavigate,
  onVideoCompleted,
  onHistoryRecorded,
  onThumbnailCaptured,
}: VideoStudioViewProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Only show models belonging to providers that are configured & enabled AND support the current mode
  const availableModels = useMemo(() => {
    return providers
      .filter((p) => p.available)
      .flatMap((p) => p.models)
      .filter((m) => m.supportedModes.includes(mode));
  }, [providers, mode]);

  const [selectedModelId, setSelectedModelId] = useState<string>(
    availableModels[0]?.id ?? 'gemini-omni-1.2-flash'
  );
  const [promptLanguage, setPromptLanguage] = useState<'en' | 'ta'>(
    preferences.preferredLanguage || 'en'
  );
  const [prompt, setPrompt] = useState<string>('');
  const [negativePrompt, setNegativePrompt] = useState<string>('');
  const [originalPromptBeforeEnhance, setOriginalPromptBeforeEnhance] = useState<string | null>(
    null
  );

  const [aspectRatio, setAspectRatio] = useState<AspectRatioOption>(
    preferences.defaultAspectRatio || '16:9'
  );
  const [resolution, setResolution] = useState<VideoResolutionOption>('720p');
  const [quality, setQuality] = useState<VideoQualityOption>(preferences.defaultQuality || 'High');
  const [duration, setDuration] = useState<VideoDurationOption>('10s');

  const [showDirectorPanel, setShowDirectorPanel] = useState(false);
  const [director, setDirector] = useState<PromptDirectorDetails>({});

  const [uploadedImage, setUploadedImage] = useState<UploadedImageState | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [loadingSampleId, setLoadingSampleId] = useState<string | null>(null);

  const [isEnhancing, setIsEnhancing] = useState(false);
  const [enhanceError, setEnhanceError] = useState<string | null>(null);

  const [activeJob, setActiveJob] = useState<VideoGenerationJob | null>(null);
  const [formError, setFormError] = useState<{
    message: string;
    hint?: string;
    suggestedProviders?: Array<{ providerId: string; providerName: string }>;
  } | null>(null);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  // Keep selected model valid within availableModels
  useEffect(() => {
    if (availableModels.length > 0 && !availableModels.some((m) => m.id === selectedModelId)) {
      setSelectedModelId(availableModels[0].id);
    }
  }, [availableModels, selectedModelId]);

  const activeModel = useMemo(
    () =>
      availableModels.find((m) => m.id === selectedModelId) ??
      availableModels[0] ??
      getVideoModelById(selectedModelId),
    [availableModels, selectedModelId]
  );

  // Apply external prefill (from Prompt Enhancer, Image Generator, History, or Regenerate)
  useEffect(() => {
    if (!prefillRequest) return;
    setPrompt(prefillRequest.prompt);
    setNegativePrompt(prefillRequest.negativePrompt ?? '');
    setOriginalPromptBeforeEnhance(null);
    if (
      prefillRequest.modelId &&
      availableModels.some((m) => m.id === prefillRequest.modelId)
    ) {
      setSelectedModelId(prefillRequest.modelId);
    }
    if (prefillRequest.aspectRatio) setAspectRatio(prefillRequest.aspectRatio);
    if (prefillRequest.resolution) setResolution(prefillRequest.resolution);
    if (prefillRequest.quality) setQuality(prefillRequest.quality);
    if (prefillRequest.duration) setDuration(prefillRequest.duration);
    if (prefillRequest.imageDataUrl && prefillRequest.imageMimeType) {
      setUploadedImage({
        dataUrl: prefillRequest.imageDataUrl,
        mimeType: prefillRequest.imageMimeType,
        name: prefillRequest.imageName || 'generated-frame.png',
        sizeBytes: Math.round((prefillRequest.imageDataUrl.length * 3) / 4),
      });
    }
    setFormError(null);
  }, [prefillRequest, availableModels]);

  // Constrain video settings strictly to activeModel capabilities
  useEffect(() => {
    if (!activeModel.supportedAspectRatios.includes(aspectRatio)) {
      setAspectRatio(activeModel.supportedAspectRatios[0]);
    }
    if (!activeModel.supportedResolutions.includes(resolution)) {
      setResolution(activeModel.defaultResolution);
    }
    if (!activeModel.supportedDurations.includes(duration)) {
      setDuration(activeModel.defaultDuration);
    }
    if (!activeModel.supportedQualities.includes(quality)) {
      setQuality(activeModel.supportedQualities[0]);
    }
  }, [activeModel, aspectRatio, resolution, duration, quality]);

  // Elapsed timer
  useEffect(() => {
    if (
      !activeJob ||
      activeJob.status === 'completed' ||
      activeJob.status === 'failed' ||
      activeJob.status === 'cancelled'
    ) {
      return;
    }
    const timer = window.setInterval(() => {
      const secs = Math.max(
        0,
        Math.floor((Date.now() - new Date(activeJob.createdAt).getTime()) / 1000)
      );
      setElapsedSeconds(secs);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [activeJob]);

  // Poll job status
  useEffect(() => {
    if (
      !activeJob ||
      activeJob.status === 'completed' ||
      activeJob.status === 'failed' ||
      activeJob.status === 'cancelled'
    ) {
      return;
    }

    let cancelled = false;
    const poll = async () => {
      try {
        const res = await apiFetch(`/api/videos/status/${activeJob.id}`);
        if (!res.ok) return;
        const data = (await res.json()) as { job?: VideoGenerationJob };
        if (cancelled || !data.job) return;
        setActiveJob(data.job);
        if (data.job.status === 'completed' && data.job.video) {
          onVideoCompleted(data.job.video);
          onHistoryRecorded(data.job);
        } else if (data.job.status === 'failed' || data.job.status === 'cancelled') {
          onHistoryRecorded(data.job);
        }
      } catch {
        // transient network hiccup
      }
    };

    const interval = window.setInterval(() => {
      void poll();
    }, 2500);

    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, [activeJob, onVideoCompleted, onHistoryRecorded]);

  const processFile = (file: File) => {
    setFormError(null);
    const mime = file.type.toLowerCase();
    if (!ACCEPTED_TYPES.has(mime)) {
      setFormError({
        message: 'Unsupported image format. Please upload JPG, PNG, JPEG, or WEBP.',
      });
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      setFormError({
        message: `Image file is ${formatBytes(file.size)}. Maximum allowed size is 10 MB.`,
      });
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl) return;
      const img = new Image();
      img.onload = () => {
        setUploadedImage({
          dataUrl,
          mimeType: mime === 'image/jpg' ? 'image/jpeg' : mime,
          name: file.name,
          sizeBytes: file.size,
          width: img.naturalWidth,
          height: img.naturalHeight,
        });
      };
      img.onerror = () => {
        setFormError({ message: 'Unable to read the selected image file.' });
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) processFile(file);
    e.target.value = '';
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) processFile(file);
  };

  const handleSelectSampleImage = async (sampleId: string) => {
    const sample = SAMPLE_REFERENCE_IMAGES.find((s) => s.id === sampleId);
    if (!sample) return;
    setLoadingSampleId(sampleId);
    setFormError(null);
    try {
      const res = await fetch(sample.imageUrl);
      const blob = await res.blob();
      const file = new File([blob], `${sample.id}.jpg`, { type: 'image/jpeg' });
      processFile(file);
      if (!prompt.trim()) {
        setPrompt(sample.suggestedMotionPrompt);
      }
    } catch {
      setFormError({ message: 'Could not load the studio sample frame.' });
    } finally {
      setLoadingSampleId(null);
    }
  };

  const composeDirectorDetailsIntoPrompt = () => {
    const parts: string[] = [];
    if (director.subject?.trim()) parts.push(director.subject.trim());
    if (director.environment?.trim()) parts.push(`in ${director.environment.trim()}`);
    if (director.characters?.trim()) parts.push(`featuring ${director.characters.trim()}`);
    if (director.action?.trim()) parts.push(director.action.trim());
    if (director.camera?.trim()) parts.push(`Camera: ${director.camera.trim()}`);
    if (director.lighting?.trim()) parts.push(`Lighting: ${director.lighting.trim()}`);
    if (director.style?.trim()) parts.push(`Style: ${director.style.trim()}`);
    if (parts.length === 0) return;
    const text = parts.join('. ');
    setPrompt((prev) => (prev.trim() ? `${prev.trim()} ${text}` : text));
  };

  const handleEnhancePrompt = async () => {
    setEnhanceError(null);
    setFormError(null);
    if (!isSignedIn) {
      setEnhanceError('Please sign in with Google to use AI prompt enhancement.');
      return;
    }
    const hasDetails = Object.values(director).some((v) => Boolean(v?.trim()));
    if (!prompt.trim() && !hasDetails) {
      setEnhanceError('Enter a starting prompt or scene details before enhancing.');
      return;
    }

    setIsEnhancing(true);
    const snapshot = prompt;
    try {
      const res = await apiFetch('/api/prompts/enhance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt,
          mode,
          style: 'cinematic',
          language: promptLanguage,
          details: director,
          imageBase64: mode === 'image-to-video' ? uploadedImage?.dataUrl : undefined,
          imageMimeType: mode === 'image-to-video' ? uploadedImage?.mimeType : undefined,
        }),
      });
      const data = (await res.json()) as { enhancedPrompt?: string; message?: string };
      if (!res.ok || !data.enhancedPrompt) {
        setEnhanceError(data.message || 'Unable to enhance prompt.');
        return;
      }
      setOriginalPromptBeforeEnhance(snapshot);
      setPrompt(data.enhancedPrompt);
    } catch {
      setEnhanceError('Network error while enhancing prompt.');
    } finally {
      setIsEnhancing(false);
    }
  };

  const handleGenerateVideo = async () => {
    setFormError(null);
    setEnhanceError(null);

    if (!isSignedIn) {
      onSignIn();
      return;
    }

    if (availableModels.length === 0) {
      setFormError({
        message: 'No configured AI video providers are currently available for this mode.',
        hint: isAdmin
          ? 'Open API Configuration to add a provider key or enable a provider in AI Model Settings.'
          : 'Ask an administrator to configure a video provider API key.',
      });
      return;
    }

    if (mode === 'image-to-video' && !uploadedImage) {
      setFormError({
        message: 'Please upload a JPG, PNG, JPEG, or WEBP reference image.',
      });
      return;
    }

    if (!prompt.trim()) {
      setFormError({
        message:
          mode === 'image-to-video'
            ? 'Enter a motion prompt describing how the image should animate.'
            : 'Enter a text prompt describing the video you want to generate.',
      });
      return;
    }

    setElapsedSeconds(0);
    try {
      const res = await apiFetch('/api/videos/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode,
          prompt: prompt.trim(),
          negativePrompt: activeModel.supportsNegativePrompt ? negativePrompt.trim() : undefined,
          modelId: activeModel.id,
          aspectRatio,
          resolution,
          quality,
          duration,
          imageBase64: mode === 'image-to-video' ? uploadedImage?.dataUrl : undefined,
          imageMimeType: mode === 'image-to-video' ? uploadedImage?.mimeType : undefined,
        }),
      });
      const data = (await res.json()) as {
        job?: VideoGenerationJob;
        message?: string;
        hint?: string;
        suggestedProviders?: Array<{ providerId: string; providerName: string }>;
      };

      if (!res.ok || !data.job) {
        setFormError({
          message: data.message || 'Unable to start video generation.',
          hint: data.hint,
          suggestedProviders: data.suggestedProviders,
        });
        return;
      }
      setActiveJob(data.job);
    } catch {
      setFormError({ message: 'Network error submitting generation job.' });
    }
  };

  const handleCancelJob = async () => {
    if (!activeJob) return;
    try {
      const res = await apiFetch(`/api/videos/${activeJob.id}/cancel`, { method: 'POST' });
      const data = (await res.json()) as { job?: VideoGenerationJob };
      if (res.ok && data.job) {
        setActiveJob(data.job);
        onHistoryRecorded(data.job);
      }
    } catch {
      // ignore cancel network error
    }
  };

  const isGenerating =
    activeJob !== null &&
    activeJob.status !== 'completed' &&
    activeJob.status !== 'failed' &&
    activeJob.status !== 'cancelled';

  const switchToAlternativeProvider = (providerId: string) => {
    const altModel = availableModels.find((m) => m.providerId === providerId);
    if (altModel) {
      setSelectedModelId(altModel.id);
      setFormError(null);
      setActiveJob(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* No Configured Providers Banner */}
      {availableModels.length === 0 && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <KeyRound className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <p className="text-sm font-semibold text-amber-100">
                No AI Video Providers Configured
              </p>
              <p className="text-xs text-amber-200/80">
                Configure at least one provider (Google Veo, Kling AI, Runway, Luma AI, Pika, or Hugging Face) to generate real videos.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate(isAdmin ? 'api-config' : 'model-settings')}
            className="px-4 py-2 rounded-lg text-xs font-semibold text-slate-950 bg-amber-400 hover:bg-amber-300 transition-colors whitespace-nowrap shrink-0"
          >
            {isAdmin ? 'Open API Configuration' : 'View Model Status'}
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left Creation Panel */}
        <section className="xl:col-span-6 rounded-2xl border border-white/[0.08] bg-[#0B0F1A]/90 backdrop-blur-md p-5 sm:p-6 space-y-5">
          {/* Dynamic Model Selector */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="studio-model-select" className="text-sm font-medium text-slate-200">
                AI Provider &amp; Model
              </label>
              <span className="text-xs text-slate-400">
                {availableModels.length} configured
              </span>
            </div>

            {availableModels.length > 0 ? (
              <>
                <select
                  id="studio-model-select"
                  value={activeModel.id}
                  onChange={(e) => setSelectedModelId(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#060911] border border-white/[0.1] text-sm text-white focus:outline-none focus:border-sky-500"
                >
                  {availableModels.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.providerName} — {m.name} ({m.pricingLabel})
                    </option>
                  ))}
                </select>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400 pt-0.5">
                  <span>
                    {activeModel.providerName} · {activeModel.pricingLabel}
                  </span>
                  {activeModel.estimatedCostPerVideoUsd !== null && (
                    <span className="font-mono tabular-nums text-slate-300">
                      Est. ${activeModel.estimatedCostPerVideoUsd.toFixed(2)} / clip
                    </span>
                  )}
                </div>
              </>
            ) : (
              <div className="px-3.5 py-3 rounded-xl bg-[#060911] border border-white/[0.08] text-xs text-slate-400">
                No active models available for {mode}.
              </div>
            )}
          </div>

          {/* Image Upload Zone for Image-to-Video */}
          {mode === 'image-to-video' && (
            <div className="space-y-3 pt-3 border-t border-white/[0.07]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-medium text-slate-200">Reference Image</span>
                <span className="text-xs text-slate-500">JPG, PNG, JPEG, WEBP · Max 10 MB</span>
              </div>

              {activeModel.imageRequirementsNote && (
                <p className="text-xs text-slate-400 flex items-center gap-1.5">
                  <Info className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                  <span>{activeModel.imageRequirementsNote}</span>
                </p>
              )}

              <input
                ref={fileInputRef}
                type="file"
                accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                onChange={handleFileChange}
                className="sr-only"
                aria-label="Upload reference image"
              />

              {!uploadedImage ? (
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragging(true);
                  }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={handleDrop}
                  onClick={() => fileInputRef.current?.click()}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      fileInputRef.current?.click();
                    }
                  }}
                  className={`rounded-xl border border-dashed p-6 text-center cursor-pointer transition-colors ${
                    isDragging
                      ? 'border-sky-400 bg-sky-500/10'
                      : 'border-white/[0.15] bg-[#060911] hover:border-sky-500/50'
                  }`}
                >
                  <Upload className="w-7 h-7 text-sky-400 mx-auto mb-2" />
                  <p className="text-sm font-medium text-slate-200">
                    Click to upload or drag and drop reference image
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    Previewed before sending to {activeModel.providerName}
                  </p>
                </div>
              ) : (
                <div className="rounded-xl overflow-hidden border border-white/[0.1] bg-[#060911]">
                  <div className="aspect-video bg-black flex items-center justify-center">
                    <img
                      src={uploadedImage.dataUrl}
                      alt={uploadedImage.name}
                      referrerPolicy="no-referrer"
                      className="max-h-60 w-full object-contain"
                    />
                  </div>
                  <div className="px-3.5 py-2.5 flex items-center justify-between gap-3 border-t border-white/[0.08]">
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-slate-200 truncate">
                        {uploadedImage.name}
                      </p>
                      <p className="text-xs text-slate-500 tabular-nums">
                        {uploadedImage.width && uploadedImage.height
                          ? `${uploadedImage.width}×${uploadedImage.height} · `
                          : ''}
                        {formatBytes(uploadedImage.sizeBytes)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="px-2.5 py-1.5 rounded-md text-xs text-slate-300 bg-white/[0.06] hover:bg-white/[0.12]"
                      >
                        Replace
                      </button>
                      <button
                        type="button"
                        onClick={() => setUploadedImage(null)}
                        aria-label="Remove uploaded image"
                        className="p-1.5 rounded-md text-slate-400 hover:text-rose-400"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-3 gap-2.5">
                {SAMPLE_REFERENCE_IMAGES.map((sample) => (
                  <button
                    key={sample.id}
                    type="button"
                    disabled={loadingSampleId === sample.id}
                    onClick={() => handleSelectSampleImage(sample.id)}
                    className="group text-left rounded-lg overflow-hidden border border-white/[0.08] hover:border-sky-500/60 bg-[#060911]"
                  >
                    <div className="aspect-video overflow-hidden">
                      <img
                        src={sample.imageUrl}
                        alt={sample.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                      />
                    </div>
                    <div className="px-2 py-1.5">
                      <p className="text-[11px] font-medium text-slate-300 truncate">
                        {loadingSampleId === sample.id ? 'Loading…' : sample.title}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Prompt Input (Tamil & English) */}
          <div className="space-y-3 pt-3 border-t border-white/[0.07]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-3">
                <label htmlFor="studio-prompt-input" className="text-sm font-medium text-slate-200">
                  {mode === 'image-to-video' ? 'Motion Prompt' : 'Video Prompt'}
                </label>

                <div className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-[#060911] border border-white/[0.08]">
                  <button
                    type="button"
                    onClick={() => setPromptLanguage('en')}
                    className={`px-2 py-1 rounded-md text-[11px] font-medium transition-colors ${
                      promptLanguage === 'en'
                        ? 'bg-sky-500/20 text-sky-300'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    English
                  </button>
                  <button
                    type="button"
                    onClick={() => setPromptLanguage('ta')}
                    className={`px-2 py-1 rounded-md text-[11px] font-medium transition-colors ${
                      promptLanguage === 'ta'
                        ? 'bg-sky-500/20 text-sky-300'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    தமிழ்
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {originalPromptBeforeEnhance !== null && (
                  <button
                    type="button"
                    onClick={() => {
                      setPrompt(originalPromptBeforeEnhance);
                      setOriginalPromptBeforeEnhance(null);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs text-slate-300 bg-white/[0.06] hover:bg-white/[0.12]"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Revert</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleEnhancePrompt}
                  disabled={isEnhancing || isGenerating}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-sky-200 bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/30 transition-colors disabled:opacity-50"
                >
                  {isEnhancing ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Wand2 className="w-3.5 h-3.5" />
                  )}
                  <span>{isEnhancing ? 'Enhancing…' : 'Enhance with AI'}</span>
                </button>
              </div>
            </div>

            <textarea
              id="studio-prompt-input"
              rows={5}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder={
                promptLanguage === 'ta'
                  ? 'நீங்கள் உருவாக்க விரும்பும் வீடியோவை தமிழ் அல்லது ஆங்கிலத்தில் விவரிக்கவும்...'
                  : mode === 'image-to-video'
                    ? 'Describe how the uploaded image should move...'
                    : 'Describe the video you want to create (English or Tamil)...'
              }
              className="w-full px-3.5 py-3 rounded-xl bg-[#060911] border border-white/[0.1] text-sm text-white leading-relaxed placeholder:text-slate-600 focus:outline-none focus:border-sky-500 resize-y min-h-[120px]"
            />

            {mode === 'text-to-video' && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs text-slate-500">Examples:</span>
                {TEXT_PROMPT_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.label}
                    type="button"
                    onClick={() => setPrompt(tpl.prompt)}
                    className="px-2.5 py-1 rounded-md text-xs text-slate-300 bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.07]"
                  >
                    {tpl.label}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() =>
                    setPrompt(
                      'அதிகாலை பனியில் தஞ்சாவூர் பெரிய கோவில் கோபுரம் மீது மெதுவாக நகரும் சினிமாட்டிக் ட்ரோன் காட்சி, தங்க நிற சூரிய ஒளி, அமைதியான இசை.'
                    )
                  }
                  className="px-2.5 py-1 rounded-md text-xs text-sky-300 bg-sky-500/10 hover:bg-sky-500/20 border border-sky-500/20"
                >
                  தமிழ் உதாரணம்
                </button>
              </div>
            )}

            {activeModel.supportsNegativePrompt && (
              <div>
                <label
                  htmlFor="negative-prompt-input"
                  className="block text-xs font-medium text-slate-400 mb-1"
                >
                  Negative Prompt (supported by {activeModel.shortLabel})
                </label>
                <input
                  id="negative-prompt-input"
                  type="text"
                  value={negativePrompt}
                  onChange={(e) => setNegativePrompt(e.target.value)}
                  placeholder="blur, watermark, distorted faces, jittery motion..."
                  className="w-full px-3.5 py-2 rounded-lg bg-[#060911] border border-white/[0.09] text-xs text-white placeholder:text-slate-600 focus:outline-none focus:border-sky-500"
                />
              </div>
            )}

            {enhanceError && (
              <div className="flex items-start gap-2 rounded-lg bg-amber-500/10 border border-amber-500/25 px-3 py-2 text-xs text-amber-200">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
                <span>{enhanceError}</span>
              </div>
            )}
          </div>

          {/* Cinematic Direction Selectors */}
          <div className="pt-2 border-t border-white/[0.07]">
            <button
              type="button"
              onClick={() => setShowDirectorPanel((v) => !v)}
              className="w-full flex items-center justify-between gap-2 py-1.5 text-sm font-medium text-slate-300 hover:text-white"
            >
              <span className="flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 text-sky-400" />
                <span>Cinematic Style, Camera, Lighting &amp; Scene Controls</span>
              </span>
              {showDirectorPanel ? (
                <ChevronUp className="w-4 h-4 text-slate-400" />
              ) : (
                <ChevronDown className="w-4 h-4 text-slate-400" />
              )}
            </button>

            {showDirectorPanel && (
              <div className="mt-3 space-y-3 pt-3 border-t border-white/[0.06]">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Cinematic Style</label>
                    <select
                      value={director.style ?? ''}
                      onChange={(e) => setDirector((d) => ({ ...d, style: e.target.value }))}
                      className="w-full px-3 py-2 rounded-lg bg-[#060911] border border-white/[0.09] text-xs text-white"
                    >
                      <option value="">Select style…</option>
                      <option value="35mm anamorphic cinema">35mm Anamorphic Cinema</option>
                      <option value="photorealistic documentary">Photorealistic Documentary</option>
                      <option value="high-craft 3D animation">3D Animation</option>
                      <option value="luxury commercial advertisement">Commercial Advertisement</option>
                      <option value="film noir dramatic contrast">Film Noir</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Camera Movement</label>
                    <select
                      value={director.camera ?? ''}
                      onChange={(e) => setDirector((d) => ({ ...d, camera: e.target.value }))}
                      className="w-full px-3 py-2 rounded-lg bg-[#060911] border border-white/[0.09] text-xs text-white"
                    >
                      <option value="">Select camera move…</option>
                      <option value="slow smooth dolly push-in">Slow Dolly Push-In</option>
                      <option value="sweeping aerial drone shot">Aerial Drone Sweep</option>
                      <option value="lateral tracking shot">Lateral Tracking Shot</option>
                      <option value="orbiting 360 arc">Orbiting Arc</option>
                      <option value="handheld documentary follow">Handheld Follow</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Lighting</label>
                    <select
                      value={director.lighting ?? ''}
                      onChange={(e) => setDirector((d) => ({ ...d, lighting: e.target.value }))}
                      className="w-full px-3 py-2 rounded-lg bg-[#060911] border border-white/[0.09] text-xs text-white"
                    >
                      <option value="">Select lighting…</option>
                      <option value="golden hour warm sunlight">Golden Hour Sunlight</option>
                      <option value="blue twilight ambient glow">Twilight Blue Hour</option>
                      <option value="dramatic chiaroscuro studio rim light">Dramatic Studio Rim</option>
                      <option value="soft overcast diffused daylight">Soft Diffused Daylight</option>
                      <option value="rainy night reflections and warm lanterns">Night Reflections</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Environment</label>
                    <input
                      type="text"
                      value={director.environment ?? ''}
                      onChange={(e) => setDirector((d) => ({ ...d, environment: e.target.value }))}
                      placeholder="e.g. Misty alpine forest at dawn"
                      className="w-full px-3 py-2 rounded-lg bg-[#060911] border border-white/[0.09] text-xs text-white placeholder:text-slate-600"
                    />
                  </div>

                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Characters</label>
                    <input
                      type="text"
                      value={director.characters ?? ''}
                      onChange={(e) => setDirector((d) => ({ ...d, characters: e.target.value }))}
                      placeholder="e.g. Traveler in dark wool coat"
                      className="w-full px-3 py-2 rounded-lg bg-[#060911] border border-white/[0.09] text-xs text-white placeholder:text-slate-600"
                    />
                  </div>

                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Action Description</label>
                    <input
                      type="text"
                      value={director.action ?? ''}
                      onChange={(e) => setDirector((d) => ({ ...d, action: e.target.value }))}
                      placeholder="e.g. Walking slowly toward glowing arch"
                      className="w-full px-3 py-2 rounded-lg bg-[#060911] border border-white/[0.09] text-xs text-white placeholder:text-slate-600"
                    />
                  </div>
                </div>

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setDirector({})}
                    className="px-3 py-1.5 rounded-lg text-xs text-slate-400 hover:text-white"
                  >
                    Clear
                  </button>
                  <button
                    type="button"
                    onClick={composeDirectorDetailsIntoPrompt}
                    className="px-3 py-1.5 rounded-lg text-xs font-medium text-white bg-white/[0.08] hover:bg-white/[0.14]"
                  >
                    Apply to Prompt
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Model-Constrained Video Settings */}
          <div className="space-y-4 pt-3 border-t border-white/[0.07]">
            <h2 className="text-sm font-medium text-slate-200">Video Settings</h2>

            {/* Aspect Ratio */}
            <div>
              <span className="block text-xs text-slate-400 mb-1.5">Aspect Ratio</span>
              <div className="grid grid-cols-3 gap-2">
                {(['16:9', '9:16', '1:1'] as AspectRatioOption[]).map((ratio) => {
                  const supported = activeModel.supportedAspectRatios.includes(ratio);
                  const active = aspectRatio === ratio;
                  const label =
                    ratio === '16:9' ? 'Landscape' : ratio === '9:16' ? 'Portrait' : 'Square';
                  return (
                    <button
                      key={ratio}
                      type="button"
                      disabled={!supported}
                      onClick={() => setAspectRatio(ratio)}
                      className={`px-3 py-2 rounded-lg border text-left transition-colors ${
                        active
                          ? 'bg-sky-500/20 border-sky-400 text-white'
                          : supported
                            ? 'bg-[#060911] border-white/[0.09] text-slate-300 hover:border-white/[0.2]'
                            : 'bg-[#060911]/50 border-white/[0.04] text-slate-600 cursor-not-allowed'
                      }`}
                    >
                      <div className="text-xs font-medium">{label}</div>
                      <div className="text-[11px] font-mono tabular-nums text-slate-400">
                        {supported ? ratio : `${ratio} · N/A`}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Quality (Standard, High, Ultra) */}
            <div>
              <span className="block text-xs text-slate-400 mb-1.5">Quality Tier</span>
              <div className="grid grid-cols-3 gap-2">
                {(['Standard', 'High', 'Ultra'] as VideoQualityOption[]).map((qOpt) => {
                  const supported = activeModel.supportedQualities.includes(qOpt);
                  const active = quality === qOpt;
                  return (
                    <button
                      key={qOpt}
                      type="button"
                      disabled={!supported}
                      onClick={() => setQuality(qOpt)}
                      className={`py-2 px-3 rounded-lg border text-xs font-medium transition-colors ${
                        active
                          ? 'bg-sky-500/20 border-sky-400 text-white'
                          : supported
                            ? 'bg-[#060911] border-white/[0.09] text-slate-300 hover:border-white/[0.2]'
                            : 'bg-[#060911]/50 border-white/[0.04] text-slate-600 cursor-not-allowed'
                      }`}
                    >
                      {qOpt}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Resolution & Duration (only supported values displayed) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <span className="block text-xs text-slate-400 mb-1.5">
                  Supported Resolutions
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {activeModel.supportedResolutions.map((resOpt) => (
                    <button
                      key={resOpt}
                      type="button"
                      onClick={() => setResolution(resOpt)}
                      className={`px-3 py-2 rounded-lg border text-xs font-mono uppercase transition-colors ${
                        resolution === resOpt
                          ? 'bg-sky-500/20 border-sky-400 text-white'
                          : 'bg-[#060911] border-white/[0.09] text-slate-400 hover:text-white'
                      }`}
                    >
                      {resOpt}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="block text-xs text-slate-400 mb-1.5">
                  Supported Durations
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {activeModel.supportedDurations.map((durOpt) => (
                    <button
                      key={durOpt}
                      type="button"
                      onClick={() => setDuration(durOpt)}
                      className={`px-3 py-2 rounded-lg border text-xs font-mono tabular-nums transition-colors ${
                        duration === durOpt
                          ? 'bg-sky-500/20 border-sky-400 text-white'
                          : 'bg-[#060911] border-white/[0.09] text-slate-400 hover:text-white'
                      }`}
                    >
                      {durOpt}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {formError && (
            <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 p-3.5 text-sm text-rose-200 space-y-2">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <div>
                  <p className="font-medium">{formError.message}</p>
                  {formError.hint && (
                    <p className="text-xs text-rose-300/80 mt-0.5">{formError.hint}</p>
                  )}
                </div>
              </div>
              {formError.suggestedProviders && formError.suggestedProviders.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 pt-1 pl-6">
                  <span className="text-xs text-slate-300">Switch to configured provider:</span>
                  {formError.suggestedProviders.map((alt) => (
                    <button
                      key={alt.providerId}
                      type="button"
                      onClick={() => switchToAlternativeProvider(alt.providerId)}
                      className="px-2.5 py-1 rounded-md text-xs font-medium text-white bg-white/[0.1] hover:bg-white/[0.18]"
                    >
                      {alt.providerName}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={handleGenerateVideo}
            disabled={isGenerating}
            className="w-full py-3.5 px-6 rounded-xl text-sm font-semibold text-white bg-gradient-to-r from-sky-500 via-indigo-600 to-violet-600 hover:from-sky-400 hover:to-violet-500 disabled:opacity-50 transition-all flex items-center justify-center gap-2 min-h-[48px] shadow-lg shadow-indigo-950/50"
          >
            {isGenerating ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Generating Video…</span>
              </>
            ) : !isSignedIn ? (
              <span>Sign In with Google to Generate Video</span>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                <span>Generate Video with {activeModel.providerName}</span>
              </>
            )}
          </button>
        </section>

        {/* Right Preview & Status Stage */}
        <section className="xl:col-span-6 space-y-6">
          {activeJob && isGenerating && (
            <div className="rounded-2xl border border-sky-500/30 bg-[#0B0F1A] p-6 sm:p-8 space-y-6">
              <div className="flex flex-col items-center text-center py-6 space-y-4">
                <div className="relative w-24 h-24 flex items-center justify-center">
                  <div className="absolute inset-0 rounded-full border-2 border-sky-500/20" />
                  <div className="absolute inset-0 rounded-full border-2 border-transparent border-t-sky-400 border-r-violet-400 animate-spin" />
                  <div className="w-14 h-14 rounded-full bg-sky-500/10 flex items-center justify-center">
                    <Film className="w-6 h-6 text-sky-300" />
                  </div>
                </div>
                <div className="space-y-1">
                  <h2 className="font-display text-lg font-semibold text-white">
                    {activeJob.providerName} · {activeJob.modelName}
                  </h2>
                  <p className="text-sm text-slate-300">{activeJob.statusMessage}</p>
                </div>
              </div>

              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-xs font-mono tabular-nums text-slate-400">
                  <span>Progress: {activeJob.progress}%</span>
                  <span>Elapsed: {elapsedSeconds}s</span>
                </div>
                <div className="h-2 w-full rounded-full bg-slate-900 overflow-hidden border border-white/[0.06]">
                  <div
                    className="h-full bg-gradient-to-r from-sky-500 via-indigo-500 to-violet-500 transition-all duration-500"
                    style={{ width: `${Math.max(8, activeJob.progress)}%` }}
                  />
                </div>
                <div className="flex items-center justify-between pt-2">
                  <span className="text-xs text-slate-500 font-mono tabular-nums">
                    {activeJob.aspectRatio} · {activeJob.duration} · {activeJob.resolution} ·{' '}
                    {activeJob.quality}
                  </span>
                  {activeJob.supportsCancel && (
                    <button
                      type="button"
                      onClick={handleCancelJob}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-rose-300 bg-rose-500/10 hover:bg-rose-500/20"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      <span>Cancel Job</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {activeJob && (activeJob.status === 'failed' || activeJob.status === 'cancelled') && (
            <div className="rounded-2xl border border-rose-500/30 bg-[#0B0F1A] p-6 space-y-4">
              <div className="flex items-start gap-3">
                <AlertCircle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <h2 className="font-display text-base font-semibold text-white">
                    {activeJob.status === 'cancelled'
                      ? 'Generation Cancelled'
                      : `${activeJob.providerName} Generation Failed`}
                  </h2>
                  <p className="text-sm text-rose-200">
                    {activeJob.error?.message || activeJob.statusMessage}
                  </p>
                  {activeJob.error?.hint && (
                    <p className="text-xs text-slate-400">{activeJob.error.hint}</p>
                  )}
                </div>
              </div>

              {activeJob.error?.suggestedProviders &&
                activeJob.error.suggestedProviders.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-white/[0.08]">
                    <span className="text-xs text-slate-300">Try another configured provider:</span>
                    {activeJob.error.suggestedProviders.map((alt) => (
                      <button
                        key={alt.providerId}
                        type="button"
                        onClick={() => switchToAlternativeProvider(alt.providerId)}
                        className="px-3 py-1.5 rounded-lg text-xs font-medium text-white bg-white/[0.08] hover:bg-white/[0.15]"
                      >
                        {alt.providerName}
                      </button>
                    ))}
                  </div>
                )}
            </div>
          )}

          {activeJob && activeJob.status === 'completed' && activeJob.video && (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-xs text-emerald-400 font-medium">
                    <Check className="w-3.5 h-3.5" />
                    <span>Saved to Persistent Studio Storage</span>
                  </div>
                  <h2 className="font-display text-lg font-semibold text-white truncate mt-0.5">
                    {activeJob.video.title}
                  </h2>
                </div>
                <span className="text-xs font-mono tabular-nums text-slate-400 shrink-0">
                  {activeJob.video.providerName} · {activeJob.video.duration} ·{' '}
                  {activeJob.video.resolution}
                </span>
              </div>

              <VideoPlayer
                video={activeJob.video}
                onRegenerate={() => {
                  setActiveJob(null);
                  void handleGenerateVideo();
                }}
                onThumbnailCaptured={onThumbnailCaptured}
                autoCaptureThumbnail={preferences.autoCaptureThumbnails}
              />
            </div>
          )}

          {!activeJob && (
            <div className="rounded-2xl border border-white/[0.08] bg-[#0B0F1A] p-6">
              <div
                className={`rounded-xl border border-white/[0.07] bg-gradient-to-br from-[#0B1224] via-[#090B14] to-[#170F2B] flex flex-col items-center justify-center text-center p-8 ${
                  aspectRatio === '9:16'
                    ? 'max-w-[300px] mx-auto aspect-[9/16]'
                    : aspectRatio === '1:1'
                      ? 'max-w-[400px] mx-auto aspect-square'
                      : 'aspect-video'
                }`}
              >
                <div className="w-12 h-12 rounded-xl bg-white/[0.05] border border-white/[0.08] flex items-center justify-center mb-4">
                  {mode === 'image-to-video' ? (
                    <ImageIcon className="w-6 h-6 text-sky-400" />
                  ) : (
                    <Film className="w-6 h-6 text-sky-400" />
                  )}
                </div>
                <h2 className="font-display text-lg font-semibold text-white">
                  {mode === 'image-to-video' ? 'Image-to-Video Stage' : 'Text-to-Video Stage'}
                </h2>
                <p className="text-xs text-slate-400 max-w-sm mt-1.5 leading-relaxed">
                  Select any configured AI provider, tune aspect ratio, resolution, quality, and duration, and preview your rendered MP4 here.
                </p>
                <p className="text-xs font-mono tabular-nums text-slate-500 mt-4">
                  {activeModel.providerName} · {aspectRatio} · {duration} · {resolution} · {quality}
                </p>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
