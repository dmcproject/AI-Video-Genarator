import type {
  AspectRatioOption,
  GenerationMode,
  ProviderId,
  VideoDurationOption,
  VideoQualityOption,
  VideoResolutionOption,
} from '../../src/shared/types.ts';

export interface ProviderGenerateRequest {
  jobId: string;
  modelId: string;
  prompt: string;
  negativePrompt?: string;
  aspectRatio: AspectRatioOption;
  resolution: VideoResolutionOption;
  quality: VideoQualityOption;
  duration: VideoDurationOption;
}

export interface ProviderImageToVideoRequest extends ProviderGenerateRequest {
  imageBase64: string;
  imageMimeType: string;
}

export interface ProviderExecutionResult {
  videoBuffer: Buffer;
  mimeType: string;
  externalJobId?: string;
}

export interface ProviderStartHandle {
  mode: 'immediate' | 'async';
  immediateResult?: ProviderExecutionResult;
  externalJobId?: string;
  supportsCancel: boolean;
}

export interface ProviderPollResult {
  status: 'processing' | 'completed' | 'failed' | 'cancelled';
  progress?: number;
  statusMessage?: string;
  result?: ProviderExecutionResult;
  errorMessage?: string;
}

export interface VideoProviderAdapter {
  readonly providerId: ProviderId;
  readonly providerName: string;
  isConfigured(): boolean;
  generateVideo(req: ProviderGenerateRequest): Promise<ProviderStartHandle>;
  generateVideoFromImage(req: ProviderImageToVideoRequest): Promise<ProviderStartHandle>;
  checkStatus(externalJobId: string, modelId: string): Promise<ProviderPollResult>;
  cancelJob?(externalJobId: string, modelId: string): Promise<boolean>;
}

export function assertSafeRemoteVideoUrl(rawUrl: string): URL {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== 'https:') {
    throw new Error('Remote video URL must use HTTPS.');
  }
  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '::1' ||
    host.startsWith('10.') ||
    host.startsWith('192.168.') ||
    host.startsWith('169.254.') ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host)
  ) {
    throw new Error(`Blocked unsafe remote video host: ${host}`);
  }
  return parsed;
}

export async function downloadRemoteVideoBuffer(
  rawUrl: string,
  headers?: Record<string, string>
): Promise<{ buffer: Buffer; mimeType: string }> {
  const safeUrl = assertSafeRemoteVideoUrl(rawUrl);
  const res = await fetch(safeUrl, { headers });
  if (!res.ok) {
    throw new Error(`Failed to download generated video (HTTP ${res.status})`);
  }
  const buffer = Buffer.from(await res.arrayBuffer());
  if (buffer.byteLength === 0) {
    throw new Error('Downloaded video file was empty.');
  }
  const mimeType = res.headers.get('content-type') || 'video/mp4';
  return { buffer, mimeType };
}

export type AdapterMode = GenerationMode;
