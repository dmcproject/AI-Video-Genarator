import { getActiveGeminiApiKey, getMediaBetaAiClient } from '../gemini.ts';
import { resolveProviderCredentials } from '../vault.ts';
import {
  downloadRemoteVideoBuffer,
  type ProviderGenerateRequest,
  type ProviderImageToVideoRequest,
  type ProviderPollResult,
  type ProviderStartHandle,
  type VideoProviderAdapter,
} from './types.ts';

export class GoogleVeoAdapter implements VideoProviderAdapter {
  readonly providerId = 'google-veo' as const;
  readonly providerName = 'Google Veo';

  isConfigured(): boolean {
    const veo = resolveProviderCredentials('google-veo');
    if (veo.source !== 'none') return true;
    const gemini = resolveProviderCredentials('gemini');
    return gemini.source !== 'none';
  }

  async generateVideo(req: ProviderGenerateRequest): Promise<ProviderStartHandle> {
    const mediaBetaAi = getMediaBetaAiClient(true);
    const fullPrompt = req.negativePrompt?.trim()
      ? `${req.prompt}\n\nAvoid: ${req.negativePrompt.trim()}`
      : req.prompt;

    const interaction = await mediaBetaAi.interactions.create(
      {
        model: req.modelId,
        input: fullPrompt,
        background: false,
        store: true,
        stream: false,
        response_format: {
          type: 'video',
          aspect_ratio: req.aspectRatio,
          duration: req.duration,
          resolution: req.resolution,
        },
      },
      { timeout: 300_000 }
    );

    const result = await this.extractVideoFromInteraction(interaction);
    return {
      mode: 'immediate',
      immediateResult: result,
      externalJobId: interaction.id,
      supportsCancel: false,
    };
  }

  async generateVideoFromImage(req: ProviderImageToVideoRequest): Promise<ProviderStartHandle> {
    const mediaBetaAi = getMediaBetaAiClient(true);
    const fullPrompt = req.negativePrompt?.trim()
      ? `${req.prompt}\n\nAvoid: ${req.negativePrompt.trim()}`
      : req.prompt;

    const interaction = await mediaBetaAi.interactions.create(
      {
        model: req.modelId,
        input: [
          {
            type: 'image',
            mime_type: req.imageMimeType,
            data: req.imageBase64,
          },
          {
            type: 'text',
            text: fullPrompt,
          },
        ],
        background: false,
        store: true,
        stream: false,
        response_format: {
          type: 'video',
          aspect_ratio: req.aspectRatio,
          duration: req.duration,
          resolution: req.resolution,
        },
      },
      { timeout: 300_000 }
    );

    const result = await this.extractVideoFromInteraction(interaction);
    return {
      mode: 'immediate',
      immediateResult: result,
      externalJobId: interaction.id,
      supportsCancel: false,
    };
  }

  async checkStatus(_externalJobId: string): Promise<ProviderPollResult> {
    return { status: 'completed', progress: 100 };
  }

  private async extractVideoFromInteraction(interaction: {
    id?: string;
    status?: string;
    output_video?: { data?: string; uri?: string; mime_type?: string };
  }) {
    const videoPart = interaction.output_video;
    if (videoPart?.data) {
      const videoBuffer = Buffer.from(videoPart.data, 'base64');
      if (videoBuffer.byteLength === 0) {
        throw new Error('Generated video data was empty.');
      }
      return {
        videoBuffer,
        mimeType: videoPart.mime_type || 'video/mp4',
        externalJobId: interaction.id,
      };
    }

    if (videoPart?.uri) {
      const parsedUri = new URL(videoPart.uri);
      if (
        parsedUri.protocol !== 'https:' ||
        parsedUri.hostname !== 'generativelanguage.googleapis.com'
      ) {
        throw new Error(`Unexpected Google Veo video host: ${parsedUri.origin}`);
      }
      const { buffer, mimeType } = await downloadRemoteVideoBuffer(videoPart.uri, {
        'x-goog-api-key': getActiveGeminiApiKey(true),
      });
      return {
        videoBuffer: buffer,
        mimeType,
        externalJobId: interaction.id,
      };
    }

    throw new Error(
      `No video output returned by Google Veo (status: ${interaction.status ?? 'unknown'}).`
    );
  }
}
