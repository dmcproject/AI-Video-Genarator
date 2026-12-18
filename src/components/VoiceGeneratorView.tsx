import { AlertCircle, AudioLines, Download, Loader2 } from 'lucide-react';
import { useState } from 'react';
import { apiFetch } from '../lib/apiClient.ts';
import { TTS_MODELS } from '../shared/models.ts';
import type { GeneratedAudioItem } from '../shared/types.ts';

interface VoiceGeneratorViewProps {
  isSignedIn: boolean;
  onSignIn: () => void;
}

const LANGUAGES = [
  { code: 'en-US', label: 'English (US)' },
  { code: 'ta-IN', label: 'Tamil (தமிழ்)' },
  { code: 'en-GB', label: 'English (UK)' },
  { code: 'hi-IN', label: 'Hindi' },
  { code: 'es-ES', label: 'Spanish' },
  { code: 'fr-FR', label: 'French' },
  { code: 'ja-JP', label: 'Japanese' },
];

const VOICES = ['Kore', 'Puck', 'Charon', 'Fenrir', 'Zephyr'];

export function VoiceGeneratorView({ isSignedIn, onSignIn }: VoiceGeneratorViewProps) {
  const [text, setText] = useState('');
  const [modelId, setModelId] = useState<string>(TTS_MODELS[0].id);
  const [language, setLanguage] = useState('en-US');
  const [voice, setVoice] = useState('Kore');
  const [style, setStyle] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [clips, setClips] = useState<GeneratedAudioItem[]>([]);

  const handleGenerate = async () => {
    setError(null);
    if (!isSignedIn) {
      onSignIn();
      return;
    }
    if (!text.trim()) {
      setError('Enter the narration script you want to convert to speech.');
      return;
    }

    setIsGenerating(true);
    try {
      const res = await apiFetch('/api/voice/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: text.trim(), modelId, language, voice, style: style.trim() }),
      });
      const data = (await res.json()) as { audio?: GeneratedAudioItem; message?: string };
      if (!res.ok || !data.audio) {
        setError(data.message || 'Voice synthesis failed.');
        return;
      }
      setClips((prev) => [data.audio!, ...prev]);
    } catch {
      setError('Network error generating voice audio.');
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <section className="lg:col-span-5 rounded-2xl border border-white/[0.08] bg-[#0B0F1A] p-6 space-y-5">
        <div>
          <h2 className="font-display text-lg font-semibold text-white">AI Voice Generator</h2>
          <p className="text-xs text-slate-400 mt-1">
            Generate studio narration and multilingual dialogue with Gemini TTS.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="tts-lang" className="block text-xs text-slate-400 mb-1">
              Language
            </label>
            <select
              id="tts-lang"
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
              className="w-full px-3 py-2.5 rounded-lg bg-[#060911] border border-white/[0.1] text-xs text-white"
            >
              {LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="tts-voice" className="block text-xs text-slate-400 mb-1">
              Voice Persona
            </label>
            <select
              id="tts-voice"
              value={voice}
              onChange={(e) => setVoice(e.target.value)}
              className="w-full px-3 py-2.5 rounded-lg bg-[#060911] border border-white/[0.1] text-xs text-white"
            >
              {VOICES.map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label htmlFor="tts-model" className="block text-xs text-slate-400 mb-1">
            TTS Model
          </label>
          <select
            id="tts-model"
            value={modelId}
            onChange={(e) => setModelId(e.target.value)}
            className="w-full px-3 py-2.5 rounded-lg bg-[#060911] border border-white/[0.1] text-xs text-white"
          >
            {TTS_MODELS.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="tts-style" className="block text-xs text-slate-400 mb-1">
            Delivery Style (optional)
          </label>
          <input
            id="tts-style"
            type="text"
            value={style}
            onChange={(e) => setStyle(e.target.value)}
            placeholder="e.g. Warm cinematic documentary narrator"
            className="w-full px-3 py-2 rounded-lg bg-[#060911] border border-white/[0.1] text-xs text-white placeholder:text-slate-600"
          />
        </div>

        <div>
          <label htmlFor="tts-script" className="block text-xs text-slate-400 mb-1">
            Voiceover Script
          </label>
          <textarea
            id="tts-script"
            rows={5}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Enter narration script in English, Tamil, or another supported language..."
            className="w-full px-3.5 py-3 rounded-xl bg-[#060911] border border-white/[0.1] text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-sky-500"
          />
        </div>

        {error && (
          <div className="flex items-start gap-2 rounded-lg bg-rose-500/10 border border-rose-500/30 p-3 text-xs text-rose-200">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <button
          type="button"
          onClick={handleGenerate}
          disabled={isGenerating}
          className="w-full py-3 px-5 rounded-xl text-sm font-semibold text-white bg-gradient-to-r from-sky-500 via-indigo-600 to-violet-600 hover:from-sky-400 hover:to-violet-500 disabled:opacity-50 flex items-center justify-center gap-2"
        >
          {isGenerating ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Synthesizing Voice…</span>
            </>
          ) : (
            <>
              <AudioLines className="w-4 h-4" />
              <span>Generate Voiceover</span>
            </>
          )}
        </button>
      </section>

      <section className="lg:col-span-7 space-y-4">
        {clips.length === 0 ? (
          <div className="rounded-2xl border border-white/[0.08] bg-[#0B0F1A] py-20 px-6 text-center space-y-3">
            <AudioLines className="w-8 h-8 text-sky-400 mx-auto" />
            <h3 className="font-display text-base font-semibold text-white">
              Generated Voice Tracks
            </h3>
            <p className="text-xs text-slate-400 max-w-sm mx-auto">
              Preview WAV audio tracks directly in your browser and download them for your video edits.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {clips.map((clip) => (
              <div
                key={clip.id}
                className="rounded-xl border border-white/[0.08] bg-[#0B0F1A] p-4 space-y-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-white truncate">{clip.title}</p>
                    <p className="text-xs text-slate-400 mt-0.5 line-clamp-2">
                      {clip.promptOrText}
                    </p>
                  </div>
                  <a
                    href={clip.dataUrl}
                    download={`voice-${clip.id.slice(0, 8)}.wav`}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-white bg-white/[0.07] hover:bg-white/[0.14] shrink-0"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>WAV</span>
                  </a>
                </div>
                <audio controls src={clip.dataUrl} className="w-full h-10" />
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
