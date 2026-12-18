import 'dotenv/config';
import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import path from 'path';
import {
  IMAGE_GENERATION_MODELS,
  MUSIC_MODELS,
  PROMPT_ENHANCER_MODEL,
  TTS_MODELS,
  getVideoModelById,
} from './src/shared/models.ts';
import type {
  AspectRatioOption,
  AutoProjectConfig,
  AutoScene,
  GenerationMode,
  PromptDirectorDetails,
  PromptEnhanceStyle,
  ProviderId,
  SecretProviderId,
  VideoDurationOption,
  VideoGenerationJob,
  VideoQualityOption,
  VideoRecord,
  VideoResolutionOption,
} from './src/shared/types.ts';
import {
  cancelAutoProduction,
  createScriptAndScenesProject,
  estimateAutoProjectCost,
  executeFinalAssemblyStages,
  generateProjectBackgroundMusic,
  isAutoProjectRunning,
  regenerateSingleSceneMedia,
  startFullAutoProduction,
} from './server/autoPipeline.ts';
import {
  deleteAutoProjectStorage,
  getAutoProjectById,
  getProjectAssetPath,
  isValidAssetName,
  isValidAutoId,
  listAutoProjectsForUser,
  saveProjectAssetBuffer,
  upsertAutoProject,
} from './server/autoStorage.ts';
import { requireAdmin, requireAuth, type AuthenticatedRequest } from './server/auth.ts';
import {
  classifyGeminiError,
  getAudioAiClient,
  getMediaBetaAiClient,
  getStandardAiClient,
} from './server/gemini.ts';
import {
  getProviderAdapter,
  getProviderStatuses,
  getSuggestedAlternativeProviders,
} from './server/providers/router.ts';
import {
  addHistoryEntry,
  addVideoRecord,
  deleteHistoryEntry,
  deleteVideoAndFiles,
  getHistoryById,
  getThumbnailFilePath,
  getVideoById,
  getVideoFilePath,
  isValidRecordId,
  listHistory,
  listVideos,
  markVideoThumbnailSaved,
  saveThumbnailBuffer,
  saveVideoBuffer,
} from './server/storage.ts';
import {
  clearProviderSecret,
  listSecretStatuses,
  readProviderEnabledMap,
  resolveProviderCredentials,
  saveProviderSecret,
  setProviderEnabledState,
} from './server/vault.ts';

const PORT = Number(process.env.PORT) || 3000;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const ALLOWED_IMAGE_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const ALLOWED_THUMB_MIME_TYPES = new Set(['image/jpeg']);

interface InternalJobState {
  job: VideoGenerationJob;
  externalJobId?: string;
}

const activeJobs = new Map<string, InternalJobState>();

function deriveTitleFromPrompt(prompt: string, mode: GenerationMode): string {
  const cleaned = prompt.replace(/\s+/g, ' ').trim();
  if (!cleaned) {
    return mode === 'image-to-video' ? 'Animated Reference Clip' : 'Untitled AI Video';
  }
  const words = cleaned.split(' ').slice(0, 7).join(' ');
  return words.length < cleaned.length ? `${words}…` : words;
}

function parseBase64Image(
  dataUrlOrBase64: string,
  declaredMime?: string
): { base64: string; mimeType: string; byteLength: number } {
  let rawBase64 = dataUrlOrBase64.trim();
  let mimeType = (declaredMime ?? '').toLowerCase().trim();

  const dataUrlMatch = rawBase64.match(/^data:([^;]+);base64,(.+)$/s);
  if (dataUrlMatch) {
    mimeType = dataUrlMatch[1].toLowerCase().trim();
    rawBase64 = dataUrlMatch[2].trim();
  }

  if (mimeType === 'image/jpg') {
    mimeType = 'image/jpeg';
  }

  if (!ALLOWED_IMAGE_MIME_TYPES.has(mimeType)) {
    throw new Error('Unsupported image format. Please upload a JPG, JPEG, PNG, or WEBP image.');
  }

  const buffer = Buffer.from(rawBase64, 'base64');
  if (buffer.byteLength === 0) {
    throw new Error('Uploaded image appears to be empty.');
  }
  if (buffer.byteLength > MAX_IMAGE_BYTES) {
    throw new Error('Uploaded image exceeds the 10 MB size limit.');
  }

  return { base64: rawBase64, mimeType, byteLength: buffer.byteLength };
}

function buildDirectorPromptSuffix(details?: PromptDirectorDetails): string {
  if (!details) return '';
  const parts: string[] = [];
  if (details.subject?.trim()) parts.push(`Subject: ${details.subject.trim()}`);
  if (details.environment?.trim()) parts.push(`Environment: ${details.environment.trim()}`);
  if (details.characters?.trim()) parts.push(`Characters: ${details.characters.trim()}`);
  if (details.action?.trim()) parts.push(`Action: ${details.action.trim()}`);
  if (details.camera?.trim()) parts.push(`Camera movement: ${details.camera.trim()}`);
  if (details.lighting?.trim()) parts.push(`Lighting: ${details.lighting.trim()}`);
  if (details.style?.trim()) parts.push(`Cinematic style: ${details.style.trim()}`);
  return parts.join('. ');
}

function finalizeCompletedJob(
  state: InternalJobState,
  videoBuffer: Buffer,
  mimeType: string,
  params: {
    negativePrompt?: string;
    hasReferenceImage: boolean;
  }
): void {
  const { job } = state;
  const fileSizeBytes = saveVideoBuffer(job.id, videoBuffer);

  const record: VideoRecord = {
    id: job.id,
    ownerId: job.ownerId,
    title: deriveTitleFromPrompt(job.prompt, job.mode),
    prompt: job.prompt,
    negativePrompt: params.negativePrompt,
    mode: job.mode,
    providerId: job.providerId,
    providerName: job.providerName,
    modelId: job.modelId,
    modelName: job.modelName,
    aspectRatio: job.aspectRatio,
    resolution: job.resolution,
    quality: job.quality,
    duration: job.duration,
    estimatedCostUsd: job.estimatedCostUsd,
    createdAt: job.createdAt,
    fileSizeBytes,
    mimeType,
    videoUrl: `/api/videos/${job.id}/file`,
    downloadUrl: `/api/videos/${job.id}/download`,
    hasReferenceImage: params.hasReferenceImage,
  };

  addVideoRecord(record);
  addHistoryEntry({
    id: job.id,
    ownerId: job.ownerId,
    title: record.title,
    prompt: job.prompt,
    mode: job.mode,
    providerId: job.providerId,
    providerName: job.providerName,
    modelId: job.modelId,
    modelName: job.modelName,
    aspectRatio: job.aspectRatio,
    resolution: job.resolution,
    quality: job.quality,
    duration: job.duration,
    status: 'completed',
    estimatedCostUsd: job.estimatedCostUsd,
    createdAt: job.createdAt,
    videoId: job.id,
  });

  job.status = 'completed';
  job.progress = 100;
  job.statusMessage = 'Video generation complete';
  job.completedAt = new Date().toISOString();
  job.video = record;
}

function failJobWithError(state: InternalJobState, err: unknown): void {
  const { job } = state;
  const classified = classifyGeminiError(err);
  const alternatives = getSuggestedAlternativeProviders(job.providerId);

  job.status = 'failed';
  job.progress = 0;
  job.statusMessage = classified.message;
  job.completedAt = new Date().toISOString();
  job.error = {
    code: classified.code,
    message: classified.message,
    hint: classified.hint,
    suggestedProviders: alternatives,
  };

  addHistoryEntry({
    id: job.id,
    ownerId: job.ownerId,
    title: deriveTitleFromPrompt(job.prompt, job.mode),
    prompt: job.prompt,
    mode: job.mode,
    providerId: job.providerId,
    providerName: job.providerName,
    modelId: job.modelId,
    modelName: job.modelName,
    aspectRatio: job.aspectRatio,
    resolution: job.resolution,
    quality: job.quality,
    duration: job.duration,
    status: 'failed',
    estimatedCostUsd: 0,
    createdAt: job.createdAt,
    errorMessage: classified.message,
  });
}

async function startProviderVideoTask(params: {
  state: InternalJobState;
  negativePrompt?: string;
  imageBase64?: string;
  imageMimeType?: string;
}): Promise<void> {
  const { state } = params;
  const { job } = state;
  const adapter = getProviderAdapter(job.providerId);

  try {
    job.status = 'processing';
    job.progress = 20;
    job.statusMessage = `Connecting to ${job.providerName} (${job.modelName})…`;

    const handle =
      job.mode === 'image-to-video' && params.imageBase64 && params.imageMimeType
        ? await adapter.generateVideoFromImage({
            jobId: job.id,
            modelId: job.modelId,
            prompt: job.prompt,
            negativePrompt: params.negativePrompt,
            aspectRatio: job.aspectRatio,
            resolution: job.resolution,
            quality: job.quality,
            duration: job.duration,
            imageBase64: params.imageBase64,
            imageMimeType: params.imageMimeType,
          })
        : await adapter.generateVideo({
            jobId: job.id,
            modelId: job.modelId,
            prompt: job.prompt,
            negativePrompt: params.negativePrompt,
            aspectRatio: job.aspectRatio,
            resolution: job.resolution,
            quality: job.quality,
            duration: job.duration,
          });

    job.supportsCancel = handle.supportsCancel;
    state.externalJobId = handle.externalJobId;

    if (handle.mode === 'immediate' && handle.immediateResult) {
      job.status = 'downloading';
      job.progress = 88;
      job.statusMessage = 'Saving generated MP4 to persistent studio storage…';
      finalizeCompletedJob(
        state,
        handle.immediateResult.videoBuffer,
        handle.immediateResult.mimeType,
        {
          negativePrompt: params.negativePrompt,
          hasReferenceImage: job.mode === 'image-to-video',
        }
      );
      return;
    }

    job.progress = 32;
    job.statusMessage = `${job.providerName} accepted job and is rendering frames…`;
  } catch (err) {
    failJobWithError(state, err);
  }
}

async function createApp(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: '25mb' }));

  app.get('/api/health', (_req, res) => {
    const geminiCreds = resolveProviderCredentials('gemini');
    const hasGemini = geminiCreds.source !== 'none' || Boolean((process.env.GEMINI_API_KEY ?? '').trim());
    res.json({
      ok: true,
      hasGeminiKey: hasGemini,
      providersAvailable: getProviderStatuses().filter((p) => p.available).length,
    });
  });

  app.get('/api/providers', (_req, res) => {
    res.json({
      providers: getProviderStatuses(),
      imageModels: IMAGE_GENERATION_MODELS,
      ttsModels: TTS_MODELS,
      musicModels: MUSIC_MODELS,
      enhancerModel: PROMPT_ENHANCER_MODEL,
    });
  });

  // Admin-only secret & provider configuration endpoints
  app.get('/api/admin/secrets', requireAuth, requireAdmin, (_req, res) => {
    res.json({ secrets: listSecretStatuses() });
  });

  app.post('/api/admin/secrets/:providerId', requireAuth, requireAdmin, (req, res) => {
    try {
      const providerId = req.params.providerId as SecretProviderId;
      const body = req.body as { fields?: Record<string, string> };
      const status = saveProviderSecret(providerId, body.fields ?? {});
      res.json({ status });
    } catch (err) {
      res.status(400).json({
        code: 'VALIDATION_ERROR',
        message: err instanceof Error ? err.message : 'Failed to save provider credentials.',
      });
    }
  });

  app.delete('/api/admin/secrets/:providerId', requireAuth, requireAdmin, (req, res) => {
    try {
      const providerId = req.params.providerId as SecretProviderId;
      const status = clearProviderSecret(providerId);
      res.json({ status });
    } catch (err) {
      res.status(400).json({
        code: 'VALIDATION_ERROR',
        message: err instanceof Error ? err.message : 'Failed to remove provider credentials.',
      });
    }
  });

  app.patch('/api/admin/providers/:providerId', requireAuth, requireAdmin, (req, res) => {
    const providerId = req.params.providerId as ProviderId;
    const body = req.body as { enabled?: boolean };
    if (typeof body.enabled !== 'boolean') {
      res.status(400).json({ message: 'enabled boolean field is required.' });
      return;
    }
    const validIds = new Set(['google-veo', 'kling', 'runway', 'luma', 'pika', 'huggingface']);
    if (!validIds.has(providerId)) {
      res.status(400).json({ message: 'Invalid providerId' });
      return;
    }
    setProviderEnabledState(providerId, body.enabled);
    res.json({ providers: getProviderStatuses() });
  });

  // AI Prompt Enhancer (Tamil & English, 7 style presets)
  app.post('/api/prompts/enhance', requireAuth, async (req, res) => {
    try {
      const body = req.body as {
        prompt?: string;
        mode?: GenerationMode;
        style?: PromptEnhanceStyle;
        language?: 'en' | 'ta';
        details?: PromptDirectorDetails;
        imageBase64?: string;
        imageMimeType?: string;
      };

      const userPrompt = (body.prompt ?? '').trim();
      const detailsText = buildDirectorPromptSuffix(body.details);
      const combinedSource = [userPrompt, detailsText].filter(Boolean).join('\n');

      if (!combinedSource) {
        res.status(400).json({
          code: 'VALIDATION_ERROR',
          message: 'Please enter a prompt or scene details before enhancing.',
        });
        return;
      }

      const styleMap: Record<PromptEnhanceStyle, string> = {
        simple: 'Clean, vivid, concise enhancement keeping the prompt direct and natural.',
        cinematic: 'Feature-film cinematography with dramatic lighting, lens choice, and emotional depth.',
        realistic: 'Photorealistic documentary-grade natural physics, authentic textures, and lifelike motion.',
        animation: 'Stylized high-craft 3D/2D animation aesthetics, expressive movement, and vibrant art direction.',
        advertisement: 'Commercial product hero framing, crisp studio lighting, and sleek brand-ready pacing.',
        documentary: 'Observational real-world storytelling, authentic environmental acoustics, and natural framing.',
        camera: 'Detailed camera choreography: lens focal length, tracking/dolly/crane movement, focus pulls, and framing.',
      };

      const styleKey = body.style ?? 'cinematic';
      const langInstruction =
        body.language === 'ta'
          ? 'If the user prompt is in Tamil or requests Tamil, understand Tamil accurately and preserve its exact cultural and narrative meaning. Provide the enhanced prompt clearly in English (best understood by video models) OR Tamil if explicitly requested, keeping every original detail intact.'
          : 'Preserve the exact meaning of the user prompt (whether written in English or Tamil) and output a polished video generation prompt in clear English.';

      const systemInstruction = `You are a master film director and AI video prompt engineer. Enhancement mode: ${styleMap[styleKey]} ${langInstruction} Output only the enhanced prompt text as a single cohesive paragraph without quotes, markdown, or headers.`;

      const ai = getStandardAiClient();
      let input:
        | string
        | Array<{ type: 'image'; mime_type: string; data: string } | { type: 'text'; text: string }> =
        `Enhance this video prompt:\n\n${combinedSource}`;

      if (body.imageBase64) {
        const parsedImg = parseBase64Image(body.imageBase64, body.imageMimeType);
        input = [
          { type: 'image', mime_type: parsedImg.mimeType, data: parsedImg.base64 },
          {
            type: 'text',
            text: `Using this starting frame, enhance the following motion prompt:\n\n${combinedSource}`,
          },
        ];
      }

      const interaction = await ai.interactions.create({
        model: PROMPT_ENHANCER_MODEL,
        input,
        system_instruction: systemInstruction,
        generation_config: { thinking_level: 'low' },
        store: false,
      });

      const enhancedPrompt = (interaction.output_text ?? '').trim();
      if (!enhancedPrompt) {
        throw new Error('Prompt enhancement returned an empty response.');
      }

      res.json({ enhancedPrompt });
    } catch (err) {
      const classified = classifyGeminiError(err);
      res.status(classified.statusCode).json({
        code: classified.code,
        message: classified.message,
        hint: classified.hint,
      });
    }
  });

  // AI Image Generator
  app.post('/api/images/generate', requireAuth, async (req, res) => {
    try {
      const body = req.body as {
        prompt?: string;
        modelId?: string;
        aspectRatio?: string;
      };
      const prompt = (body.prompt ?? '').trim();
      if (!prompt) {
        res.status(400).json({ code: 'VALIDATION_ERROR', message: 'Image prompt is required.' });
        return;
      }

      const modelId =
        body.modelId === 'gemini-nano-banana-3'
          ? 'gemini-nano-banana-3'
          : 'gemini-3.1-flash-lite-image';
      const aspectRatio = ['1:1', '16:9', '9:16', '4:3', '3:4'].includes(body.aspectRatio ?? '')
        ? body.aspectRatio!
        : '16:9';

      const ai = getStandardAiClient();
      const interaction = await ai.interactions.create({
        model: modelId,
        input: prompt,
        response_format: {
          type: 'image',
          aspect_ratio: aspectRatio,
          ...(modelId === 'gemini-nano-banana-3' ? { image_size: '1K' } : {}),
        },
        store: false,
      });

      const img = interaction.output_image;
      if (!img?.data) {
        throw new Error('No image was returned by the model.');
      }
      const mimeType = img.mime_type || 'image/png';
      res.json({
        image: {
          id: crypto.randomUUID(),
          prompt,
          modelId,
          aspectRatio,
          dataUrl: `data:${mimeType};base64,${img.data}`,
          createdAt: new Date().toISOString(),
        },
      });
    } catch (err) {
      const classified = classifyGeminiError(err);
      res.status(classified.statusCode).json({
        code: classified.code,
        message: classified.message,
        hint: classified.hint,
      });
    }
  });

  // AI Voice Generator (TTS)
  app.post('/api/voice/generate', requireAuth, async (req, res) => {
    try {
      const body = req.body as {
        text?: string;
        modelId?: string;
        voice?: string;
        language?: string;
        style?: string;
      };
      const text = (body.text ?? '').trim();
      if (!text) {
        res.status(400).json({ code: 'VALIDATION_ERROR', message: 'Script text is required.' });
        return;
      }

      const modelId =
        body.modelId === 'gemini-3.8-flash-tts'
          ? 'gemini-3.8-flash-tts'
          : 'gemini-3.8-flash-lite-tts';
      const voice = ['Puck', 'Charon', 'Kore', 'Fenrir', 'Zephyr'].includes(body.voice ?? '')
        ? body.voice!
        : 'Kore';
      const language = body.language?.trim() || 'en-US';

      const audioAi = getAudioAiClient();
      const interaction = await audioAi.interactions.create({
        model: modelId,
        input: [
          {
            type: 'text',
            text,
            ...(body.style?.trim()
              ? {
                  annotations: [
                    {
                      type: 'speech_metadata' as const,
                      style: body.style.trim(),
                    },
                  ],
                }
              : {}),
          },
        ],
        response_format: { type: 'audio' },
        generation_config: {
          speech_config: [
            {
              language,
              voice,
            },
          ],
        },
        store: false,
      });

      const audio = interaction.output_audio;
      if (!audio?.data) {
        throw new Error('Speech synthesis returned no audio output.');
      }

      const mimeType = audio.mime_type || 'audio/wav';
      res.json({
        audio: {
          id: crypto.randomUUID(),
          title: deriveTitleFromPrompt(text, 'text-to-video'),
          promptOrText: text,
          kind: 'voice',
          modelId,
          mimeType,
          dataUrl: `data:${mimeType};base64,${audio.data}`,
          createdAt: new Date().toISOString(),
        },
      });
    } catch (err) {
      const classified = classifyGeminiError(err);
      res.status(classified.statusCode).json({
        code: classified.code,
        message: classified.message,
        hint: classified.hint,
      });
    }
  });

  // AI Background Music Generator (Lyria)
  app.post('/api/music/generate', requireAuth, async (req, res) => {
    try {
      const body = req.body as {
        prompt?: string;
        modelId?: string;
      };
      const prompt = (body.prompt ?? '').trim();
      if (!prompt) {
        res.status(400).json({ code: 'VALIDATION_ERROR', message: 'Music prompt is required.' });
        return;
      }

      const modelId = body.modelId === 'lyria-3-clip-preview' ? 'lyria-3-clip-preview' : 'lyria-4';
      const mediaBetaAi = getMediaBetaAiClient(false);

      const interaction = await mediaBetaAi.interactions.create({
        model: modelId,
        input: prompt,
        store: false,
      });

      const audio = interaction.output_audio;
      if (!audio?.data) {
        throw new Error('Music generation returned no audio output.');
      }
      const mimeType = audio.mime_type || 'audio/mpeg';
      res.json({
        audio: {
          id: crypto.randomUUID(),
          title: deriveTitleFromPrompt(prompt, 'text-to-video'),
          promptOrText: prompt,
          kind: 'music',
          modelId,
          mimeType,
          dataUrl: `data:${mimeType};base64,${audio.data}`,
          createdAt: new Date().toISOString(),
        },
      });
    } catch (err) {
      const classified = classifyGeminiError(err);
      res.status(classified.statusCode).json({
        code: classified.code,
        message: classified.message,
        hint: classified.hint,
      });
    }
  });

  // Unified Multi-Provider Video Generation
  app.post('/api/videos/generate', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      const ownerId = req.authUser!.uid;
      const body = req.body as {
        mode?: GenerationMode;
        prompt?: string;
        negativePrompt?: string;
        modelId?: string;
        aspectRatio?: AspectRatioOption;
        resolution?: VideoResolutionOption;
        quality?: VideoQualityOption;
        duration?: VideoDurationOption;
        imageBase64?: string;
        imageMimeType?: string;
      };

      const mode: GenerationMode =
        body.mode === 'image-to-video' ? 'image-to-video' : 'text-to-video';
      const prompt = (body.prompt ?? '').trim();
      if (!prompt) {
        res.status(400).json({
          code: 'VALIDATION_ERROR',
          message:
            mode === 'image-to-video'
              ? 'Please enter a motion prompt describing how the image should move.'
              : 'Please enter a text prompt describing the video you want to create.',
        });
        return;
      }

      const modelSpec = getVideoModelById(body.modelId);
      const enabledMap = readProviderEnabledMap();
      const adapter = getProviderAdapter(modelSpec.providerId);
      const alternatives = getSuggestedAlternativeProviders(modelSpec.providerId);

      if (enabledMap[modelSpec.providerId] === false) {
        res.status(403).json({
          code: 'PROVIDER_DISABLED',
          message: `${modelSpec.providerName} is currently disabled by the administrator.`,
          suggestedProviders: alternatives,
        });
        return;
      }

      if (!adapter.isConfigured()) {
        res.status(503).json({
          code: 'API_KEY_MISSING',
          message: `${modelSpec.providerName} API credentials are not configured.`,
          hint: 'An administrator can configure provider credentials in API Configuration.',
          suggestedProviders: alternatives,
        });
        return;
      }

      if (!modelSpec.supportedModes.includes(mode)) {
        res.status(400).json({
          code: 'UNSUPPORTED_PARAMETER',
          message: `${modelSpec.name} does not support ${mode} mode.`,
          suggestedProviders: alternatives,
        });
        return;
      }

      const aspectRatio = body.aspectRatio ?? modelSpec.supportedAspectRatios[0];
      if (!modelSpec.supportedAspectRatios.includes(aspectRatio)) {
        res.status(400).json({
          code: 'UNSUPPORTED_PARAMETER',
          message: `Aspect ratio ${aspectRatio} is not supported by ${modelSpec.name}.`,
        });
        return;
      }

      const resolution = body.resolution ?? modelSpec.defaultResolution;
      if (!modelSpec.supportedResolutions.includes(resolution)) {
        res.status(400).json({
          code: 'UNSUPPORTED_PARAMETER',
          message: `Resolution ${resolution} is not supported by ${modelSpec.name}.`,
        });
        return;
      }

      const duration = body.duration ?? modelSpec.defaultDuration;
      if (!modelSpec.supportedDurations.includes(duration)) {
        res.status(400).json({
          code: 'UNSUPPORTED_PARAMETER',
          message: `Duration ${duration} is not supported by ${modelSpec.name}.`,
        });
        return;
      }

      const quality: VideoQualityOption =
        body.quality && modelSpec.supportedQualities.includes(body.quality)
          ? body.quality
          : modelSpec.supportedQualities[0];

      let parsedImage: { base64: string; mimeType: string; byteLength: number } | undefined;
      if (mode === 'image-to-video') {
        if (!body.imageBase64) {
          res.status(400).json({
            code: 'VALIDATION_ERROR',
            message: 'Please upload a JPG, PNG, JPEG, or WEBP reference image.',
          });
          return;
        }
        parsedImage = parseBase64Image(body.imageBase64, body.imageMimeType);
      }

      const jobId = crypto.randomUUID();
      const createdAt = new Date().toISOString();

      const job: VideoGenerationJob = {
        id: jobId,
        ownerId,
        status: 'queued',
        progress: 8,
        statusMessage: `Queued on ${modelSpec.providerName}…`,
        createdAt,
        mode,
        providerId: modelSpec.providerId,
        providerName: modelSpec.providerName,
        modelId: modelSpec.id,
        modelName: modelSpec.name,
        prompt,
        aspectRatio,
        resolution,
        quality,
        duration,
        estimatedCostUsd: modelSpec.estimatedCostPerVideoUsd ?? 0,
        supportsCancel: false,
      };

      const state: InternalJobState = { job };
      activeJobs.set(jobId, state);

      void startProviderVideoTask({
        state,
        negativePrompt: modelSpec.supportsNegativePrompt
          ? body.negativePrompt?.trim() || undefined
          : undefined,
        imageBase64: parsedImage?.base64,
        imageMimeType: parsedImage?.mimeType,
      });

      res.status(202).json({ job });
    } catch (err) {
      const classified = classifyGeminiError(err);
      res.status(classified.statusCode).json({
        code: classified.code,
        message: classified.message,
        hint: classified.hint,
      });
    }
  });

  app.get('/api/videos/status/:id', requireAuth, async (req: AuthenticatedRequest, res) => {
    const id = req.params.id;
    if (!isValidRecordId(id)) {
      res.status(400).json({ message: 'Invalid job ID' });
      return;
    }

    const state = activeJobs.get(id);
    if (!state) {
      const existing = getVideoById(id);
      if (existing && (existing.ownerId === req.authUser!.uid || req.authUser!.isAdmin)) {
        res.json({
          job: {
            id: existing.id,
            ownerId: existing.ownerId,
            status: 'completed',
            progress: 100,
            statusMessage: 'Video ready',
            createdAt: existing.createdAt,
            completedAt: existing.createdAt,
            mode: existing.mode,
            providerId: existing.providerId,
            providerName: existing.providerName,
            modelId: existing.modelId,
            modelName: existing.modelName,
            prompt: existing.prompt,
            aspectRatio: existing.aspectRatio,
            resolution: existing.resolution,
            quality: existing.quality,
            duration: existing.duration,
            estimatedCostUsd: existing.estimatedCostUsd,
            supportsCancel: false,
            video: existing,
          } satisfies VideoGenerationJob,
        });
        return;
      }
      res.status(404).json({ message: 'Generation job not found' });
      return;
    }

    const { job } = state;
    if (job.ownerId !== req.authUser!.uid && !req.authUser!.isAdmin) {
      res.status(403).json({ message: 'Access denied' });
      return;
    }

    // If async third-party provider job is active, poll adapter
    if (job.status === 'processing' && state.externalJobId && job.providerId !== 'google-veo') {
      try {
        const adapter = getProviderAdapter(job.providerId);
        const poll = await adapter.checkStatus(state.externalJobId, job.modelId);
        if (poll.status === 'completed' && poll.result) {
          finalizeCompletedJob(state, poll.result.videoBuffer, poll.result.mimeType, {
            hasReferenceImage: job.mode === 'image-to-video',
          });
        } else if (poll.status === 'failed' || poll.status === 'cancelled') {
          if (poll.status === 'cancelled') {
            job.status = 'cancelled';
            job.statusMessage = 'Job cancelled';
            job.completedAt = new Date().toISOString();
          } else {
            failJobWithError(state, new Error(poll.errorMessage || 'Provider generation failed.'));
          }
        } else {
          if (typeof poll.progress === 'number') job.progress = poll.progress;
          if (poll.statusMessage) job.statusMessage = poll.statusMessage;
        }
      } catch (err) {
        failJobWithError(state, err);
      }
    } else if (job.status === 'processing') {
      const elapsedSec = (Date.now() - new Date(job.createdAt).getTime()) / 1000;
      if (elapsedSec > 45) {
        job.progress = 74;
        job.statusMessage = 'Finalizing temporal consistency and synchronized audio…';
      } else if (elapsedSec > 20) {
        job.progress = 52;
        job.statusMessage = 'Synthesizing motion vectors and cinematic lighting…';
      } else if (elapsedSec > 5) {
        job.progress = 34;
        job.statusMessage = 'Generating keyframes and scene geometry…';
      }
    }

    res.json({ job });
  });

  app.post('/api/videos/:id/cancel', requireAuth, async (req: AuthenticatedRequest, res) => {
    const id = req.params.id;
    if (!isValidRecordId(id)) {
      res.status(400).json({ message: 'Invalid job ID' });
      return;
    }
    const state = activeJobs.get(id);
    if (!state) {
      res.status(404).json({ message: 'Active job not found' });
      return;
    }
    if (state.job.ownerId !== req.authUser!.uid && !req.authUser!.isAdmin) {
      res.status(403).json({ message: 'Access denied' });
      return;
    }

    const adapter = getProviderAdapter(state.job.providerId);
    if (adapter.cancelJob && state.externalJobId) {
      const cancelled = await adapter.cancelJob(state.externalJobId, state.job.modelId);
      if (cancelled) {
        state.job.status = 'cancelled';
        state.job.statusMessage = 'Generation job cancelled.';
        state.job.completedAt = new Date().toISOString();
      }
      res.json({ cancelled, job: state.job });
      return;
    }
    res.status(400).json({ message: `${state.job.providerName} does not support job cancellation.` });
  });

  app.get('/api/videos', requireAuth, (req: AuthenticatedRequest, res) => {
    const includeAll = req.authUser!.isAdmin && req.query.scope === 'all';
    res.json({
      videos: listVideos(req.authUser!.uid, includeAll),
      history: listHistory(req.authUser!.uid, includeAll),
    });
  });

  app.get('/api/videos/:id/file', (req, res) => {
    const id = req.params.id;
    if (!isValidRecordId(id)) {
      res.status(400).json({ message: 'Invalid video ID' });
      return;
    }
    try {
      const filePath = getVideoFilePath(id);
      if (!fs.existsSync(filePath)) {
        res.status(404).json({ message: 'Video file not found' });
        return;
      }
      const stat = fs.statSync(filePath);
      const total = stat.size;
      const range = req.headers.range;
      if (range) {
        const match = range.match(/bytes=(\d+)-(\d*)/);
        if (match) {
          const start = Number.parseInt(match[1], 10);
          const end = match[2] ? Math.min(Number.parseInt(match[2], 10), total - 1) : total - 1;
          if (start >= total || start > end) {
            res.status(416).setHeader('Content-Range', `bytes */${total}`).end();
            return;
          }
          res.writeHead(206, {
            'Content-Range': `bytes ${start}-${end}/${total}`,
            'Accept-Ranges': 'bytes',
            'Content-Length': end - start + 1,
            'Content-Type': 'video/mp4',
          });
          fs.createReadStream(filePath, { start, end }).pipe(res);
          return;
        }
      }
      res.writeHead(200, {
        'Content-Length': total,
        'Accept-Ranges': 'bytes',
        'Content-Type': 'video/mp4',
      });
      fs.createReadStream(filePath).pipe(res);
    } catch {
      res.status(500).json({ message: 'Failed to stream video file' });
    }
  });

  app.get('/api/videos/:id/download', (req, res) => {
    const id = req.params.id;
    if (!isValidRecordId(id)) {
      res.status(400).json({ message: 'Invalid video ID' });
      return;
    }
    try {
      const filePath = getVideoFilePath(id);
      if (!fs.existsSync(filePath)) {
        res.status(404).json({ message: 'Video file not found' });
        return;
      }
      const record = getVideoById(id);
      const slug = (record?.title ?? 'video')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 48);
      res.download(filePath, `ai-video-studio-${slug || id}.mp4`);
    } catch {
      res.status(500).json({ message: 'Failed to download video' });
    }
  });

  app.post('/api/videos/:id/thumbnail', requireAuth, (req: AuthenticatedRequest, res) => {
    const id = req.params.id;
    if (!isValidRecordId(id)) {
      res.status(400).json({ message: 'Invalid video ID' });
      return;
    }
    const existing = getVideoById(id);
    if (existing && existing.ownerId !== req.authUser!.uid && !req.authUser!.isAdmin) {
      res.status(403).json({ message: 'Access denied' });
      return;
    }
    try {
      const body = req.body as { dataUrl?: string };
      const raw = (body.dataUrl ?? '').trim();
      const match = raw.match(/^data:(image\/jpeg);base64,(.+)$/s);
      if (!match || !ALLOWED_THUMB_MIME_TYPES.has(match[1])) {
        res.status(400).json({ message: 'Thumbnail must be a valid JPEG data URL' });
        return;
      }
      const buffer = Buffer.from(match[2], 'base64');
      if (buffer.byteLength === 0 || buffer.byteLength > 512 * 1024) {
        res.status(400).json({ message: 'Invalid thumbnail payload size' });
        return;
      }
      saveThumbnailBuffer(id, buffer);
      const updated = markVideoThumbnailSaved(id);
      res.json({ thumbnailUrl: updated?.thumbnailUrl ?? `/api/videos/${id}/thumbnail` });
    } catch {
      res.status(500).json({ message: 'Failed to save video thumbnail' });
    }
  });

  app.get('/api/videos/:id/thumbnail', (req, res) => {
    const id = req.params.id;
    if (!isValidRecordId(id)) {
      res.status(400).json({ message: 'Invalid video ID' });
      return;
    }
    try {
      const thumbPath = getThumbnailFilePath(id);
      if (!fs.existsSync(thumbPath)) {
        res.status(404).end();
        return;
      }
      res.setHeader('Content-Type', 'image/jpeg');
      res.setHeader('Cache-Control', 'public, max-age=3600');
      fs.createReadStream(thumbPath).pipe(res);
    } catch {
      res.status(500).end();
    }
  });

  app.delete('/api/videos/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const id = req.params.id;
    if (!isValidRecordId(id)) {
      res.status(400).json({ message: 'Invalid video ID' });
      return;
    }
    const existing = getVideoById(id);
    if (existing && existing.ownerId !== req.authUser!.uid && !req.authUser!.isAdmin) {
      res.status(403).json({ message: 'Access denied' });
      return;
    }
    deleteVideoAndFiles(id);
    res.json({ deleted: true });
  });

  app.delete('/api/history/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const id = req.params.id;
    if (!isValidRecordId(id)) {
      res.status(400).json({ message: 'Invalid history ID' });
      return;
    }
    const existing = getHistoryById(id);
    if (existing && existing.ownerId !== req.authUser!.uid && !req.authUser!.isAdmin) {
      res.status(403).json({ message: 'Access denied' });
      return;
    }
    deleteHistoryEntry(id);
    res.json({ deleted: true });
  });

  // ============================================================
  // AUTOMATIC AI VIDEO CREATOR ROUTES
  // ============================================================

  app.post('/api/auto-projects/estimate', requireAuth, (req, res) => {
    try {
      const config = req.body as AutoProjectConfig;
      if (!config || !config.videoModelId) {
        res.status(400).json({ message: 'Valid project configuration is required.' });
        return;
      }
      const estimate = estimateAutoProjectCost(config);
      res.json({ estimate });
    } catch (err) {
      res.status(400).json({
        message: err instanceof Error ? err.message : 'Failed to estimate project cost.',
      });
    }
  });

  app.get('/api/auto-projects', requireAuth, (req: AuthenticatedRequest, res) => {
    const includeAll = req.authUser!.isAdmin && req.query.scope === 'all';
    res.json({
      projects: listAutoProjectsForUser(req.authUser!.uid, includeAll),
    });
  });

  app.post('/api/auto-projects/script', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const body = req.body as {
        config?: AutoProjectConfig;
        costApprovedByUser?: boolean;
        existingProjectId?: string;
      };
      if (!body.config || !body.config.topic?.trim()) {
        res.status(400).json({ message: 'Please enter a video topic to generate the story.' });
        return;
      }
      const project = await createScriptAndScenesProject({
        ownerId: req.authUser!.uid,
        config: {
          ...body.config,
          topic: body.config.topic.trim(),
          description: (body.config.description ?? '').trim(),
        },
        costApprovedByUser: Boolean(body.costApprovedByUser),
        existingProjectId:
          body.existingProjectId && isValidAutoId(body.existingProjectId)
            ? body.existingProjectId
            : undefined,
      });
      res.json({ project });
    } catch (err) {
      const classified = classifyGeminiError(err);
      res.status(classified.statusCode).json({
        code: classified.code,
        message: classified.message,
        hint: classified.hint,
      });
    }
  });

  app.get('/api/auto-projects/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const id = req.params.id;
    if (!isValidAutoId(id)) {
      res.status(400).json({ message: 'Invalid project ID.' });
      return;
    }
    const project = getAutoProjectById(id);
    if (!project) {
      res.status(404).json({ message: 'Project not found.' });
      return;
    }
    if (project.ownerId !== req.authUser!.uid && !req.authUser!.isAdmin) {
      res.status(403).json({ message: 'Access denied.' });
      return;
    }
    res.json({ project, isRunning: isAutoProjectRunning(id) });
  });

  app.patch('/api/auto-projects/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const id = req.params.id;
    if (!isValidAutoId(id)) {
      res.status(400).json({ message: 'Invalid project ID.' });
      return;
    }
    const project = getAutoProjectById(id);
    if (!project) {
      res.status(404).json({ message: 'Project not found.' });
      return;
    }
    if (project.ownerId !== req.authUser!.uid && !req.authUser!.isAdmin) {
      res.status(403).json({ message: 'Access denied.' });
      return;
    }

    const body = req.body as {
      title?: string;
      closingMessage?: string;
      callToAction?: string;
      config?: Partial<AutoProjectConfig>;
      scenes?: AutoScene[];
      costApprovedByUser?: boolean;
    };

    if (typeof body.title === 'string' && body.title.trim()) {
      project.title = body.title.trim().slice(0, 180);
    }
    if (typeof body.closingMessage === 'string') {
      project.closingMessage = body.closingMessage.trim().slice(0, 1000);
    }
    if (typeof body.callToAction === 'string') {
      project.callToAction = body.callToAction.trim().slice(0, 500);
    }
    if (typeof body.costApprovedByUser === 'boolean') {
      project.costApprovedByUser = body.costApprovedByUser;
    }
    if (body.config) {
      project.config = {
        ...project.config,
        ...body.config,
        subtitleSettings: body.config.subtitleSettings
          ? { ...project.config.subtitleSettings }
          : project.config.subtitleSettings,
      };
      project.estimatedCostUsd = estimateAutoProjectCost(project.config).totalEstimatedCostUsd;
    }
    if (Array.isArray(body.scenes) && body.scenes.length > 0) {
      project.scenes = body.scenes.map((sc, idx) => ({
        ...sc,
        sceneNumber: idx + 1,
        durationSec: Math.max(2, Math.min(30, Number(sc.durationSec) || 5)),
      }));
    }

    project.updatedAt = new Date().toISOString();
    upsertAutoProject(project);
    res.json({ project });
  });

  app.post('/api/auto-projects/:id/produce', requireAuth, (req: AuthenticatedRequest, res) => {
    const id = req.params.id;
    if (!isValidAutoId(id)) {
      res.status(400).json({ message: 'Invalid project ID.' });
      return;
    }
    const project = getAutoProjectById(id);
    if (!project) {
      res.status(404).json({ message: 'Project not found.' });
      return;
    }
    if (project.ownerId !== req.authUser!.uid && !req.authUser!.isAdmin) {
      res.status(403).json({ message: 'Access denied.' });
      return;
    }

    const body = req.body as { costApprovedByUser?: boolean };
    if (body.costApprovedByUser === true) {
      project.costApprovedByUser = true;
    }

    const estimate = estimateAutoProjectCost(project.config);
    if (!project.costApprovedByUser) {
      res.status(400).json({
        code: 'VALIDATION_ERROR',
        message: 'Explicit user confirmation of estimated API cost is required before starting.',
      });
      return;
    }
    if (!estimate.videoProviderAvailable) {
      res.status(503).json({
        code: 'API_KEY_MISSING',
        message: `${estimate.videoProviderName} is not configured or is disabled. Configure credentials or select an available provider.`,
      });
      return;
    }
    if (!estimate.geminiAvailable) {
      res.status(503).json({
        code: 'API_KEY_MISSING',
        message: 'Gemini API key is required for voiceover narration and background music.',
      });
      return;
    }

    project.overallStatus = 'producing';
    project.errorMessage = undefined;
    project.statusMessage = 'Starting automated multi-scene production…';
    project.updatedAt = new Date().toISOString();
    upsertAutoProject(project);

    void startFullAutoProduction(id);
    res.status(202).json({ project });
  });

  app.post('/api/auto-projects/:id/cancel', requireAuth, async (req: AuthenticatedRequest, res) => {
    const id = req.params.id;
    if (!isValidAutoId(id)) {
      res.status(400).json({ message: 'Invalid project ID.' });
      return;
    }
    const project = getAutoProjectById(id);
    if (!project) {
      res.status(404).json({ message: 'Project not found.' });
      return;
    }
    if (project.ownerId !== req.authUser!.uid && !req.authUser!.isAdmin) {
      res.status(403).json({ message: 'Access denied.' });
      return;
    }
    const updated = await cancelAutoProduction(id);
    res.json({ project: updated });
  });

  app.post(
    '/api/auto-projects/:id/scenes/:sceneId/regenerate',
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      const { id, sceneId } = req.params;
      if (!isValidAutoId(id) || !isValidAssetName(sceneId)) {
        res.status(400).json({ message: 'Invalid project or scene ID.' });
        return;
      }
      const project = getAutoProjectById(id);
      if (!project) {
        res.status(404).json({ message: 'Project not found.' });
        return;
      }
      if (project.ownerId !== req.authUser!.uid && !req.authUser!.isAdmin) {
        res.status(403).json({ message: 'Access denied.' });
        return;
      }
      if (!project.costApprovedByUser) {
        res.status(400).json({
          message: 'Please confirm estimated cost approval before regenerating media.',
        });
        return;
      }
      const body = req.body as { target?: 'visual' | 'voice' | 'both' };
      const target = body.target ?? 'both';
      try {
        const updated = await regenerateSingleSceneMedia(id, sceneId, target);
        res.json({ project: updated });
      } catch (err) {
        const classified = classifyGeminiError(err);
        res.status(classified.statusCode).json({
          code: classified.code,
          message: classified.message,
          hint: classified.hint,
          project: getAutoProjectById(id),
        });
      }
    }
  );

  app.post(
    '/api/auto-projects/:id/music/upload',
    requireAuth,
    (req: AuthenticatedRequest, res) => {
      const id = req.params.id;
      if (!isValidAutoId(id)) {
        res.status(400).json({ message: 'Invalid project ID.' });
        return;
      }
      const project = getAutoProjectById(id);
      if (!project) {
        res.status(404).json({ message: 'Project not found.' });
        return;
      }
      if (project.ownerId !== req.authUser!.uid && !req.authUser!.isAdmin) {
        res.status(403).json({ message: 'Access denied.' });
        return;
      }
      const body = req.body as { dataUrl?: string; filename?: string };
      const raw = (body.dataUrl ?? '').trim();
      const match = raw.match(
        /^data:(audio\/mpeg|audio\/mp3|audio\/wav|audio\/x-wav|audio\/wave);base64,(.+)$/i
      );
      if (!match) {
        res.status(400).json({
          message: 'Please upload a valid MP3 or WAV audio file.',
        });
        return;
      }
      const mime = match[1].toLowerCase();
      const ext = mime.includes('wav') || mime.includes('wave') ? 'wav' : 'mp3';
      const buffer = Buffer.from(match[2], 'base64');
      if (buffer.byteLength === 0 || buffer.byteLength > 15 * 1024 * 1024) {
        res.status(400).json({ message: 'Uploaded audio file must be between 1 B and 15 MB.' });
        return;
      }

      const url = saveProjectAssetBuffer(id, `music_uploaded.${ext}`, buffer);
      project.config.musicMood = 'Custom Upload';
      project.musicAudioUrl = url;
      project.musicStatus = 'uploaded';
      project.musicError = undefined;
      project.musicLicenseNote = `Custom uploaded audio (${(body.filename ?? 'audio').slice(0, 60)})`;
      project.updatedAt = new Date().toISOString();
      upsertAutoProject(project);
      res.json({ project });
    }
  );

  app.post(
    '/api/auto-projects/:id/music/generate',
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      const id = req.params.id;
      if (!isValidAutoId(id)) {
        res.status(400).json({ message: 'Invalid project ID.' });
        return;
      }
      const project = getAutoProjectById(id);
      if (!project) {
        res.status(404).json({ message: 'Project not found.' });
        return;
      }
      if (project.ownerId !== req.authUser!.uid && !req.authUser!.isAdmin) {
        res.status(403).json({ message: 'Access denied.' });
        return;
      }
      try {
        const updated = await generateProjectBackgroundMusic(project);
        res.json({ project: updated });
      } catch (err) {
        const classified = classifyGeminiError(err);
        res.status(classified.statusCode).json({
          code: classified.code,
          message: classified.message,
          hint: classified.hint,
        });
      }
    }
  );

  app.post(
    '/api/auto-projects/:id/render',
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      const id = req.params.id;
      if (!isValidAutoId(id)) {
        res.status(400).json({ message: 'Invalid project ID.' });
        return;
      }
      const project = getAutoProjectById(id);
      if (!project) {
        res.status(404).json({ message: 'Project not found.' });
        return;
      }
      if (project.ownerId !== req.authUser!.uid && !req.authUser!.isAdmin) {
        res.status(403).json({ message: 'Access denied.' });
        return;
      }
      try {
        const updated = await executeFinalAssemblyStages(project);
        res.json({ project: updated });
      } catch (err) {
        res.status(500).json({
          message: err instanceof Error ? err.message : 'FFmpeg final rendering failed.',
          project: getAutoProjectById(id),
        });
      }
    }
  );

  app.get('/api/auto-projects/:id/assets/:filename', (req, res) => {
    const { id, filename } = req.params;
    if (!isValidAutoId(id) || !isValidAssetName(filename)) {
      res.status(400).json({ message: 'Invalid project or asset name.' });
      return;
    }
    try {
      const filePath = getProjectAssetPath(id, filename);
      if (!fs.existsSync(filePath)) {
        res.status(404).json({ message: 'Asset not found.' });
        return;
      }

      const ext = path.extname(filename).toLowerCase();
      const contentType =
        ext === '.mp4'
          ? 'video/mp4'
          : ext === '.wav'
            ? 'audio/wav'
            : ext === '.mp3'
              ? 'audio/mpeg'
              : ext === '.png'
                ? 'image/png'
                : ext === '.jpg' || ext === '.jpeg'
                  ? 'image/jpeg'
                  : ext === '.srt'
                    ? 'application/x-subrip; charset=utf-8'
                    : 'application/octet-stream';

      const stat = fs.statSync(filePath);
      const total = stat.size;
      const range = req.headers.range;
      if (range && (ext === '.mp4' || ext === '.wav' || ext === '.mp3')) {
        const match = range.match(/bytes=(\d+)-(\d*)/);
        if (match) {
          const start = Number.parseInt(match[1], 10);
          const end = match[2] ? Math.min(Number.parseInt(match[2], 10), total - 1) : total - 1;
          if (start >= total || start > end) {
            res.status(416).setHeader('Content-Range', `bytes */${total}`).end();
            return;
          }
          res.writeHead(206, {
            'Content-Range': `bytes ${start}-${end}/${total}`,
            'Accept-Ranges': 'bytes',
            'Content-Length': end - start + 1,
            'Content-Type': contentType,
          });
          fs.createReadStream(filePath, { start, end }).pipe(res);
          return;
        }
      }

      res.writeHead(200, {
        'Content-Length': total,
        'Accept-Ranges': 'bytes',
        'Content-Type': contentType,
      });
      fs.createReadStream(filePath).pipe(res);
    } catch {
      res.status(500).json({ message: 'Failed to serve project asset.' });
    }
  });

  app.get('/api/auto-projects/:id/final/download', (req, res) => {
    const id = req.params.id;
    if (!isValidAutoId(id)) {
      res.status(400).json({ message: 'Invalid project ID.' });
      return;
    }
    try {
      const filePath = getProjectAssetPath(id, 'final.mp4');
      if (!fs.existsSync(filePath)) {
        res.status(404).json({ message: 'Final rendered video not found.' });
        return;
      }
      const project = getAutoProjectById(id);
      const slug = (project?.title ?? 'auto-video')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 48);
      res.download(filePath, `ai-video-studio-${slug || id}.mp4`);
    } catch {
      res.status(500).json({ message: 'Failed to download final video.' });
    }
  });

  app.delete('/api/auto-projects/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const id = req.params.id;
    if (!isValidAutoId(id)) {
      res.status(400).json({ message: 'Invalid project ID.' });
      return;
    }
    const project = getAutoProjectById(id);
    if (project && project.ownerId !== req.authUser!.uid && !req.authUser!.isAdmin) {
      res.status(403).json({ message: 'Access denied.' });
      return;
    }
    deleteAutoProjectStorage(id);
    res.json({ deleted: true });
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AI Video Studio server listening on http://0.0.0.0:${PORT}`);
  });
}

void createApp();
