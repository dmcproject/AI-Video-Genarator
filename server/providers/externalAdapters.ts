import crypto from 'crypto';
import { resolveProviderCredentials } from '../vault.ts';
import {
  downloadRemoteVideoBuffer,
  type ProviderGenerateRequest,
  type ProviderImageToVideoRequest,
  type ProviderPollResult,
  type ProviderStartHandle,
  type VideoProviderAdapter,
} from './types.ts';

function createKlingJwt(accessKey: string, secretKey: string): string {
  const now = Math.floor(Date.now() / 1000);
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(
    JSON.stringify({ iss: accessKey, exp: now + 1800, nbf: now - 5 })
  ).toString('base64url');
  const signature = crypto
    .createHmac('sha256', secretKey)
    .update(`${header}.${payload}`)
    .digest('base64url');
  return `${header}.${payload}.${signature}`;
}

export class KlingAdapter implements VideoProviderAdapter {
  readonly providerId = 'kling' as const;
  readonly providerName = 'Kling AI';

  private getBaseUrl(): string {
    return (process.env.KLING_API_BASE_URL ?? 'https://api-singapore.klingai.com').replace(
      /\/+$/,
      ''
    );
  }

  private getToken(): string | null {
    const creds = resolveProviderCredentials('kling');
    const ak = creds.fields.accessKey?.trim();
    const sk = creds.fields.secretKey?.trim();
    if (!ak) return null;
    if (ak.split('.').length === 3) {
      return ak;
    }
    if (!sk) return null;
    return createKlingJwt(ak, sk);
  }

  isConfigured(): boolean {
    return Boolean(this.getToken());
  }

  async generateVideo(req: ProviderGenerateRequest): Promise<ProviderStartHandle> {
    const token = this.getToken();
    if (!token) throw new Error('Kling AI API credentials are not configured.');

    const res = await fetch(`${this.getBaseUrl()}/v1/videos/text2video`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model_name: req.modelId,
        prompt: req.prompt,
        negative_prompt: req.negativePrompt || undefined,
        aspect_ratio: req.aspectRatio,
        duration: req.duration.replace('s', ''),
        mode: req.quality === 'Standard' ? 'std' : 'pro',
      }),
    });

    const data = (await res.json()) as {
      code?: number;
      message?: string;
      data?: { task_id?: string };
    };
    if (!res.ok || !data.data?.task_id) {
      throw new Error(data.message || `Kling AI error (HTTP ${res.status})`);
    }
    return { mode: 'async', externalJobId: `t2v:${data.data.task_id}`, supportsCancel: false };
  }

  async generateVideoFromImage(req: ProviderImageToVideoRequest): Promise<ProviderStartHandle> {
    const token = this.getToken();
    if (!token) throw new Error('Kling AI API credentials are not configured.');

    const res = await fetch(`${this.getBaseUrl()}/v1/videos/image2video`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model_name: req.modelId,
        image: req.imageBase64,
        prompt: req.prompt,
        negative_prompt: req.negativePrompt || undefined,
        duration: req.duration.replace('s', ''),
        mode: req.quality === 'Standard' ? 'std' : 'pro',
      }),
    });

    const data = (await res.json()) as {
      message?: string;
      data?: { task_id?: string };
    };
    if (!res.ok || !data.data?.task_id) {
      throw new Error(data.message || `Kling AI error (HTTP ${res.status})`);
    }
    return { mode: 'async', externalJobId: `i2v:${data.data.task_id}`, supportsCancel: false };
  }

  async checkStatus(externalJobId: string): Promise<ProviderPollResult> {
    const token = this.getToken();
    if (!token) throw new Error('Kling AI API credentials are not configured.');
    const [kind, taskId] = externalJobId.split(':');
    const endpoint = kind === 'i2v' ? 'image2video' : 'text2video';

    const res = await fetch(`${this.getBaseUrl()}/v1/videos/${endpoint}/${taskId}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = (await res.json()) as {
      message?: string;
      data?: {
        task_status?: string;
        task_status_msg?: string;
        task_result?: { videos?: Array<{ url?: string }> };
      };
    };
    if (!res.ok) {
      return { status: 'failed', errorMessage: data.message || `Kling status HTTP ${res.status}` };
    }
    const taskStatus = data.data?.task_status;
    if (taskStatus === 'succeed') {
      const videoUrl = data.data?.task_result?.videos?.[0]?.url;
      if (!videoUrl) return { status: 'failed', errorMessage: 'Kling returned no video URL.' };
      const { buffer, mimeType } = await downloadRemoteVideoBuffer(videoUrl);
      return { status: 'completed', progress: 100, result: { videoBuffer: buffer, mimeType } };
    }
    if (taskStatus === 'failed') {
      return {
        status: 'failed',
        errorMessage: data.data?.task_status_msg || 'Kling AI generation failed.',
      };
    }
    return {
      status: 'processing',
      progress: 45,
      statusMessage: 'Kling AI is synthesizing frames…',
    };
  }
}

export class RunwayAdapter implements VideoProviderAdapter {
  readonly providerId = 'runway' as const;
  readonly providerName = 'Runway';

  private getKey(): string | null {
    return resolveProviderCredentials('runway').fields.apiKey?.trim() || null;
  }

  isConfigured(): boolean {
    return Boolean(this.getKey());
  }

  private mapRatio(ratio: string): string {
    if (ratio === '9:16') return '720:1280';
    if (ratio === '1:1') return '960:960';
    return '1280:720';
  }

  async generateVideo(req: ProviderGenerateRequest): Promise<ProviderStartHandle> {
    const apiKey = this.getKey();
    if (!apiKey) throw new Error('Runway API key is not configured.');

    const res = await fetch('https://api.dev.runwayml.com/v1/text_to_video', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'X-Runway-Version': '2024-11-06',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: req.modelId,
        promptText: req.prompt,
        ratio: this.mapRatio(req.aspectRatio),
        duration: Number.parseInt(req.duration, 10) || 5,
      }),
    });

    const data = (await res.json()) as { id?: string; error?: string };
    if (!res.ok || !data.id) {
      throw new Error(data.error || `Runway API error (HTTP ${res.status})`);
    }
    return { mode: 'async', externalJobId: data.id, supportsCancel: true };
  }

  async generateVideoFromImage(req: ProviderImageToVideoRequest): Promise<ProviderStartHandle> {
    const apiKey = this.getKey();
    if (!apiKey) throw new Error('Runway API key is not configured.');

    const res = await fetch('https://api.dev.runwayml.com/v1/image_to_video', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'X-Runway-Version': '2024-11-06',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: req.modelId,
        promptImage: `data:${req.imageMimeType};base64,${req.imageBase64}`,
        promptText: req.prompt,
        ratio: this.mapRatio(req.aspectRatio),
        duration: Number.parseInt(req.duration, 10) || 5,
      }),
    });

    const data = (await res.json()) as { id?: string; error?: string };
    if (!res.ok || !data.id) {
      throw new Error(data.error || `Runway API error (HTTP ${res.status})`);
    }
    return { mode: 'async', externalJobId: data.id, supportsCancel: true };
  }

  async checkStatus(externalJobId: string): Promise<ProviderPollResult> {
    const apiKey = this.getKey();
    if (!apiKey) throw new Error('Runway API key is not configured.');

    const res = await fetch(`https://api.dev.runwayml.com/v1/tasks/${externalJobId}`, {
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'X-Runway-Version': '2024-11-06',
      },
    });
    const data = (await res.json()) as {
      status?: string;
      progress?: number;
      failure?: string;
      output?: string[];
    };
    if (!res.ok) {
      return { status: 'failed', errorMessage: `Runway task poll failed (HTTP ${res.status})` };
    }
    if (data.status === 'SUCCEEDED') {
      const url = data.output?.[0];
      if (!url) return { status: 'failed', errorMessage: 'Runway returned no output video.' };
      const { buffer, mimeType } = await downloadRemoteVideoBuffer(url);
      return { status: 'completed', progress: 100, result: { videoBuffer: buffer, mimeType } };
    }
    if (data.status === 'FAILED' || data.status === 'CANCELLED') {
      return {
        status: data.status === 'CANCELLED' ? 'cancelled' : 'failed',
        errorMessage: data.failure || 'Runway generation failed.',
      };
    }
    return {
      status: 'processing',
      progress: typeof data.progress === 'number' ? Math.round(data.progress * 100) : 40,
      statusMessage: 'Runway Gen-4 is rendering your clip…',
    };
  }

  async cancelJob(externalJobId: string): Promise<boolean> {
    const apiKey = this.getKey();
    if (!apiKey) return false;
    const res = await fetch(`https://api.dev.runwayml.com/v1/tasks/${externalJobId}`, {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'X-Runway-Version': '2024-11-06',
      },
    });
    return res.ok;
  }
}

export class LumaAdapter implements VideoProviderAdapter {
  readonly providerId = 'luma' as const;
  readonly providerName = 'Luma AI';

  private getKey(): string | null {
    return resolveProviderCredentials('luma').fields.apiKey?.trim() || null;
  }

  isConfigured(): boolean {
    return Boolean(this.getKey());
  }

  async generateVideo(req: ProviderGenerateRequest): Promise<ProviderStartHandle> {
    const apiKey = this.getKey();
    if (!apiKey) throw new Error('Luma AI API key is not configured.');

    const res = await fetch('https://api.lumalabs.ai/dream-machine/v1/generations', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: req.modelId,
        prompt: req.prompt,
        aspect_ratio: req.aspectRatio,
        resolution: req.resolution,
        duration: req.duration,
      }),
    });
    const data = (await res.json()) as { id?: string; detail?: string };
    if (!res.ok || !data.id) {
      throw new Error(data.detail || `Luma API error (HTTP ${res.status})`);
    }
    return { mode: 'async', externalJobId: data.id, supportsCancel: true };
  }

  async generateVideoFromImage(req: ProviderImageToVideoRequest): Promise<ProviderStartHandle> {
    const apiKey = this.getKey();
    if (!apiKey) throw new Error('Luma AI API key is not configured.');

    const res = await fetch('https://api.lumalabs.ai/dream-machine/v1/generations', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: req.modelId,
        prompt: req.prompt,
        aspect_ratio: req.aspectRatio,
        resolution: req.resolution,
        duration: req.duration,
        keyframes: {
          frame0: {
            type: 'image',
            url: `data:${req.imageMimeType};base64,${req.imageBase64}`,
          },
        },
      }),
    });
    const data = (await res.json()) as { id?: string; detail?: string };
    if (!res.ok || !data.id) {
      throw new Error(data.detail || `Luma API error (HTTP ${res.status})`);
    }
    return { mode: 'async', externalJobId: data.id, supportsCancel: true };
  }

  async checkStatus(externalJobId: string): Promise<ProviderPollResult> {
    const apiKey = this.getKey();
    if (!apiKey) throw new Error('Luma AI API key is not configured.');

    const res = await fetch(`https://api.lumalabs.ai/dream-machine/v1/generations/${externalJobId}`, {
      headers: { Authorization: `Bearer ${apiKey}` },
    });
    const data = (await res.json()) as {
      state?: string;
      failure_reason?: string;
      assets?: { video?: string };
    };
    if (!res.ok) {
      return { status: 'failed', errorMessage: `Luma status failed (HTTP ${res.status})` };
    }
    if (data.state === 'completed') {
      const url = data.assets?.video;
      if (!url) return { status: 'failed', errorMessage: 'Luma returned no video asset.' };
      const { buffer, mimeType } = await downloadRemoteVideoBuffer(url);
      return { status: 'completed', progress: 100, result: { videoBuffer: buffer, mimeType } };
    }
    if (data.state === 'failed') {
      return { status: 'failed', errorMessage: data.failure_reason || 'Luma generation failed.' };
    }
    return {
      status: 'processing',
      progress: 48,
      statusMessage: 'Luma Dream Machine is rendering keyframes…',
    };
  }

  async cancelJob(externalJobId: string): Promise<boolean> {
    const apiKey = this.getKey();
    if (!apiKey) return false;
    const res = await fetch(
      `https://api.lumalabs.ai/dream-machine/v1/generations/${externalJobId}`,
      {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${apiKey}` },
      }
    );
    return res.ok;
  }
}

export class PikaAdapter implements VideoProviderAdapter {
  readonly providerId = 'pika' as const;
  readonly providerName = 'Pika';

  private getKey(): string | null {
    return resolveProviderCredentials('pika').fields.apiKey?.trim() || null;
  }

  isConfigured(): boolean {
    return Boolean(this.getKey());
  }

  async generateVideo(req: ProviderGenerateRequest): Promise<ProviderStartHandle> {
    const apiKey = this.getKey();
    if (!apiKey) throw new Error('Pika API key is not configured.');

    const res = await fetch('https://api.pika.art/v1/generate', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: req.modelId,
        prompt: req.prompt,
        negativePrompt: req.negativePrompt || undefined,
        aspectRatio: req.aspectRatio,
        duration: Number.parseInt(req.duration, 10) || 5,
      }),
    });
    const data = (await res.json()) as { id?: string; message?: string };
    if (!res.ok || !data.id) {
      throw new Error(data.message || `Pika API error (HTTP ${res.status})`);
    }
    return { mode: 'async', externalJobId: data.id, supportsCancel: false };
  }

  async generateVideoFromImage(req: ProviderImageToVideoRequest): Promise<ProviderStartHandle> {
    const apiKey = this.getKey();
    if (!apiKey) throw new Error('Pika API key is not configured.');

    const res = await fetch('https://api.pika.art/v1/generate', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: req.modelId,
        prompt: req.prompt,
        image: `data:${req.imageMimeType};base64,${req.imageBase64}`,
        aspectRatio: req.aspectRatio,
        duration: Number.parseInt(req.duration, 10) || 5,
      }),
    });
    const data = (await res.json()) as { id?: string; message?: string };
    if (!res.ok || !data.id) {
      throw new Error(data.message || `Pika API error (HTTP ${res.status})`);
    }
    return { mode: 'async', externalJobId: data.id, supportsCancel: false };
  }

  async checkStatus(externalJobId: string): Promise<ProviderPollResult> {
    const apiKey = this.getKey();
    if (!apiKey) throw new Error('Pika API key is not configured.');

    const res = await fetch(`https://api.pika.art/v1/jobs/${externalJobId}`, {
      headers: { Authorization: `Bearer ${apiKey}` },
    });
    const data = (await res.json()) as {
      status?: string;
      videoUrl?: string;
      error?: string;
    };
    if (!res.ok) {
      return { status: 'failed', errorMessage: `Pika poll failed (HTTP ${res.status})` };
    }
    if (data.status === 'finished' && data.videoUrl) {
      const { buffer, mimeType } = await downloadRemoteVideoBuffer(data.videoUrl);
      return { status: 'completed', progress: 100, result: { videoBuffer: buffer, mimeType } };
    }
    if (data.status === 'failed') {
      return { status: 'failed', errorMessage: data.error || 'Pika generation failed.' };
    }
    return { status: 'processing', progress: 45, statusMessage: 'Pika is generating frames…' };
  }
}

export class HuggingFaceAdapter implements VideoProviderAdapter {
  readonly providerId = 'huggingface' as const;
  readonly providerName = 'Hugging Face';

  private getKey(): string | null {
    return resolveProviderCredentials('huggingface').fields.apiKey?.trim() || null;
  }

  isConfigured(): boolean {
    return Boolean(this.getKey());
  }

  async generateVideo(req: ProviderGenerateRequest): Promise<ProviderStartHandle> {
    const token = this.getKey();
    if (!token) throw new Error('Hugging Face access token is not configured.');

    const endpoint = `https://router.huggingface.co/hf-inference/models/${req.modelId}`;
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        Accept: 'video/mp4',
      },
      body: JSON.stringify({
        inputs: req.prompt,
        parameters: {
          negative_prompt: req.negativePrompt || undefined,
          num_inference_steps: req.quality === 'Ultra' ? 40 : req.quality === 'High' ? 30 : 20,
        },
      }),
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(
        `Hugging Face Inference error (HTTP ${res.status}): ${errText.slice(0, 220)}`
      );
    }

    const buffer = Buffer.from(await res.arrayBuffer());
    if (buffer.byteLength === 0) {
      throw new Error('Hugging Face Inference returned an empty video response.');
    }

    return {
      mode: 'immediate',
      immediateResult: {
        videoBuffer: buffer,
        mimeType: res.headers.get('content-type') || 'video/mp4',
      },
      supportsCancel: false,
    };
  }

  async generateVideoFromImage(): Promise<ProviderStartHandle> {
    throw new Error(
      'The configured Hugging Face video model only supports Text-to-Video mode.'
    );
  }

  async checkStatus(): Promise<ProviderPollResult> {
    return { status: 'completed', progress: 100 };
  }
}
