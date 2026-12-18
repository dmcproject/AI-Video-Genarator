import { execFile } from 'child_process';
import fs from 'fs';
import { promisify } from 'util';
import type {
  AspectRatioOption,
  AutoProductionProject,
  AutoScene,
  AutoTransitionType,
  SubtitleSettings,
} from '../src/shared/types.ts';
import {
  getProjectAssetPath,
  getProjectWorkPath,
} from './autoStorage.ts';

const execFileAsync = promisify(execFile);

export interface MediaProbeInfo {
  durationSec: number;
  width: number;
  height: number;
  hasAudio: boolean;
}

export async function probeMediaFile(filePath: string): Promise<MediaProbeInfo> {
  try {
    const { stdout } = await execFileAsync(
      'ffprobe',
      [
        '-v',
        'error',
        '-show_entries',
        'format=duration:stream=codec_type,width,height',
        '-of',
        'json',
        filePath,
      ],
      { timeout: 15_000 }
    );
    const parsed = JSON.parse(stdout) as {
      format?: { duration?: string };
      streams?: Array<{ codec_type?: string; width?: number; height?: number }>;
    };
    const durationSec = Math.max(0.2, Number.parseFloat(parsed.format?.duration ?? '0') || 0);
    const videoStream = parsed.streams?.find((s) => s.codec_type === 'video');
    const audioStream = parsed.streams?.find((s) => s.codec_type === 'audio');
    return {
      durationSec,
      width: videoStream?.width ?? 0,
      height: videoStream?.height ?? 0,
      hasAudio: Boolean(audioStream),
    };
  } catch {
    return { durationSec: 0, width: 0, height: 0, hasAudio: false };
  }
}

function getTargetDimensions(
  aspectRatio: AspectRatioOption,
  resolution: '720p' | '1080p' | '4k'
): { width: number; height: number } {
  if (aspectRatio === '9:16') {
    if (resolution === '4k') return { width: 2160, height: 3840 };
    if (resolution === '1080p') return { width: 1080, height: 1920 };
    return { width: 720, height: 1280 };
  }
  if (aspectRatio === '1:1') {
    if (resolution === '4k') return { width: 2160, height: 2160 };
    if (resolution === '1080p') return { width: 1080, height: 1080 };
    return { width: 720, height: 720 };
  }
  if (resolution === '4k') return { width: 3840, height: 2160 };
  if (resolution === '1080p') return { width: 1920, height: 1080 };
  return { width: 1280, height: 720 };
}

function mapXfadeTransition(t: AutoTransitionType): string {
  switch (t) {
    case 'fadeblack':
      return 'fadeblack';
    case 'slideleft':
      return 'slideleft';
    case 'wipeleft':
      return 'wipeleft';
    case 'crossfade':
    case 'none':
    default:
      return 'fade';
  }
}

function formatSrtTimestamp(seconds: number): string {
  const safe = Math.max(0, seconds);
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = Math.floor(safe % 60);
  const ms = Math.round((safe - Math.floor(safe)) * 1000);
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(
    secs
  ).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}

function formatAssTimestamp(seconds: number): string {
  const safe = Math.max(0, seconds);
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = Math.floor(safe % 60);
  const cs = Math.round((safe - Math.floor(safe)) * 100);
  return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(
    Math.min(99, cs)
  ).padStart(2, '0')}`;
}

function buildSubtitleTextForScene(scene: AutoScene, settings: SubtitleSettings): string {
  if (settings.language === 'ta') {
    return (scene.narrationTamil || scene.narrationText).trim();
  }
  if (settings.language === 'dual') {
    const en = (scene.narrationEnglish || scene.narrationText).trim();
    const ta = (scene.narrationTamil || '').trim();
    if (ta && en && ta !== en) {
      return `${en}\n${ta}`;
    }
    return en || ta;
  }
  return (scene.narrationEnglish || scene.narrationText).trim();
}

function escapeAssText(text: string): string {
  return text.replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\N');
}

function splitCaptionChunks(text: string, maxChars = 72): string[] {
  const normalized = text.replace(/\s+/g, ' ').trim();
  if (normalized.length <= maxChars) return [normalized];
  const words = normalized.split(' ');
  const chunks: string[] = [];
  let current = '';
  for (const word of words) {
    if ((current + ' ' + word).trim().length > maxChars && current) {
      chunks.push(current.trim());
      current = word;
    } else {
      current = `${current} ${word}`.trim();
    }
  }
  if (current.trim()) chunks.push(current.trim());
  return chunks;
}

function resolveFontFileForTitle(text: string): string {
  const hasTamil = /[\u0B80-\u0BFF]/.test(text);
  if (hasTamil && fs.existsSync('/usr/share/fonts/truetype/noto/NotoSansTamil-Bold.ttf')) {
    return '/usr/share/fonts/truetype/noto/NotoSansTamil-Bold.ttf';
  }
  if (hasTamil && fs.existsSync('/usr/share/fonts/truetype/noto/NotoSansTamil-Regular.ttf')) {
    return '/usr/share/fonts/truetype/noto/NotoSansTamil-Regular.ttf';
  }
  if (fs.existsSync('/usr/share/fonts/truetype/noto/NotoSans-Bold.ttf')) {
    return '/usr/share/fonts/truetype/noto/NotoSans-Bold.ttf';
  }
  if (fs.existsSync('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf')) {
    return '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf';
  }
  return '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf';
}

function wrapTitleLines(text: string, maxChars = 34): string {
  const words = text.replace(/\s+/g, ' ').trim().split(' ');
  const lines: string[] = [];
  let current = '';
  for (const w of words) {
    if ((current + ' ' + w).trim().length > maxChars && current) {
      lines.push(current.trim());
      current = w;
    } else {
      current = `${current} ${w}`.trim();
    }
  }
  if (current.trim()) lines.push(current.trim());
  return lines.slice(0, 4).join('\n');
}

async function renderTitleSlate(params: {
  outputPath: string;
  textFilePath: string;
  titleText: string;
  subtitleText?: string;
  width: number;
  height: number;
  durationSec: number;
}): Promise<void> {
  const content = [wrapTitleLines(params.titleText, 32), params.subtitleText?.trim() ?? '']
    .filter(Boolean)
    .join('\n\n');
  fs.writeFileSync(params.textFilePath, content, 'utf-8');
  const fontFile = resolveFontFileForTitle(content);
  const fontSize = Math.max(28, Math.round(params.width / 26));

  await execFileAsync(
    'ffmpeg',
    [
      '-y',
      '-f',
      'lavfi',
      '-i',
      `color=c=#080D1B:s=${params.width}x${params.height}:d=${params.durationSec}:r=30`,
      '-vf',
      `drawtext=fontfile=${fontFile}:textfile=${params.textFilePath}:fontcolor=white:fontsize=${fontSize}:line_spacing=12:x=(w-text_w)/2:y=(h-text_h)/2,fade=t=in:st=0:d=0.4,fade=t=out:st=${Math.max(
        0.5,
        params.durationSec - 0.4
      )}:d=0.4,format=yuv420p`,
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-pix_fmt',
      'yuv420p',
      params.outputPath,
    ],
    { timeout: 60_000 }
  );
}

async function normalizeSceneClip(params: {
  inputVideoPath: string;
  outputClipPath: string;
  targetDurationSec: number;
  sourceDurationSec: number;
  width: number;
  height: number;
}): Promise<void> {
  const padNeeded = Math.max(0, params.targetDurationSec - params.sourceDurationSec + 0.5);
  const vfParts = [
    `scale=${params.width}:${params.height}:force_original_aspect_ratio=decrease`,
    `pad=${params.width}:${params.height}:(ow-iw)/2:(oh-ih)/2:color=black`,
    'setsar=1',
    'fps=30',
  ];
  if (padNeeded > 0.05) {
    vfParts.push(`tpad=stop_mode=clone:stop_duration=${padNeeded.toFixed(2)}`);
  }
  vfParts.push(`trim=duration=${params.targetDurationSec.toFixed(2)}`);
  vfParts.push('setpts=PTS-STARTPTS');
  vfParts.push('format=yuv420p');

  await execFileAsync(
    'ffmpeg',
    [
      '-y',
      '-i',
      params.inputVideoPath,
      '-an',
      '-vf',
      vfParts.join(','),
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-pix_fmt',
      'yuv420p',
      params.outputClipPath,
    ],
    { timeout: 120_000 }
  );
}

export async function assembleFinalProjectVideo(
  project: AutoProductionProject
): Promise<{
  finalVideoUrl: string;
  finalDownloadUrl: string;
  narrationMixUrl?: string;
  subtitlesSrtUrl?: string;
  renderedResolutionNote?: string;
}> {
  const completedScenes = project.scenes.filter(
    (s) => s.visualStatus === 'completed' && Boolean(s.sceneVideoUrl)
  );
  if (completedScenes.length === 0) {
    throw new Error('At least one completed scene video is required before final rendering.');
  }

  let { width, height } = getTargetDimensions(project.config.aspectRatio, project.config.resolution);
  let renderedResolutionNote: string | undefined;

  // Check if 4K source media & safe container budget justify 4K output
  if (project.config.resolution === '4k') {
    let anyHighRes = false;
    for (const s of completedScenes) {
      const fileName = s.sceneVideoUrl!.split('/').pop()!;
      const info = await probeMediaFile(getProjectAssetPath(project.id, fileName));
      if (info.width >= 2160 || info.height >= 2160) {
        anyHighRes = true;
      }
    }
    if (!anyHighRes) {
      const fallback = getTargetDimensions(project.config.aspectRatio, '1080p');
      width = fallback.width;
      height = fallback.height;
      renderedResolutionNote =
        'Source scene clips were 720p/1080p; rendered at 1080p Full HD to avoid blurry upscaling.';
    }
  }

  const clipPaths: string[] = [];
  const clipDurations: number[] = [];
  const clipTransitions: AutoTransitionType[] = [];

  // 1. Opening Title Slate
  const openingDuration = 2.5;
  const openingPath = getProjectWorkPath(project.id, '00_opening.mp4');
  const openingTextPath = getProjectWorkPath(project.id, '00_opening.txt');
  await renderTitleSlate({
    outputPath: openingPath,
    textFilePath: openingTextPath,
    titleText: project.title,
    subtitleText: project.config.category,
    width,
    height,
    durationSec: openingDuration,
  });
  clipPaths.push(openingPath);
  clipDurations.push(openingDuration);
  clipTransitions.push('crossfade');

  // 2. Normalize every completed scene clip & probe voice durations
  const sceneTimeline: Array<{
    scene: AutoScene;
    startOffsetSec: number;
    durationSec: number;
    voicePath?: string;
  }> = [];

  const transitionDuration = 0.5;
  let runningCursor = openingDuration - transitionDuration;

  for (let i = 0; i < completedScenes.length; i++) {
    const scene = completedScenes[i];
    const videoFilename = scene.sceneVideoUrl!.split('/').pop()!;
    const rawVideoPath = getProjectAssetPath(project.id, videoFilename);
    const videoInfo = await probeMediaFile(rawVideoPath);

    let voicePath: string | undefined;
    let voiceDurationSec = 0;
    if (scene.voiceStatus === 'completed' && scene.voiceAudioUrl) {
      const voiceFilename = scene.voiceAudioUrl.split('/').pop()!;
      const candidatePath = getProjectAssetPath(project.id, voiceFilename);
      if (fs.existsSync(candidatePath)) {
        voicePath = candidatePath;
        const vInfo = await probeMediaFile(candidatePath);
        voiceDurationSec = vInfo.durationSec;
      }
    }

    const effectiveDuration = Math.max(
      2.5,
      scene.durationSec || 5,
      voiceDurationSec > 0 ? Math.ceil((voiceDurationSec + 0.35) * 10) / 10 : 0
    );

    const normalizedPath = getProjectWorkPath(project.id, `scene_${i + 1}_norm.mp4`);
    await normalizeSceneClip({
      inputVideoPath: rawVideoPath,
      outputClipPath: normalizedPath,
      targetDurationSec: effectiveDuration,
      sourceDurationSec: videoInfo.durationSec || 4,
      width,
      height,
    });

    clipPaths.push(normalizedPath);
    clipDurations.push(effectiveDuration);
    clipTransitions.push(scene.transition || 'crossfade');

    sceneTimeline.push({
      scene,
      startOffsetSec: Math.max(0, runningCursor),
      durationSec: effectiveDuration,
      voicePath,
    });

    runningCursor += effectiveDuration - transitionDuration;
  }

  // 3. Closing Title Slate
  const closingDuration = 2.5;
  const closingPath = getProjectWorkPath(project.id, '99_closing.mp4');
  const closingTextPath = getProjectWorkPath(project.id, '99_closing.txt');
  await renderTitleSlate({
    outputPath: closingPath,
    textFilePath: closingTextPath,
    titleText: project.closingMessage || project.title,
    subtitleText: project.callToAction || '',
    width,
    height,
    durationSec: closingDuration,
  });
  clipPaths.push(closingPath);
  clipDurations.push(closingDuration);
  clipTransitions.push('none');

  // 4. Chain video clips with xfade transitions
  const stitchedVideoPath = getProjectWorkPath(project.id, 'stitched_video.mp4');
  const xfadeInputs: string[] = [];
  for (const p of clipPaths) {
    xfadeInputs.push('-i', p);
  }

  let totalVideoDuration = clipDurations[0];
  const filterSteps: string[] = [];
  let prevLabel = '[0:v]';

  for (let i = 1; i < clipPaths.length; i++) {
    const trans = clipTransitions[i - 1];
    const d = trans === 'none' ? 0.05 : transitionDuration;
    const offset = Math.max(0.1, totalVideoDuration - d);
    const outLabel = i === clipPaths.length - 1 ? '[vout]' : `[vx${i}]`;
    const xfadeName = mapXfadeTransition(trans);
    filterSteps.push(
      `${prevLabel}[${i}:v]xfade=transition=${xfadeName}:duration=${d.toFixed(
        2
      )}:offset=${offset.toFixed(2)}${outLabel}`
    );
    prevLabel = outLabel;
    totalVideoDuration = offset + clipDurations[i];
  }

  await execFileAsync(
    'ffmpeg',
    [
      '-y',
      ...xfadeInputs,
      '-filter_complex',
      filterSteps.join(';'),
      '-map',
      '[vout]',
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-pix_fmt',
      'yuv420p',
      stitchedVideoPath,
    ],
    { timeout: 180_000 }
  );

  // 5. Build combined Narration Mix WAV aligned to scene start offsets
  const voiceItems = sceneTimeline.filter((item) => Boolean(item.voicePath));
  let narrationMixAssetUrl: string | undefined;
  const narrationMixPath = getProjectAssetPath(project.id, 'narration_mix.wav');

  if (voiceItems.length > 0) {
    const voiceInputs: string[] = [
      '-f',
      'lavfi',
      '-t',
      totalVideoDuration.toFixed(2),
      '-i',
      'anullsrc=channel_layout=stereo:sample_rate=44100',
    ];
    const audioFilterLines: string[] = [];
    const mixLabels: string[] = ['[0:a]'];

    for (let i = 0; i < voiceItems.length; i++) {
      const item = voiceItems[i];
      voiceInputs.push('-i', item.voicePath!);
      const delayMs = Math.max(0, Math.round(item.startOffsetSec * 1000));
      const label = `[va${i}]`;
      audioFilterLines.push(
        `[${i + 1}:a]aresample=44100,aformat=channel_layouts=stereo,adelay=${delayMs}|${delayMs}${label}`
      );
      mixLabels.push(label);
    }

    audioFilterLines.push(
      `${mixLabels.join('')}amix=inputs=${mixLabels.length}:duration=first:normalize=0[narmix]`
    );

    await execFileAsync(
      'ffmpeg',
      [
        '-y',
        ...voiceInputs,
        '-filter_complex',
        audioFilterLines.join(';'),
        '-map',
        '[narmix]',
        '-c:a',
        'pcm_s16le',
        narrationMixPath,
      ],
      { timeout: 120_000 }
    );
    narrationMixAssetUrl = `/api/auto-projects/${project.id}/assets/narration_mix.wav`;
  }

  // 6. Generate SRT & styled ASS Subtitles
  const srtPath = getProjectAssetPath(project.id, 'subtitles.srt');
  const assPath = getProjectWorkPath(project.id, 'subtitles.ass');

  const srtBlocks: string[] = [];
  const assEvents: string[] = [];
  let cueIndex = 1;

  for (const item of sceneTimeline) {
    const fullText = buildSubtitleTextForScene(item.scene, project.config.subtitleSettings);
    if (!fullText) continue;

    if (project.config.subtitleSettings.language === 'dual') {
      const lines = fullText.split('\n');
      const startStr = formatSrtTimestamp(item.startOffsetSec);
      const endStr = formatSrtTimestamp(item.startOffsetSec + Math.max(1, item.durationSec - 0.3));
      srtBlocks.push(`${cueIndex++}\n${startStr} --> ${endStr}\n${fullText}\n`);
      assEvents.push(
        `Dialogue: 0,${formatAssTimestamp(item.startOffsetSec)},${formatAssTimestamp(
          item.startOffsetSec + Math.max(1, item.durationSec - 0.3)
        )},Default,,0,0,0,,${escapeAssText(lines.join('\n'))}`
      );
      continue;
    }

    const chunks = splitCaptionChunks(fullText, 64);
    const segDur = Math.max(1, (item.durationSec - 0.3) / chunks.length);
    for (let c = 0; c < chunks.length; c++) {
      const cStart = item.startOffsetSec + c * segDur;
      const cEnd = cStart + segDur;
      srtBlocks.push(
        `${cueIndex++}\n${formatSrtTimestamp(cStart)} --> ${formatSrtTimestamp(cEnd)}\n${
          chunks[c]
        }\n`
      );
      assEvents.push(
        `Dialogue: 0,${formatAssTimestamp(cStart)},${formatAssTimestamp(
          cEnd
        )},Default,,0,0,0,,${escapeAssText(chunks[c])}`
      );
    }
  }

  fs.writeFileSync(srtPath, srtBlocks.join('\n'), 'utf-8');
  const subtitlesSrtUrl = `/api/auto-projects/${project.id}/assets/subtitles.srt`;

  const subFontSizePx =
    project.config.subtitleSettings.fontSize === 'small'
      ? Math.round(height * 0.032)
      : project.config.subtitleSettings.fontSize === 'large'
        ? Math.round(height * 0.052)
        : Math.round(height * 0.042);

  const assAlignment =
    project.config.subtitleSettings.position === 'top'
      ? 8
      : project.config.subtitleSettings.position === 'center'
        ? 5
        : 2;

  const fontName =
    project.config.subtitleSettings.language === 'ta' ||
    project.config.subtitleSettings.language === 'dual'
      ? 'Noto Sans Tamil'
      : project.config.subtitleSettings.fontFamily;

  const assContent = `[Script Info]
ScriptType: v4.00+
PlayResX: ${width}
PlayResY: ${height}
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,${fontName},${subFontSizePx},&H00FFFFFF,&H000000FF,&H000B0F1A,&H80000000,1,0,0,0,100,100,0,0,1,2.5,1,${assAlignment},36,36,42,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
${assEvents.join('\n')}
`;
  fs.writeFileSync(assPath, assContent, 'utf-8');

  // 7. Final Audio Mix (Narration + Background Music) + Optional Burned Subtitles -> final.mp4
  const finalVideoPath = getProjectAssetPath(project.id, 'final.mp4');
  let musicPath: string | undefined;
  if (project.musicAudioUrl) {
    const musicFilename = project.musicAudioUrl.split('/').pop()!;
    const candidate = getProjectAssetPath(project.id, musicFilename);
    if (fs.existsSync(candidate)) {
      musicPath = candidate;
    }
  }

  const finalArgs: string[] = ['-y', '-i', stitchedVideoPath];
  const hasNarration = Boolean(narrationMixAssetUrl && fs.existsSync(narrationMixPath));
  const hasMusic = Boolean(musicPath);

  if (hasNarration) {
    finalArgs.push('-i', narrationMixPath);
  }
  if (hasMusic) {
    finalArgs.push('-stream_loop', '-1', '-i', musicPath!);
  }
  if (!hasNarration && !hasMusic) {
    finalArgs.push(
      '-f',
      'lavfi',
      '-t',
      totalVideoDuration.toFixed(2),
      '-i',
      'anullsrc=channel_layout=stereo:sample_rate=44100'
    );
  }

  const finalFilters: string[] = [];
  if (project.config.subtitleSettings.enabled && assEvents.length > 0) {
    finalFilters.push(`[0:v]ass=${assPath}[vfinal]`);
  }

  const narVol = Math.max(0, Math.min(2, project.config.narrationVolume ?? 1.0));
  const musVol = Math.max(0, Math.min(1.5, project.config.musicVolume ?? 0.25));
  const fadeOutStart = Math.max(0.5, totalVideoDuration - 1.5);

  if (hasNarration && hasMusic) {
    finalFilters.push(`[1:a]volume=${narVol.toFixed(2)}[a1]`);
    finalFilters.push(
      `[2:a]aresample=44100,aformat=channel_layouts=stereo,atrim=duration=${totalVideoDuration.toFixed(
        2
      )},afade=t=out:st=${fadeOutStart.toFixed(2)}:d=1.4,volume=${musVol.toFixed(2)}[a2]`
    );
    finalFilters.push(`[a1][a2]amix=inputs=2:duration=first:normalize=0[afinal]`);
  } else if (hasNarration) {
    finalFilters.push(`[1:a]volume=${narVol.toFixed(2)}[afinal]`);
  } else if (hasMusic) {
    finalFilters.push(
      `[1:a]aresample=44100,aformat=channel_layouts=stereo,atrim=duration=${totalVideoDuration.toFixed(
        2
      )},afade=t=out:st=${fadeOutStart.toFixed(2)}:d=1.4,volume=${musVol.toFixed(2)}[afinal]`
    );
  }

  if (finalFilters.length > 0) {
    finalArgs.push('-filter_complex', finalFilters.join(';'));
  }

  finalArgs.push(
    '-map',
    project.config.subtitleSettings.enabled && assEvents.length > 0 ? '[vfinal]' : '0:v',
    '-map',
    hasNarration || hasMusic ? '[afinal]' : '1:a',
    '-c:v',
    'libx264',
    '-preset',
    'fast',
    '-crf',
    '20',
    '-pix_fmt',
    'yuv420p',
    '-c:a',
    'aac',
    '-b:a',
    '192k',
    '-shortest',
    '-movflags',
    '+faststart',
    finalVideoPath
  );

  await execFileAsync('ffmpeg', finalArgs, { timeout: 240_000 });

  return {
    finalVideoUrl: `/api/auto-projects/${project.id}/assets/final.mp4`,
    finalDownloadUrl: `/api/auto-projects/${project.id}/final/download`,
    narrationMixUrl: narrationMixAssetUrl,
    subtitlesSrtUrl,
    renderedResolutionNote,
  };
}
