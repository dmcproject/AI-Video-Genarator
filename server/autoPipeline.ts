import crypto from 'crypto';
import fs from 'fs';
import {
  AUTO_MUSIC_MOODS,
  AUTO_STAGE_LABELS,
  AUTO_VOICES,
  getVideoModelById,
} from '../src/shared/models.ts';
import type {
  AutoCostEstimate,
  AutoPipelineStageId,
  AutoProductionProject,
  AutoProjectConfig,
  AutoScene,
  AutoStageState,
  AutoTransitionType,
} from '../src/shared/types.ts';
import { assembleFinalProjectVideo, probeMediaFile } from './autoEditor.ts';
import {
  getAutoProjectById,
  getProjectAssetPath,
  saveProjectAssetBuffer,
  upsertAutoProject,
} from './autoStorage.ts';
import {
  classifyGeminiError,
  getAudioAiClient,
  getMediaBetaAiClient,
  getStandardAiClient,
} from './gemini.ts';
import { getProviderAdapter, getProviderStatuses } from './providers/router.ts';
import { resolveProviderCredentials } from './vault.ts';

const runningProjects = new Set<string>();
const cancelRequestedProjects = new Set<string>();
const activeExternalJobs = new Map<string, { providerId: string; externalJobId: string; modelId: string }>();

function makeInitialStageStates(): Record<AutoPipelineStageId, AutoStageState> {
  const out = {} as Record<AutoPipelineStageId, AutoStageState>;
  for (const s of AUTO_STAGE_LABELS) {
    out[s.id] = 'pending';
  }
  return out;
}

function hasGeminiConfigured(): boolean {
  const creds = resolveProviderCredentials('gemini');
  return creds.source !== 'none' || Boolean((process.env.GEMINI_API_KEY ?? '').trim());
}

export function estimateAutoProjectCost(config: AutoProjectConfig): AutoCostEstimate {
  const targetSec = Math.max(10, Math.min(180, config.targetDurationSec || 30));
  const modelSpec = getVideoModelById(config.videoModelId);
  const statuses = getProviderStatuses();
  const providerStatus = statuses.find((p) => p.providerId === modelSpec.providerId);
  const geminiReady = hasGeminiConfigured();

  const perSceneClipSec = Number.parseInt(modelSpec.defaultDuration, 10) || 5;
  const sceneCount = Math.max(2, Math.min(10, Math.round(targetSec / Math.max(4, perSceneClipSec))));

  const perClipUsd =
    modelSpec.estimatedCostPerVideoUsd === null
      ? 0.4 // Honest approximate estimate when provider bills per second/usage
      : modelSpec.estimatedCostPerVideoUsd;
  const estimatedVideoCostUsd = Number((sceneCount * perClipUsd).toFixed(2));
  const estimatedImageCostUsd = config.useImageReference
    ? Number((sceneCount * 0.04).toFixed(2))
    : 0;
  const estimatedAudioCostUsd =
    config.musicMood === 'Custom Upload' ? 0.03 : 0.12;
  const totalEstimatedCostUsd = Number(
    (estimatedVideoCostUsd + estimatedImageCostUsd + estimatedAudioCostUsd).toFixed(2)
  );

  const notes: string[] = [];
  if (!geminiReady) {
    notes.push(
      'Gemini API key is not configured yet (needed for Story Writer, Image Reference, TTS Voiceover, and Lyria Background Music).'
    );
  }
  if (!providerStatus?.available) {
    notes.push(
      `${modelSpec.providerName} (${modelSpec.name}) is ${
        providerStatus?.enabled === false ? 'disabled by admin' : 'missing an API key'
      }.`
    );
  }
  if (modelSpec.pricingTier === 'paid') {
    notes.push(
      `${modelSpec.providerName} is a paid API (${modelSpec.pricingLabel}). Confirm estimated spend before running visual generation.`
    );
  } else {
    notes.push(
      `${modelSpec.providerName} offers a rate-limited free tier; Gemini TTS/Lyria/Image modules still require an active Gemini billing tier.`
    );
  }
  if (config.resolution === '4k' && !modelSpec.supportedResolutions.includes('4k')) {
    notes.push(
      `${modelSpec.name} outputs up to ${modelSpec.supportedResolutions[modelSpec.supportedResolutions.length - 1]}; final export will match source media unless 4K scenes are available.`
    );
  }

  return {
    sceneCount,
    videoModelId: modelSpec.id,
    videoProviderName: modelSpec.providerName,
    videoProviderAvailable: Boolean(providerStatus?.available),
    videoProviderTier: modelSpec.pricingTier,
    geminiAvailable: geminiReady,
    estimatedVideoCostUsd,
    estimatedImageCostUsd,
    estimatedAudioCostUsd,
    totalEstimatedCostUsd,
    requiresPaidConfirmation: modelSpec.pricingTier === 'paid' || totalEstimatedCostUsd > 0,
    notes,
  };
}

function updateStage(
  project: AutoProductionProject,
  stage: AutoPipelineStageId,
  state: AutoStageState,
  message?: string
): void {
  project.stageStates[stage] = state;
  project.currentStage = stage;
  if (message) project.statusMessage = message;
  project.updatedAt = new Date().toISOString();
  upsertAutoProject(project);
}

interface GeneratedScriptPayload {
  title: string;
  introduction: string;
  storyline: string;
  closingMessage: string;
  callToAction: string;
  scenes: Array<{
    sceneNumber: number;
    title: string;
    description: string;
    visualPrompt: string;
    imagePrompt: string;
    cameraMovement: string;
    lighting: string;
    characterDescriptions: string;
    narrationEnglish: string;
    narrationTamil: string;
    durationSec: number;
    transition: AutoTransitionType;
  }>;
}

export async function createScriptAndScenesProject(params: {
  ownerId: string;
  config: AutoProjectConfig;
  costApprovedByUser: boolean;
  existingProjectId?: string;
}): Promise<AutoProductionProject> {
  const estimate = estimateAutoProjectCost(params.config);
  const projectId = params.existingProjectId || crypto.randomUUID();
  const now = new Date().toISOString();

  const existing = params.existingProjectId ? getAutoProjectById(params.existingProjectId) : undefined;
  const project: AutoProductionProject = existing
    ? {
        ...existing,
        config: params.config,
        estimatedCostUsd: estimate.totalEstimatedCostUsd,
        costApprovedByUser: params.costApprovedByUser || existing.costApprovedByUser,
        overallStatus: 'scripting',
        errorMessage: undefined,
        updatedAt: now,
      }
    : {
        id: projectId,
        ownerId: params.ownerId,
        title: params.config.topic.slice(0, 120) || 'Automated Video Project',
        introduction: '',
        storyline: '',
        closingMessage: '',
        callToAction: '',
        config: params.config,
        scenes: [],
        stageStates: makeInitialStageStates(),
        currentStage: 'understanding_topic',
        overallStatus: 'scripting',
        statusMessage: 'Analyzing topic and audience intent…',
        musicStatus: params.config.musicMood === 'Custom Upload' ? 'pending' : 'pending',
        estimatedCostUsd: estimate.totalEstimatedCostUsd,
        costApprovedByUser: params.costApprovedByUser,
        supportsCancel: true,
        createdAt: now,
        updatedAt: now,
      };

  updateStage(project, 'understanding_topic', 'active', 'Understanding topic, tone, and audience…');

  try {
    const modelSpec = getVideoModelById(params.config.videoModelId);
    const clipSec = Number.parseInt(modelSpec.defaultDuration, 10) || 5;
    const targetScenes = estimate.sceneCount;

    const ai = getStandardAiClient();
    updateStage(project, 'understanding_topic', 'completed');
    updateStage(project, 'writing_story', 'active', 'Writing narrative script and scene breakdown…');

    const languageNote =
      params.config.language === 'ta'
        ? 'Primary narration must be written in natural, fluent Tamil (தமிழ்) in narrationTamil, and also provide an accurate English translation in narrationEnglish.'
        : params.config.language === 'bilingual'
          ? 'Provide natural narration in both English (narrationEnglish) and Tamil (narrationTamil) for every scene.'
          : 'Primary narration must be written in natural English in narrationEnglish, and also provide a clean Tamil translation in narrationTamil for optional subtitles.';

    const systemInstruction = `You are an award-winning video director, scriptwriter, and AI storyboard architect.
Create a complete, visually consistent multi-scene video production plan for the given topic.
Rules:
1. Maintain strict visual consistency across all scenes (same recurring characters/clothing, consistent color palette, and unified ${params.config.visualStyle} aesthetic).
2. Divide the video into exactly ${targetScenes} cohesive scenes totaling approximately ${params.config.targetDurationSec} seconds (each scene durationSec between ${Math.max(4, clipSec)} and ${Math.max(6, clipSec + 3)} seconds).
3. Visual prompts and imagePrompts must ALWAYS be written in vivid English (even if topic/narration is Tamil) so video/image generators render accurately, specifying subject, environment, ${params.config.visualStyle} style, camera movement, and lighting.
4. ${languageNote}
5. Allowed transition values: "crossfade", "fadeblack", "slideleft", "wipeleft", "none".`;

    const promptInput = `Topic: ${params.config.topic}
Additional Description / Brief: ${params.config.description || 'None provided'}
Category: ${params.config.category}
Visual Style: ${params.config.visualStyle}
Target Total Duration: ${params.config.targetDurationSec} seconds
Orientation: ${params.config.aspectRatio}`;

    const interaction = await ai.interactions.create({
      model: 'gemini-4-hydrogen',
      input: promptInput,
      system_instruction: systemInstruction,
      generation_config: { thinking_level: 'low' },
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            introduction: { type: 'string' },
            storyline: { type: 'string' },
            closingMessage: { type: 'string' },
            callToAction: { type: 'string' },
            scenes: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  sceneNumber: { type: 'integer' },
                  title: { type: 'string' },
                  description: { type: 'string' },
                  visualPrompt: { type: 'string' },
                  imagePrompt: { type: 'string' },
                  cameraMovement: { type: 'string' },
                  lighting: { type: 'string' },
                  characterDescriptions: { type: 'string' },
                  narrationEnglish: { type: 'string' },
                  narrationTamil: { type: 'string' },
                  durationSec: { type: 'number' },
                  transition: { type: 'string' },
                },
                required: [
                  'sceneNumber',
                  'title',
                  'description',
                  'visualPrompt',
                  'imagePrompt',
                  'cameraMovement',
                  'lighting',
                  'characterDescriptions',
                  'narrationEnglish',
                  'narrationTamil',
                  'durationSec',
                  'transition',
                ],
              },
            },
          },
          required: ['title', 'introduction', 'storyline', 'closingMessage', 'callToAction', 'scenes'],
        },
      },
    });

    const rawJson = (interaction.output_text ?? '').trim();
    if (!rawJson) {
      throw new Error('Gemini Story Writer returned an empty response.');
    }
    const parsed = JSON.parse(rawJson) as GeneratedScriptPayload;
    if (!Array.isArray(parsed.scenes) || parsed.scenes.length === 0) {
      throw new Error('Gemini Story Writer did not generate any scenes.');
    }

    updateStage(project, 'writing_story', 'completed');
    updateStage(project, 'creating_scene_prompts', 'active', 'Finalizing scene prompts and timing…');

    const validTransitions = new Set<AutoTransitionType>([
      'crossfade',
      'fadeblack',
      'slideleft',
      'wipeleft',
      'none',
    ]);

    const strategy: 'text-to-video' | 'image-to-video' =
      params.config.useImageReference && modelSpec.supportedModes.includes('image-to-video')
        ? 'image-to-video'
        : 'text-to-video';

    const scenes: AutoScene[] = parsed.scenes.map((sc, idx) => {
      const primaryNarration =
        params.config.language === 'ta' || params.config.voiceId.startsWith('ta-')
          ? sc.narrationTamil || sc.narrationEnglish
          : sc.narrationEnglish || sc.narrationTamil;
      const trans: AutoTransitionType = validTransitions.has(sc.transition)
        ? sc.transition
        : 'crossfade';

      return {
        id: `scene_${idx + 1}_${crypto.randomBytes(4).toString('hex')}`,
        sceneNumber: idx + 1,
        title: (sc.title || `Scene ${idx + 1}`).slice(0, 180),
        description: sc.description || '',
        visualPrompt: sc.visualPrompt || sc.description,
        imagePrompt: sc.imagePrompt || sc.visualPrompt || sc.description,
        cameraMovement: sc.cameraMovement || 'Smooth dolly push-in',
        lighting: sc.lighting || 'Cinematic natural illumination',
        characterDescriptions: sc.characterDescriptions || '',
        narrationText: primaryNarration,
        narrationEnglish: sc.narrationEnglish,
        narrationTamil: sc.narrationTamil,
        durationSec: Math.max(3, Math.min(20, Number(sc.durationSec) || clipSec)),
        transition: trans,
        generationStrategy: strategy,
        visualStatus: 'pending',
        voiceStatus: 'pending',
      };
    });

    project.title = (parsed.title || params.config.topic).slice(0, 180);
    project.introduction = parsed.introduction || '';
    project.storyline = parsed.storyline || '';
    project.closingMessage = parsed.closingMessage || '';
    project.callToAction = parsed.callToAction || '';
    project.scenes = scenes;
    project.overallStatus = 'ready_for_edit';
    updateStage(
      project,
      'creating_scene_prompts',
      'completed',
      `Created ${scenes.length} scenes. Review or edit before producing media.`
    );

    return project;
  } catch (err) {
    const classified = classifyGeminiError(err);
    project.overallStatus = 'failed';
    project.errorMessage = classified.message;
    updateStage(project, project.currentStage, 'failed', classified.message);
    throw Object.assign(new Error(classified.message), {
      code: classified.code,
      hint: classified.hint,
      statusCode: classified.statusCode,
    });
  }
}

async function generateSceneReferenceImage(
  project: AutoProductionProject,
  scene: AutoScene
): Promise<{ base64: string; mimeType: string; assetUrl: string }> {
  const ai = getStandardAiClient();
  const modelId =
    project.config.imageModelId === 'gemini-nano-banana-3'
      ? 'gemini-nano-banana-3'
      : 'gemini-3.1-flash-lite-image';

  const fullPrompt = `${scene.imagePrompt}. Visual style: ${project.config.visualStyle}. Lighting: ${scene.lighting}. Characters: ${scene.characterDescriptions}`;
  const interaction = await ai.interactions.create({
    model: modelId,
    input: fullPrompt,
    response_format: {
      type: 'image',
      aspect_ratio: project.config.aspectRatio,
      ...(modelId === 'gemini-nano-banana-3' ? { image_size: '1K' } : {}),
    },
    store: false,
  });

  const img = interaction.output_image;
  if (!img?.data) {
    throw new Error(`Image generation returned no image for Scene ${scene.sceneNumber}.`);
  }
  const mimeType = img.mime_type || 'image/png';
  const ext = mimeType.includes('jpeg') ? 'jpg' : 'png';
  const buffer = Buffer.from(img.data, 'base64');
  const assetUrl = saveProjectAssetBuffer(project.id, `${scene.id}_ref.${ext}`, buffer);
  return { base64: img.data, mimeType, assetUrl };
}

async function generateSceneVideoClip(
  project: AutoProductionProject,
  scene: AutoScene
): Promise<string> {
  const modelSpec = getVideoModelById(project.config.videoModelId);
  const adapter = getProviderAdapter(modelSpec.providerId);

  if (!adapter.isConfigured()) {
    throw new Error(
      `${modelSpec.providerName} API credentials are not configured. Please configure them or pick another provider.`
    );
  }

  let refImage: { base64: string; mimeType: string; assetUrl: string } | undefined;
  const shouldUseImage =
    project.config.useImageReference && modelSpec.supportedModes.includes('image-to-video');

  if (shouldUseImage) {
    // Reuse existing reference image if present on disk, otherwise generate one
    if (scene.referenceImageUrl) {
      const fname = scene.referenceImageUrl.split('/').pop()!;
      const fpath = getProjectAssetPath(project.id, fname);
      if (fs.existsSync(fpath)) {
        const buf = fs.readFileSync(fpath);
        refImage = {
          base64: buf.toString('base64'),
          mimeType: fname.endsWith('.jpg') ? 'image/jpeg' : 'image/png',
          assetUrl: scene.referenceImageUrl,
        };
      }
    }
    if (!refImage) {
      refImage = await generateSceneReferenceImage(project, scene);
      scene.referenceImageUrl = refImage.assetUrl;
      upsertAutoProject(project);
    }
  }

  const chosenResolution = modelSpec.supportedResolutions.includes(project.config.resolution)
    ? project.config.resolution
    : modelSpec.defaultResolution;
  const chosenAspectRatio = modelSpec.supportedAspectRatios.includes(project.config.aspectRatio)
    ? project.config.aspectRatio
    : modelSpec.supportedAspectRatios[0];
  const chosenDuration = modelSpec.defaultDuration;

  const fullVideoPrompt = `${scene.visualPrompt}. Style: ${project.config.visualStyle}. Camera: ${scene.cameraMovement}. Lighting: ${scene.lighting}.`;

  const handle =
    refImage && modelSpec.supportedModes.includes('image-to-video')
      ? await adapter.generateVideoFromImage({
          jobId: `${project.id}_${scene.id}`,
          modelId: modelSpec.id,
          prompt: fullVideoPrompt,
          aspectRatio: chosenAspectRatio,
          resolution: chosenResolution,
          quality: 'High',
          duration: chosenDuration,
          imageBase64: refImage.base64,
          imageMimeType: refImage.mimeType,
        })
      : await adapter.generateVideo({
          jobId: `${project.id}_${scene.id}`,
          modelId: modelSpec.id,
          prompt: fullVideoPrompt,
          aspectRatio: chosenAspectRatio,
          resolution: chosenResolution,
          quality: 'High',
          duration: chosenDuration,
        });

  if (handle.mode === 'immediate' && handle.immediateResult) {
    return saveProjectAssetBuffer(
      project.id,
      `${scene.id}.mp4`,
      handle.immediateResult.videoBuffer
    );
  }

  if (!handle.externalJobId) {
    throw new Error(`${modelSpec.providerName} did not return a trackable job ID.`);
  }

  activeExternalJobs.set(project.id, {
    providerId: modelSpec.providerId,
    externalJobId: handle.externalJobId,
    modelId: modelSpec.id,
  });

  try {
    for (let attempt = 0; attempt < 90; attempt++) {
      if (cancelRequestedProjects.has(project.id)) {
        if (adapter.cancelJob) {
          await adapter.cancelJob(handle.externalJobId, modelSpec.id).catch(() => undefined);
        }
        throw new Error('CANCELLED_BY_USER');
      }
      await new Promise((r) => setTimeout(r, 3000));
      const poll = await adapter.checkStatus(handle.externalJobId, modelSpec.id);
      if (poll.status === 'completed' && poll.result) {
        return saveProjectAssetBuffer(project.id, `${scene.id}.mp4`, poll.result.videoBuffer);
      }
      if (poll.status === 'failed' || poll.status === 'cancelled') {
        throw new Error(poll.errorMessage || `${modelSpec.providerName} scene generation failed.`);
      }
    }
    throw new Error(`${modelSpec.providerName} timed out while generating Scene ${scene.sceneNumber}.`);
  } finally {
    activeExternalJobs.delete(project.id);
  }
}

async function generateSceneVoiceAudio(
  project: AutoProductionProject,
  scene: AutoScene
): Promise<{ audioUrl: string; durationSec: number }> {
  const voiceDef =
    AUTO_VOICES.find((v) => v.id === project.config.voiceId) ?? AUTO_VOICES[2];
  const scriptText = scene.narrationText.trim();
  if (!scriptText) {
    throw new Error(`Scene ${scene.sceneNumber} narration text is empty.`);
  }

  const audioAi = getAudioAiClient();
  const interaction = await audioAi.interactions.create({
    model: 'gemini-3.8-flash-lite-tts',
    input: [
      {
        type: 'text',
        text: scriptText,
        annotations: [
          {
            type: 'speech_metadata' as const,
            style: voiceDef.styleHint,
          },
        ],
      },
    ],
    response_format: { type: 'audio' },
    generation_config: {
      speech_config: [
        {
          language: voiceDef.languageCode,
          voice: voiceDef.geminiVoice,
        },
      ],
    },
    store: false,
  });

  const audio = interaction.output_audio;
  if (!audio?.data) {
    throw new Error(`Voice generation returned no audio for Scene ${scene.sceneNumber}.`);
  }

  const wavBuffer = Buffer.from(audio.data, 'base64');
  const filename = `${scene.id}_voice.wav`;
  const audioUrl = saveProjectAssetBuffer(project.id, filename, wavBuffer);
  const probe = await probeMediaFile(getProjectAssetPath(project.id, filename));

  return {
    audioUrl,
    durationSec: probe.durationSec || scene.durationSec,
  };
}

export async function generateProjectBackgroundMusic(
  project: AutoProductionProject
): Promise<AutoProductionProject> {
  if (project.config.musicMood === 'Custom Upload') {
    if (project.musicAudioUrl) {
      project.musicStatus = 'uploaded';
    }
    return project;
  }

  const moodMeta =
    AUTO_MUSIC_MOODS.find((m) => m.id === project.config.musicMood) ?? AUTO_MUSIC_MOODS[0];

  const mediaBetaAi = getMediaBetaAiClient(false);
  const useShortClip = project.config.targetDurationSec <= 30;
  const musicModel = useShortClip ? 'lyria-3-clip-preview' : 'lyria-4';

  const interaction = await mediaBetaAi.interactions.create({
    model: musicModel,
    input: moodMeta.prompt,
    store: false,
  });

  const audio = interaction.output_audio;
  if (!audio?.data) {
    throw new Error('Background music synthesis returned no audio output.');
  }

  const mimeType = audio.mime_type || 'audio/mpeg';
  const ext = mimeType.includes('wav') ? 'wav' : 'mp3';
  const buffer = Buffer.from(audio.data, 'base64');
  const musicUrl = saveProjectAssetBuffer(project.id, `music_bed.${ext}`, buffer);

  project.musicAudioUrl = musicUrl;
  project.musicStatus = 'completed';
  project.musicError = undefined;
  project.musicLicenseNote = moodMeta.licenseNote;
  upsertAutoProject(project);
  return project;
}

export function isAutoProjectRunning(projectId: string): boolean {
  return runningProjects.has(projectId);
}

export async function cancelAutoProduction(projectId: string): Promise<AutoProductionProject | undefined> {
  const project = getAutoProjectById(projectId);
  if (!project) return undefined;

  cancelRequestedProjects.add(projectId);
  const extJob = activeExternalJobs.get(projectId);
  if (extJob) {
    const adapter = getProviderAdapter(extJob.providerId as never);
    if (adapter.cancelJob) {
      await adapter.cancelJob(extJob.externalJobId, extJob.modelId).catch(() => undefined);
    }
  }

  project.overallStatus = 'cancelled';
  project.statusMessage = 'Production cancelled by user.';
  project.updatedAt = new Date().toISOString();
  upsertAutoProject(project);
  return project;
}

export async function startFullAutoProduction(projectId: string): Promise<void> {
  if (runningProjects.has(projectId)) return;
  const project = getAutoProjectById(projectId);
  if (!project) return;

  if (!project.costApprovedByUser) {
    project.overallStatus = 'failed';
    project.errorMessage = 'User confirmation for estimated API cost is required before starting.';
    upsertAutoProject(project);
    return;
  }

  runningProjects.add(projectId);
  cancelRequestedProjects.delete(projectId);

  try {
    project.overallStatus = 'producing';
    project.errorMessage = undefined;
    project.stageStates.understanding_topic = 'completed';
    project.stageStates.writing_story = 'completed';
    project.stageStates.creating_scene_prompts = 'completed';
    upsertAutoProject(project);

    // Stage 4: Generating Visuals
    updateStage(project, 'generating_visuals', 'active', 'Generating scene visuals with configured AI provider…');
    let anyVisualFailed = false;
    for (const scene of project.scenes) {
      if (cancelRequestedProjects.has(projectId)) {
        throw new Error('CANCELLED_BY_USER');
      }
      if (scene.visualStatus === 'completed' && scene.sceneVideoUrl) {
        continue;
      }
      scene.visualStatus = 'generating';
      scene.visualError = undefined;
      project.statusMessage = `Generating video for Scene ${scene.sceneNumber} of ${project.scenes.length}: ${scene.title}`;
      upsertAutoProject(project);

      try {
        const videoUrl = await generateSceneVideoClip(project, scene);
        scene.sceneVideoUrl = videoUrl;
        scene.visualStatus = 'completed';
        upsertAutoProject(project);
      } catch (err) {
        if (err instanceof Error && err.message === 'CANCELLED_BY_USER') {
          scene.visualStatus = 'cancelled';
          throw err;
        }
        const classified = classifyGeminiError(err);
        scene.visualStatus = 'failed';
        scene.visualError = classified.message;
        anyVisualFailed = true;
        upsertAutoProject(project);
      }
    }

    if (anyVisualFailed) {
      updateStage(
        project,
        'generating_visuals',
        'failed',
        'One or more scenes failed visual generation. Retry failed scenes or switch provider without restarting the whole project.'
      );
      project.overallStatus = 'failed';
      project.errorMessage =
        'One or more scenes failed to generate. Inspect scene errors below to retry individually.';
      upsertAutoProject(project);
      return;
    }
    updateStage(project, 'generating_visuals', 'completed', 'All scene videos generated.');

    // Stage 5: Generating Voice Over
    updateStage(project, 'generating_voiceover', 'active', 'Synthesizing voice-over narration for each scene…');
    let anyVoiceFailed = false;
    for (const scene of project.scenes) {
      if (cancelRequestedProjects.has(projectId)) throw new Error('CANCELLED_BY_USER');
      if (scene.voiceStatus === 'completed' && scene.voiceAudioUrl) {
        continue;
      }
      scene.voiceStatus = 'generating';
      scene.voiceError = undefined;
      project.statusMessage = `Generating voice-over for Scene ${scene.sceneNumber} of ${project.scenes.length}…`;
      upsertAutoProject(project);

      try {
        const { audioUrl, durationSec } = await generateSceneVoiceAudio(project, scene);
        scene.voiceAudioUrl = audioUrl;
        scene.voiceDurationSec = durationSec;
        scene.voiceStatus = 'completed';
        upsertAutoProject(project);
      } catch (err) {
        const classified = classifyGeminiError(err);
        scene.voiceStatus = 'failed';
        scene.voiceError = classified.message;
        anyVoiceFailed = true;
        upsertAutoProject(project);
      }
    }

    if (anyVoiceFailed) {
      updateStage(
        project,
        'generating_voiceover',
        'failed',
        'Voice-over synthesis failed on one or more scenes. Check Gemini TTS key/quota and retry failed scenes.'
      );
      project.overallStatus = 'failed';
      project.errorMessage = 'Voice-over generation failed on one or more scenes.';
      upsertAutoProject(project);
      return;
    }
    updateStage(project, 'generating_voiceover', 'completed', 'All scene narrations synthesized.');

    // Stage 6: Creating Background Music
    updateStage(project, 'creating_music', 'active', 'Preparing licensed background music score…');
    if (project.musicStatus === 'uploaded' && project.musicAudioUrl) {
      updateStage(project, 'creating_music', 'completed', 'Using uploaded background music track.');
    } else if (project.config.musicMood === 'Custom Upload') {
      updateStage(project, 'creating_music', 'skipped', 'No custom audio uploaded; proceeding with narration only.');
    } else {
      try {
        await generateProjectBackgroundMusic(project);
        updateStage(project, 'creating_music', 'completed', 'Background music score ready.');
      } catch (err) {
        const classified = classifyGeminiError(err);
        project.musicStatus = 'failed';
        project.musicError = classified.message;
        updateStage(
          project,
          'creating_music',
          'failed',
          `Background music generation failed: ${classified.message}`
        );
        project.overallStatus = 'failed';
        project.errorMessage = classified.message;
        upsertAutoProject(project);
        return;
      }
    }

    // Stages 7, 8, 9: FFmpeg Assembly, Subtitles, Final Render
    await executeFinalAssemblyStages(project);
  } catch (err) {
    if (err instanceof Error && err.message === 'CANCELLED_BY_USER') {
      project.overallStatus = 'cancelled';
      project.statusMessage = 'Production cancelled by user.';
      upsertAutoProject(project);
    } else {
      const classified = classifyGeminiError(err);
      project.overallStatus = 'failed';
      project.errorMessage = classified.message;
      updateStage(project, project.currentStage, 'failed', classified.message);
    }
  } finally {
    runningProjects.delete(projectId);
    cancelRequestedProjects.delete(projectId);
  }
}

export async function executeFinalAssemblyStages(
  project: AutoProductionProject
): Promise<AutoProductionProject> {
  updateStage(project, 'editing_video', 'active', 'Combining scenes, transitions, and audio levels with FFmpeg…');
  updateStage(
    project,
    'adding_subtitles',
    project.config.subtitleSettings.enabled ? 'active' : 'skipped',
    project.config.subtitleSettings.enabled
      ? 'Building and burning subtitles…'
      : 'Subtitles disabled; exporting SRT transcript…'
  );
  updateStage(project, 'rendering_final', 'active', 'Rendering final downloadable MP4…');

  const assembled = await assembleFinalProjectVideo(project);

  project.stageStates.editing_video = 'completed';
  project.stageStates.adding_subtitles = project.config.subtitleSettings.enabled
    ? 'completed'
    : 'skipped';
  project.stageStates.rendering_final = 'completed';
  project.finalVideoUrl = assembled.finalVideoUrl;
  project.finalDownloadUrl = assembled.finalDownloadUrl;
  project.narrationMixUrl = assembled.narrationMixUrl;
  project.subtitlesSrtUrl = assembled.subtitlesSrtUrl;
  project.overallStatus = 'completed';
  updateStage(
    project,
    'completed',
    'completed',
    assembled.renderedResolutionNote || 'Final production MP4 ready for playback and download.'
  );
  return project;
}

export async function regenerateSingleSceneMedia(
  projectId: string,
  sceneId: string,
  target: 'visual' | 'voice' | 'both'
): Promise<AutoProductionProject> {
  const project = getAutoProjectById(projectId);
  if (!project) {
    throw new Error('Project not found.');
  }
  const scene = project.scenes.find((s) => s.id === sceneId);
  if (!scene) {
    throw new Error('Scene not found.');
  }

  if (target === 'visual' || target === 'both') {
    scene.visualStatus = 'generating';
    scene.visualError = undefined;
    // Reset cached reference image so edited imagePrompt generates a fresh keyframe
    scene.referenceImageUrl = undefined;
    upsertAutoProject(project);
    try {
      const videoUrl = await generateSceneVideoClip(project, scene);
      scene.sceneVideoUrl = videoUrl;
      scene.visualStatus = 'completed';
    } catch (err) {
      const classified = classifyGeminiError(err);
      scene.visualStatus = 'failed';
      scene.visualError = classified.message;
      upsertAutoProject(project);
      throw Object.assign(new Error(classified.message), {
        statusCode: classified.statusCode,
        code: classified.code,
      });
    }
  }

  if (target === 'voice' || target === 'both') {
    scene.voiceStatus = 'generating';
    scene.voiceError = undefined;
    upsertAutoProject(project);
    try {
      const { audioUrl, durationSec } = await generateSceneVoiceAudio(project, scene);
      scene.voiceAudioUrl = audioUrl;
      scene.voiceDurationSec = durationSec;
      scene.voiceStatus = 'completed';
    } catch (err) {
      const classified = classifyGeminiError(err);
      scene.voiceStatus = 'failed';
      scene.voiceError = classified.message;
      upsertAutoProject(project);
      throw Object.assign(new Error(classified.message), {
        statusCode: classified.statusCode,
        code: classified.code,
      });
    }
  }

  const allVisualOk = project.scenes.every((s) => s.visualStatus === 'completed');
  const allVoiceOk = project.scenes.every((s) => s.voiceStatus === 'completed');
  if (allVisualOk) project.stageStates.generating_visuals = 'completed';
  if (allVoiceOk) project.stageStates.generating_voiceover = 'completed';
  project.updatedAt = new Date().toISOString();
  upsertAutoProject(project);
  return project;
}
