export type DashboardSection =
  | 'dashboard'
  | 'auto-creator'
  | 'text-to-video'
  | 'image-to-video'
  | 'image-generator'
  | 'prompt-enhancer'
  | 'voice-generator'
  | 'background-music'
  | 'my-videos'
  | 'video-history'
  | 'model-settings'
  | 'api-config'
  | 'user-settings'
  | 'help-center';

export type ProviderId =
  | 'google-veo'
  | 'kling'
  | 'runway'
  | 'luma'
  | 'pika'
  | 'huggingface';

export type SecretProviderId = ProviderId | 'gemini';

export type PricingTier = 'paid' | 'free-tier-limited';

export type GenerationMode = 'text-to-video' | 'image-to-video';

export type AspectRatioOption = '16:9' | '9:16' | '1:1';

export type VideoResolutionOption = '360p' | '540p' | '720p' | '1080p' | '4k';

export type VideoQualityOption = 'Standard' | 'High' | 'Ultra';

export type VideoDurationOption = '3s' | '4s' | '5s' | '6s' | '8s' | '10s' | '12s' | '15s';

export type PromptEnhanceStyle =
  | 'simple'
  | 'cinematic'
  | 'realistic'
  | 'animation'
  | 'advertisement'
  | 'documentary'
  | 'camera';

export interface VideoModelSpec {
  id: string;
  providerId: ProviderId;
  providerName: string;
  name: string;
  shortLabel: string;
  description: string;
  pricingTier: PricingTier;
  pricingLabel: string;
  estimatedCostPerVideoUsd: number | null;
  supportedModes: GenerationMode[];
  supportedAspectRatios: AspectRatioOption[];
  supportedResolutions: VideoResolutionOption[];
  defaultResolution: VideoResolutionOption;
  supportedDurations: VideoDurationOption[];
  defaultDuration: VideoDurationOption;
  supportedQualities: VideoQualityOption[];
  supportsNegativePrompt: boolean;
  imageRequirementsNote?: string;
}

export interface ProviderStatusSummary {
  providerId: ProviderId;
  providerName: string;
  pricingTier: PricingTier;
  pricingLabel: string;
  configured: boolean;
  enabled: boolean;
  available: boolean;
  source: 'env' | 'vault' | 'none';
  maskedKey?: string;
  updatedAt?: string;
  models: VideoModelSpec[];
}

export interface SecretConfigStatus {
  providerId: SecretProviderId;
  label: string;
  configured: boolean;
  source: 'env' | 'vault' | 'none';
  maskedPreview: string | null;
  updatedAt?: string;
  fields: Array<{ key: string; label: string; placeholder: string; optional?: boolean }>;
}

export type JobStatus =
  | 'queued'
  | 'processing'
  | 'downloading'
  | 'completed'
  | 'failed'
  | 'cancelled';

export type ApiErrorCode =
  | 'API_KEY_MISSING'
  | 'API_KEY_INVALID'
  | 'BILLING_REQUIRED'
  | 'QUOTA_EXCEEDED'
  | 'PROVIDER_DISABLED'
  | 'PROVIDER_UNAVAILABLE'
  | 'UNSUPPORTED_PARAMETER'
  | 'SAFETY_BLOCKED'
  | 'VALIDATION_ERROR'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'GENERATION_FAILED';

export interface VideoRecord {
  id: string;
  ownerId: string;
  title: string;
  prompt: string;
  negativePrompt?: string;
  mode: GenerationMode;
  providerId: ProviderId;
  providerName: string;
  modelId: string;
  modelName: string;
  aspectRatio: AspectRatioOption;
  resolution: VideoResolutionOption;
  quality: VideoQualityOption;
  duration: VideoDurationOption;
  estimatedCostUsd: number;
  createdAt: string;
  fileSizeBytes: number;
  mimeType: string;
  videoUrl: string;
  downloadUrl: string;
  thumbnailUrl?: string;
  hasReferenceImage: boolean;
}

export interface VideoGenerationJob {
  id: string;
  ownerId: string;
  status: JobStatus;
  progress: number;
  statusMessage: string;
  createdAt: string;
  completedAt?: string;
  mode: GenerationMode;
  providerId: ProviderId;
  providerName: string;
  modelId: string;
  modelName: string;
  prompt: string;
  aspectRatio: AspectRatioOption;
  resolution: VideoResolutionOption;
  quality: VideoQualityOption;
  duration: VideoDurationOption;
  estimatedCostUsd: number;
  supportsCancel: boolean;
  error?: {
    code: ApiErrorCode;
    message: string;
    hint?: string;
    suggestedProviders?: Array<{ providerId: ProviderId; providerName: string }>;
  };
  video?: VideoRecord;
}

export interface HistoryEntry {
  id: string;
  ownerId: string;
  title: string;
  prompt: string;
  mode: GenerationMode;
  providerId: ProviderId;
  providerName: string;
  modelId: string;
  modelName: string;
  aspectRatio: AspectRatioOption;
  resolution: VideoResolutionOption;
  quality: VideoQualityOption;
  duration: VideoDurationOption;
  status: 'completed' | 'failed' | 'cancelled';
  estimatedCostUsd: number;
  createdAt: string;
  errorMessage?: string;
  videoId?: string;
}

export interface UserPreferences {
  defaultAspectRatio: AspectRatioOption;
  defaultQuality: VideoQualityOption;
  preferredLanguage: 'en' | 'ta';
  autoCaptureThumbnails: boolean;
}

export interface PromptDirectorDetails {
  subject?: string;
  environment?: string;
  characters?: string;
  action?: string;
  camera?: string;
  lighting?: string;
  style?: string;
}

export interface GeneratedImageItem {
  id: string;
  prompt: string;
  modelId: string;
  aspectRatio: string;
  dataUrl: string;
  createdAt: string;
}

export interface GeneratedAudioItem {
  id: string;
  title: string;
  promptOrText: string;
  kind: 'voice' | 'music';
  modelId: string;
  mimeType: string;
  dataUrl: string;
  createdAt: string;
}

export type AutoVideoLanguage = 'en' | 'ta' | 'bilingual';

export type AutoVideoCategory =
  | 'Awareness'
  | 'Celebration'
  | 'Education'
  | 'Tourism'
  | 'Documentary'
  | 'Advertisement'
  | 'Government'
  | 'Greeting';

export type AutoVisualStyle =
  | 'Realistic Photography'
  | 'Cinematic'
  | '3D Animation'
  | 'Cartoon'
  | 'Documentary'
  | 'Artistic Illustration';

export type AutoVoiceOptionId = 'ta-female' | 'ta-male' | 'en-female' | 'en-male';

export type AutoMusicMood =
  | 'Emotional'
  | 'Inspirational'
  | 'Documentary'
  | 'Celebration'
  | 'Corporate'
  | 'Educational'
  | 'Cinematic'
  | 'Custom Upload';

export type AutoTransitionType = 'crossfade' | 'fadeblack' | 'slideleft' | 'wipeleft' | 'none';

export type AutoPipelineStageId =
  | 'understanding_topic'
  | 'writing_story'
  | 'creating_scene_prompts'
  | 'generating_visuals'
  | 'generating_voiceover'
  | 'creating_music'
  | 'editing_video'
  | 'adding_subtitles'
  | 'rendering_final'
  | 'completed';

export type AutoStageState = 'pending' | 'active' | 'completed' | 'failed' | 'skipped';

export interface SubtitleSettings {
  enabled: boolean;
  language: 'en' | 'ta' | 'dual';
  fontFamily: 'Noto Sans' | 'Noto Sans Tamil' | 'DejaVu Serif';
  fontSize: 'small' | 'medium' | 'large';
  position: 'bottom' | 'center' | 'top';
}

export interface AutoScene {
  id: string;
  sceneNumber: number;
  title: string;
  description: string;
  visualPrompt: string;
  imagePrompt: string;
  cameraMovement: string;
  lighting: string;
  characterDescriptions: string;
  narrationText: string;
  narrationEnglish?: string;
  narrationTamil?: string;
  durationSec: number;
  transition: AutoTransitionType;
  generationStrategy: 'text-to-video' | 'image-to-video';
  visualStatus: 'pending' | 'generating' | 'completed' | 'failed' | 'cancelled';
  visualError?: string;
  referenceImageUrl?: string;
  sceneVideoUrl?: string;
  voiceStatus: 'pending' | 'generating' | 'completed' | 'failed';
  voiceError?: string;
  voiceAudioUrl?: string;
  voiceDurationSec?: number;
}

export interface AutoProjectConfig {
  topic: string;
  description: string;
  language: AutoVideoLanguage;
  category: AutoVideoCategory;
  targetDurationSec: number;
  aspectRatio: AspectRatioOption;
  resolution: '720p' | '1080p' | '4k';
  visualStyle: AutoVisualStyle;
  voiceId: AutoVoiceOptionId;
  musicMood: AutoMusicMood;
  narrationVolume: number;
  musicVolume: number;
  videoModelId: string;
  imageModelId: string;
  useImageReference: boolean;
  subtitleSettings: SubtitleSettings;
}

export interface AutoCostEstimate {
  sceneCount: number;
  videoModelId: string;
  videoProviderName: string;
  videoProviderAvailable: boolean;
  videoProviderTier: PricingTier;
  geminiAvailable: boolean;
  estimatedVideoCostUsd: number;
  estimatedImageCostUsd: number;
  estimatedAudioCostUsd: number;
  totalEstimatedCostUsd: number;
  requiresPaidConfirmation: boolean;
  notes: string[];
}

export interface AutoProductionProject {
  id: string;
  ownerId: string;
  title: string;
  introduction: string;
  storyline: string;
  closingMessage: string;
  callToAction: string;
  config: AutoProjectConfig;
  scenes: AutoScene[];
  stageStates: Record<AutoPipelineStageId, AutoStageState>;
  currentStage: AutoPipelineStageId;
  overallStatus:
    | 'draft'
    | 'scripting'
    | 'ready_for_edit'
    | 'producing'
    | 'completed'
    | 'failed'
    | 'cancelled';
  statusMessage: string;
  errorMessage?: string;
  musicStatus: 'pending' | 'generating' | 'completed' | 'failed' | 'uploaded';
  musicError?: string;
  musicAudioUrl?: string;
  musicLicenseNote?: string;
  finalVideoUrl?: string;
  finalDownloadUrl?: string;
  narrationMixUrl?: string;
  subtitlesSrtUrl?: string;
  estimatedCostUsd: number;
  costApprovedByUser: boolean;
  supportsCancel: boolean;
  createdAt: string;
  updatedAt: string;
}

