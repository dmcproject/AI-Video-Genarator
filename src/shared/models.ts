import type { ProviderId, SecretProviderId, VideoModelSpec } from './types.ts';

export const PROMPT_ENHANCER_MODEL = 'gemini-4-hydrogen';
export const IMAGE_GENERATION_MODELS = [
  {
    id: 'gemini-3.1-flash-lite-image',
    name: 'Gemini 3.1 Flash Lite Image',
    pricingLabel: 'Paid Tier',
    description: 'Fast studio image generation and editing.',
  },
  {
    id: 'gemini-nano-banana-3',
    name: 'Gemini Nano Banana 3',
    pricingLabel: 'Paid Tier',
    description: 'High-fidelity 1K–4K image synthesis with search grounding.',
  },
] as const;

export const TTS_MODELS = [
  {
    id: 'gemini-3.8-flash-lite-tts',
    name: 'Gemini 3.8 Flash Lite TTS',
    description: 'Fast single-speaker narration across English, Tamil, and global languages.',
  },
  {
    id: 'gemini-3.8-flash-tts',
    name: 'Gemini 3.8 Flash TTS',
    description: 'Expressive voice design with style direction.',
  },
] as const;

export const MUSIC_MODELS = [
  {
    id: 'lyria-4',
    name: 'Google Lyria 4',
    pricingLabel: 'Paid Tier',
    description: 'Full-length instrumental and vocal background music generation.',
  },
  {
    id: 'lyria-3-clip-preview',
    name: 'Google Lyria 3 Clip',
    pricingLabel: 'Paid Tier',
    description: '30-second musical loops and cinematic score beds.',
  },
] as const;

export const VIDEO_MODELS: VideoModelSpec[] = [
  {
    id: 'gemini-omni-1.2-flash',
    providerId: 'google-veo',
    providerName: 'Google Veo',
    name: 'Veo / Gemini Omni 1.2 Flash',
    shortLabel: 'Veo Omni 1.2',
    description:
      'Unified multimodal video generation with synchronized audio, 3s–15s clips, and up to 4K resolution.',
    pricingTier: 'paid',
    pricingLabel: 'Paid Tier (Gemini API Billing)',
    estimatedCostPerVideoUsd: null,
    supportedModes: ['text-to-video', 'image-to-video'],
    supportedAspectRatios: ['16:9', '9:16'],
    supportedResolutions: ['360p', '720p', '1080p', '4k'],
    defaultResolution: '720p',
    supportedDurations: ['3s', '5s', '8s', '10s', '12s', '15s'],
    defaultDuration: '10s',
    supportedQualities: ['Standard', 'High', 'Ultra'],
    supportsNegativePrompt: false,
    imageRequirementsNote: 'JPG, PNG, or WEBP up to 10 MB; recommended 16:9 or 9:16 framing.',
  },
  {
    id: 'kling-v2-master',
    providerId: 'kling',
    providerName: 'Kling AI',
    name: 'Kling v2 Master',
    shortLabel: 'Kling v2',
    description: 'High-motion cinematic video generation with negative prompt support.',
    pricingTier: 'paid',
    pricingLabel: 'Paid API Credits',
    estimatedCostPerVideoUsd: 0.35,
    supportedModes: ['text-to-video', 'image-to-video'],
    supportedAspectRatios: ['16:9', '9:16', '1:1'],
    supportedResolutions: ['720p', '1080p'],
    defaultResolution: '720p',
    supportedDurations: ['5s', '10s'],
    defaultDuration: '5s',
    supportedQualities: ['Standard', 'High'],
    supportsNegativePrompt: true,
    imageRequirementsNote: 'JPG or PNG image (min 300px, max 10 MB).',
  },
  {
    id: 'gen4_turbo',
    providerId: 'runway',
    providerName: 'Runway',
    name: 'Runway Gen-4 Turbo',
    shortLabel: 'Gen-4 Turbo',
    description: 'Fast commercial image-to-video and cinematic motion synthesis.',
    pricingTier: 'paid',
    pricingLabel: 'Paid ($0.05/sec est.)',
    estimatedCostPerVideoUsd: 0.25,
    supportedModes: ['image-to-video', 'text-to-video'],
    supportedAspectRatios: ['16:9', '9:16', '1:1'],
    supportedResolutions: ['720p', '1080p'],
    defaultResolution: '720p',
    supportedDurations: ['5s', '10s'],
    defaultDuration: '5s',
    supportedQualities: ['Standard', 'High'],
    supportsNegativePrompt: false,
    imageRequirementsNote: 'Reference image required for Gen-4 Turbo image-to-video mode (max 10 MB).',
  },
  {
    id: 'ray-2',
    providerId: 'luma',
    providerName: 'Luma AI',
    name: 'Luma Dream Machine Ray 2',
    shortLabel: 'Luma Ray 2',
    description: 'Smooth realistic motion and keyframe animation via Dream Machine API.',
    pricingTier: 'paid',
    pricingLabel: 'Paid API Credits',
    estimatedCostPerVideoUsd: 0.3,
    supportedModes: ['text-to-video', 'image-to-video'],
    supportedAspectRatios: ['16:9', '9:16', '1:1'],
    supportedResolutions: ['540p', '720p', '1080p'],
    defaultResolution: '720p',
    supportedDurations: ['5s', '9s' as never].filter((d) => d === '5s') as VideoModelSpec['supportedDurations'],
    defaultDuration: '5s',
    supportedQualities: ['Standard', 'High', 'Ultra'],
    supportsNegativePrompt: false,
    imageRequirementsNote: 'Supports JPG/PNG/WEBP keyframes hosted or uploaded via reference.',
  },
  {
    id: 'pika-2.2',
    providerId: 'pika',
    providerName: 'Pika',
    name: 'Pika 2.2',
    shortLabel: 'Pika 2.2',
    description: 'Stylized creative video effects and animated clips.',
    pricingTier: 'paid',
    pricingLabel: 'Paid API Credits',
    estimatedCostPerVideoUsd: 0.25,
    supportedModes: ['text-to-video', 'image-to-video'],
    supportedAspectRatios: ['16:9', '9:16', '1:1'],
    supportedResolutions: ['720p', '1080p'],
    defaultResolution: '720p',
    supportedDurations: ['5s', '10s'],
    defaultDuration: '5s',
    supportedQualities: ['Standard', 'High'],
    supportsNegativePrompt: true,
    imageRequirementsNote: 'JPG, PNG, or WEBP up to 10 MB.',
  },
  {
    id: 'Wan-AI/Wan2.1-T2V-1.3B-Diffusers',
    providerId: 'huggingface',
    providerName: 'Hugging Face',
    name: 'Wan 2.1 T2V 1.3B (HF Inference)',
    shortLabel: 'Wan 2.1 (HF)',
    description: 'Open-weights diffusion video model via Hugging Face Inference API.',
    pricingTier: 'free-tier-limited',
    pricingLabel: 'Free Tier (Rate-Limited) / Paid Inference',
    estimatedCostPerVideoUsd: 0,
    supportedModes: ['text-to-video'],
    supportedAspectRatios: ['16:9'],
    supportedResolutions: ['360p', '540p'],
    defaultResolution: '540p',
    supportedDurations: ['3s', '5s'],
    defaultDuration: '5s',
    supportedQualities: ['Standard', 'High'],
    supportsNegativePrompt: true,
    imageRequirementsNote: 'Text-to-video model on Hugging Face Inference API.',
  },
];

export const PROVIDER_CATALOG: Array<{
  providerId: ProviderId;
  providerName: string;
  pricingTier: 'paid' | 'free-tier-limited';
  pricingLabel: string;
}> = [
  {
    providerId: 'google-veo',
    providerName: 'Google Veo',
    pricingTier: 'paid',
    pricingLabel: 'Paid Tier (Gemini API Billing)',
  },
  {
    providerId: 'kling',
    providerName: 'Kling AI',
    pricingTier: 'paid',
    pricingLabel: 'Paid API Credits',
  },
  {
    providerId: 'runway',
    providerName: 'Runway',
    pricingTier: 'paid',
    pricingLabel: 'Paid ($0.05/sec est.)',
  },
  {
    providerId: 'luma',
    providerName: 'Luma AI',
    pricingTier: 'paid',
    pricingLabel: 'Paid API Credits',
  },
  {
    providerId: 'pika',
    providerName: 'Pika',
    pricingTier: 'paid',
    pricingLabel: 'Paid API Credits',
  },
  {
    providerId: 'huggingface',
    providerName: 'Hugging Face',
    pricingTier: 'free-tier-limited',
    pricingLabel: 'Free Tier (Rate-Limited) / Paid Inference',
  },
];

export const SECRET_PROVIDER_DEFINITIONS: Array<{
  providerId: SecretProviderId;
  label: string;
  fields: Array<{ key: string; label: string; placeholder: string; optional?: boolean }>;
}> = [
  {
    providerId: 'gemini',
    label: 'Gemini API Key (Prompt Enhancer, Image, Voice, Music)',
    fields: [{ key: 'apiKey', label: 'Gemini API Key', placeholder: 'AIza...' }],
  },
  {
    providerId: 'google-veo',
    label: 'Google Veo API (Billing-Enabled Gemini Key)',
    fields: [{ key: 'apiKey', label: 'Google Veo / Gemini Paid Key', placeholder: 'AIza...' }],
  },
  {
    providerId: 'kling',
    label: 'Kling AI API (Access Key + Secret Key)',
    fields: [
      {
        key: 'accessKey',
        label: 'Kling Access Key (or 3-part JWT Token)',
        placeholder: 'Paste Access Key from app.klingai.com/global/dev/api-key',
      },
      {
        key: 'secretKey',
        label: 'Kling Secret Key',
        placeholder: 'Paste Secret Key shown when creating the API Key',
        optional: true,
      },
    ],
  },
  {
    providerId: 'runway',
    label: 'Runway API',
    fields: [{ key: 'apiKey', label: 'Runway API Secret', placeholder: 'key_...' }],
  },
  {
    providerId: 'luma',
    label: 'Luma AI Dream Machine API',
    fields: [{ key: 'apiKey', label: 'Luma API Key', placeholder: 'luma-...' }],
  },
  {
    providerId: 'pika',
    label: 'Pika API',
    fields: [{ key: 'apiKey', label: 'Pika API Key', placeholder: 'pika_...' }],
  },
  {
    providerId: 'huggingface',
    label: 'Hugging Face Inference API',
    fields: [{ key: 'apiKey', label: 'Hugging Face Access Token', placeholder: 'hf_...' }],
  },
];

export function getVideoModelById(modelId?: string): VideoModelSpec {
  if (!modelId) return VIDEO_MODELS[0];
  return VIDEO_MODELS.find((m) => m.id === modelId) ?? VIDEO_MODELS[0];
}

export const AUTO_TOPIC_EXAMPLES: Array<{ label: string; topic: string; category: string }> = [
  {
    label: 'International Elders Day',
    topic: 'Honoring wisdom, love, and lifelong contributions on International Elders Day',
    category: 'Awareness',
  },
  {
    label: 'World Disability Day',
    topic: 'Building an inclusive, accessible world on World Disability Day',
    category: 'Awareness',
  },
  {
    label: 'School Annual Function',
    topic: 'Celebrating student talent, achievements, and bright futures at our School Annual Function',
    category: 'Celebration',
  },
  {
    label: 'Environmental Protection',
    topic: 'Protecting forests, oceans, and clean air for future generations',
    category: 'Awareness',
  },
  {
    label: 'Tourism in Sri Lanka',
    topic: 'Discovering misty tea hills, golden beaches, ancient heritage, and wildlife in Sri Lanka',
    category: 'Tourism',
  },
  {
    label: 'Educational Videos',
    topic: 'How renewable solar and wind energy powers sustainable cities',
    category: 'Education',
  },
  {
    label: 'Government Awareness',
    topic: 'Public health, road safety, and digital civic services awareness programme',
    category: 'Government',
  },
  {
    label: 'Birthday Greetings',
    topic: 'Warm celebratory birthday wishes filled with joy, memories, and bright blessings',
    category: 'Greeting',
  },
  {
    label: 'Wedding Anniversary',
    topic: 'Celebrating years of love, partnership, and cherished family memories',
    category: 'Celebration',
  },
  {
    label: 'Business Advertisement',
    topic: 'Modern eco-friendly smart home product launch commercial',
    category: 'Advertisement',
  },
  {
    label: 'Documentary Video',
    topic: 'The timeless craftsmanship of traditional handloom weavers',
    category: 'Documentary',
  },
];

export const AUTO_VOICES = [
  {
    id: 'ta-female',
    label: 'Tamil Female Voice',
    languageCode: 'ta-IN',
    geminiVoice: 'Kore',
    styleHint: 'Warm, expressive, clear Tamil narration',
  },
  {
    id: 'ta-male',
    label: 'Tamil Male Voice',
    languageCode: 'ta-IN',
    geminiVoice: 'Fenrir',
    styleHint: 'Confident, resonant Tamil documentary narration',
  },
  {
    id: 'en-female',
    label: 'English Female Voice',
    languageCode: 'en-US',
    geminiVoice: 'Zephyr',
    styleHint: 'Warm, articulate cinematic narration',
  },
  {
    id: 'en-male',
    label: 'English Male Voice',
    languageCode: 'en-US',
    geminiVoice: 'Charon',
    styleHint: 'Steady, authoritative documentary narrator',
  },
] as const;

export const AUTO_MUSIC_MOODS = [
  {
    id: 'Emotional',
    label: 'Emotional',
    prompt: 'Gentle emotional piano and warm solo cello underscore, heartfelt and cinematic, instrumental only, no vocals.',
    licenseNote: 'AI-synthesized royalty-free score (Lyria) for project production.',
  },
  {
    id: 'Inspirational',
    label: 'Inspirational',
    prompt: 'Uplifting inspirational orchestral strings, soft acoustic guitar, and hopeful building crescendo, instrumental only, no vocals.',
    licenseNote: 'AI-synthesized royalty-free score (Lyria) for project production.',
  },
  {
    id: 'Documentary',
    label: 'Documentary',
    prompt: 'Thoughtful ambient documentary score with subtle marimba, warm synth pads, and light acoustic percussion, instrumental only, no vocals.',
    licenseNote: 'AI-synthesized royalty-free score (Lyria) for project production.',
  },
  {
    id: 'Celebration',
    label: 'Celebration',
    prompt: 'Joyful festive acoustic melody with bright bells, warm percussion, and cheerful strings, instrumental only, no vocals.',
    licenseNote: 'AI-synthesized royalty-free score (Lyria) for project production.',
  },
  {
    id: 'Corporate',
    label: 'Corporate',
    prompt: 'Clean modern corporate background track with muted electric guitar harmonics, soft piano, and steady uplifting pulse, instrumental only, no vocals.',
    licenseNote: 'AI-synthesized royalty-free score (Lyria) for project production.',
  },
  {
    id: 'Educational',
    label: 'Educational',
    prompt: 'Curiosity-inspiring educational background track with light plucks, soft felt piano, and clear gentle rhythm, instrumental only, no vocals.',
    licenseNote: 'AI-synthesized royalty-free score (Lyria) for project production.',
  },
  {
    id: 'Cinematic',
    label: 'Cinematic',
    prompt: 'Grand wide-screen cinematic orchestral score with sweeping brass, lush strings, and deep atmospheric drums, instrumental only, no vocals.',
    licenseNote: 'AI-synthesized royalty-free score (Lyria) for project production.',
  },
  {
    id: 'Custom Upload',
    label: 'Custom Upload (Your Licensed Audio)',
    prompt: '',
    licenseNote: 'User-uploaded audio track (verify commercial/personal license).',
  },
] as const;

export const AUTO_STAGE_LABELS: Array<{
  id:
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
  label: string;
}> = [
  { id: 'understanding_topic', label: 'Understanding Topic' },
  { id: 'writing_story', label: 'Writing Story' },
  { id: 'creating_scene_prompts', label: 'Creating Scene Prompts' },
  { id: 'generating_visuals', label: 'Generating Visuals' },
  { id: 'generating_voiceover', label: 'Generating Voice Over' },
  { id: 'creating_music', label: 'Creating Background Music' },
  { id: 'editing_video', label: 'Editing Video' },
  { id: 'adding_subtitles', label: 'Adding Subtitles' },
  { id: 'rendering_final', label: 'Rendering Final Video' },
  { id: 'completed', label: 'Completed' },
];

