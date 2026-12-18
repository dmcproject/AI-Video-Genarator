import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  AudioLines,
  CheckCircle2,
  Clock,
  Cloud,
  Download,
  Film,
  FolderOpen,
  Image as ImageIcon,
  Loader2,
  Music,
  Play,
  RefreshCw,
  Save,
  Sparkles,
  Square,
  Subtitles,
  Trash2,
  Upload,
  Wand2,
  XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { apiFetch } from '../lib/apiClient.ts';
import {
  deleteAutoProjectFromFirestore,
  fetchAutoProjectsFromFirestore,
  saveAutoProjectToFirestore,
} from '../lib/firestoreRepo.ts';
import {
  AUTO_MUSIC_MOODS,
  AUTO_STAGE_LABELS,
  AUTO_TOPIC_EXAMPLES,
  AUTO_VOICES,
  IMAGE_GENERATION_MODELS,
  VIDEO_MODELS,
} from '../shared/models.ts';
import type {
  AspectRatioOption,
  AutoCostEstimate,
  AutoMusicMood,
  AutoProductionProject,
  AutoProjectConfig,
  AutoScene,
  AutoStageState,
  AutoTransitionType,
  AutoVideoCategory,
  AutoVideoLanguage,
  AutoVisualStyle,
  AutoVoiceOptionId,
  DashboardSection,
  ProviderStatusSummary,
  SubtitleSettings,
  UserPreferences,
} from '../shared/types.ts';

interface AutoCreatorDashboardProps {
  providers: ProviderStatusSummary[];
  preferences: UserPreferences;
  uid: string | null;
  isSignedIn: boolean;
  isAdmin: boolean;
  onSignIn: () => void;
  onNavigate: (section: DashboardSection) => void;
}

const CATEGORIES: AutoVideoCategory[] = [
  'Awareness',
  'Celebration',
  'Education',
  'Tourism',
  'Documentary',
  'Advertisement',
  'Government',
  'Greeting',
];

const VISUAL_STYLES: AutoVisualStyle[] = [
  'Realistic Photography',
  'Cinematic',
  '3D Animation',
  'Cartoon',
  'Documentary',
  'Artistic Illustration',
];

const DURATIONS = [15, 30, 45, 60, 90];

const TRANSITIONS: Array<{ value: AutoTransitionType; label: string }> = [
  { value: 'crossfade', label: 'Crossfade' },
  { value: 'fadeblack', label: 'Fade to Black' },
  { value: 'slideleft', label: 'Slide Left' },
  { value: 'wipeleft', label: 'Wipe Left' },
  { value: 'none', label: 'Hard Cut' },
];

function getDefaultVideoModelId(providers: ProviderStatusSummary[]): string {
  const configuredModels = providers
    .filter((p) => p.available)
    .flatMap((p) => p.models);
  if (configuredModels.length > 0) {
    return configuredModels[0].id;
  }
  return VIDEO_MODELS[0].id;
}

function buildDefaultConfig(
  providers: ProviderStatusSummary[],
  preferences: UserPreferences
): AutoProjectConfig {
  const lang: AutoVideoLanguage = preferences.preferredLanguage === 'ta' ? 'ta' : 'en';
  return {
    topic: '',
    description: '',
    language: lang,
    category: 'Awareness',
    targetDurationSec: 30,
    aspectRatio: preferences.defaultAspectRatio || '16:9',
    resolution: '720p',
    visualStyle: 'Cinematic',
    voiceId: lang === 'ta' ? 'ta-female' : 'en-female',
    musicMood: 'Inspirational',
    narrationVolume: 1.0,
    musicVolume: 0.25,
    videoModelId: getDefaultVideoModelId(providers),
    imageModelId: IMAGE_GENERATION_MODELS[0].id,
    useImageReference: true,
    subtitleSettings: {
      enabled: true,
      language: lang === 'ta' ? 'ta' : 'en',
      fontFamily: lang === 'ta' ? 'Noto Sans Tamil' : 'Noto Sans',
      fontSize: 'medium',
      position: 'bottom',
    },
  };
}

export function AutoCreatorDashboard({
  providers,
  preferences,
  uid,
  isSignedIn,
  isAdmin,
  onSignIn,
  onNavigate,
}: AutoCreatorDashboardProps) {
  const [activeTab, setActiveTab] = useState<'studio' | 'projects'>('studio');
  const [config, setConfig] = useState<AutoProjectConfig>(() =>
    buildDefaultConfig(providers, preferences)
  );
  const [estimate, setEstimate] = useState<AutoCostEstimate | null>(null);
  const [isEstimating, setIsEstimating] = useState(false);
  const [costApproved, setCostApproved] = useState(false);

  const [activeProject, setActiveProject] = useState<AutoProductionProject | null>(null);
  const [savedProjects, setSavedProjects] = useState<AutoProductionProject[]>([]);
  const [isLoadingProjects, setIsLoadingProjects] = useState(false);

  const [isWritingScript, setIsWritingScript] = useState(false);
  const [isSavingEdits, setIsSavingEdits] = useState(false);
  const [isRenderingFinal, setIsRenderingFinal] = useState(false);
  const [isUploadingMusic, setIsUploadingMusic] = useState(false);
  const [isGeneratingMusic, setIsGeneratingMusic] = useState(false);
  const [regeneratingSceneMap, setRegeneratingSceneMap] = useState<Record<string, boolean>>({});

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

  const musicFileInputRef = useRef<HTMLInputElement | null>(null);
  const pendingMusicFileRef = useRef<{ dataUrl: string; filename: string } | null>(null);
  const [pendingMusicName, setPendingMusicName] = useState<string | null>(null);

  const allModels = useMemo(() => VIDEO_MODELS, []);
  const providerAvailabilityById = useMemo(() => {
    const map = new Map<string, ProviderStatusSummary>();
    for (const p of providers) {
      map.set(p.providerId, p);
    }
    return map;
  }, [providers]);

  // Keep default videoModelId aligned if providers arrive after first render and user hasn't picked another
  useEffect(() => {
    if (providers.length === 0) return;
    setConfig((prev) => {
      const currentSpec = allModels.find((m) => m.id === prev.videoModelId);
      const currentProv = currentSpec ? providerAvailabilityById.get(currentSpec.providerId) : undefined;
      if (currentProv?.available) return prev;
      const firstAvail = getDefaultVideoModelId(providers);
      if (firstAvail === prev.videoModelId) return prev;
      return { ...prev, videoModelId: firstAvail };
    });
  }, [providers, allModels, providerAvailabilityById]);

  const loadSavedProjects = useCallback(async () => {
    if (!isSignedIn || !uid) {
      setSavedProjects([]);
      return;
    }
    setIsLoadingProjects(true);
    try {
      const serverPromise = apiFetch(`/api/auto-projects${isAdmin ? '?scope=all' : ''}`)
        .then(async (res) => {
          if (!res.ok) return [] as AutoProductionProject[];
          const data = (await res.json()) as { projects?: AutoProductionProject[] };
          return Array.isArray(data.projects) ? data.projects : [];
        })
        .catch(() => [] as AutoProductionProject[]);

      const fsPromise = fetchAutoProjectsFromFirestore(uid, isAdmin).catch(
        () => [] as AutoProductionProject[]
      );

      const [serverList, fsList] = await Promise.all([serverPromise, fsPromise]);
      const merged = new Map<string, AutoProductionProject>();
      for (const fp of fsList) merged.set(fp.id, fp);
      for (const sp of serverList) merged.set(sp.id, sp);

      const sorted = Array.from(merged.values()).sort(
        (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
      );
      setSavedProjects(sorted);
    } finally {
      setIsLoadingProjects(false);
    }
  }, [isSignedIn, uid, isAdmin]);

  useEffect(() => {
    void loadSavedProjects();
  }, [loadSavedProjects]);

  const runEstimate = useCallback(
    async (targetConfig: AutoProjectConfig) => {
      if (!isSignedIn) return;
      setIsEstimating(true);
      try {
        const res = await apiFetch('/api/auto-projects/estimate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(targetConfig),
        });
        if (!res.ok) return;
        const data = (await res.json()) as { estimate?: AutoCostEstimate };
        if (data.estimate) {
          setEstimate(data.estimate);
        }
      } catch {
        // non-blocking estimate failure
      } finally {
        setIsEstimating(false);
      }
    },
    [isSignedIn]
  );

  useEffect(() => {
    if (!isSignedIn) return;
    const timer = window.setTimeout(() => {
      void runEstimate(config);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [
    isSignedIn,
    config.targetDurationSec,
    config.videoModelId,
    config.imageModelId,
    config.useImageReference,
    config.musicMood,
    config.resolution,
    runEstimate,
  ]);

  const syncProjectEverywhere = useCallback(
    (project: AutoProductionProject) => {
      setSavedProjects((prev) => [project, ...prev.filter((p) => p.id !== project.id)]);
      if (isSignedIn) {
        void saveAutoProjectToFirestore(project).catch((err) =>
          console.error('Firestore auto-project sync warning:', err)
        );
      }
    },
    [isSignedIn]
  );

  // Poll active project status while producing
  useEffect(() => {
    if (!activeProject || activeProject.overallStatus !== 'producing' || !isSignedIn) {
      return;
    }

    let cancelled = false;
    const poll = async () => {
      try {
        const res = await apiFetch(`/api/auto-projects/${activeProject.id}`);
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as { project?: AutoProductionProject };
        if (!data.project || cancelled) return;
        setActiveProject(data.project);
        if (data.project.overallStatus !== 'producing') {
          syncProjectEverywhere(data.project);
        }
      } catch {
        // ignore transient poll hiccup
      }
    };

    const interval = window.setInterval(() => {
      void poll();
    }, 2500);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, [activeProject?.id, activeProject?.overallStatus, isSignedIn, syncProjectEverywhere]);

  const updateConfig = <K extends keyof AutoProjectConfig>(
    key: K,
    value: AutoProjectConfig[K]
  ) => {
    setConfig((prev) => {
      const next = { ...prev, [key]: value };
      if (key === 'language') {
        const lang = value as AutoVideoLanguage;
        next.subtitleSettings = {
          ...prev.subtitleSettings,
          language: lang === 'ta' ? 'ta' : lang === 'bilingual' ? 'dual' : 'en',
          fontFamily: lang === 'ta' || lang === 'bilingual' ? 'Noto Sans Tamil' : 'Noto Sans',
        };
        if (lang === 'ta' && prev.voiceId.startsWith('en-')) {
          next.voiceId = 'ta-female';
        } else if (lang === 'en' && prev.voiceId.startsWith('ta-')) {
          next.voiceId = 'en-female';
        }
      }
      return next;
    });
  };

  const updateSubtitleSetting = <K extends keyof SubtitleSettings>(
    key: K,
    value: SubtitleSettings[K]
  ) => {
    setConfig((prev) => ({
      ...prev,
      subtitleSettings: {
        ...prev.subtitleSettings,
        [key]: value,
      },
    }));
  };

  const handleSelectExample = (example: (typeof AUTO_TOPIC_EXAMPLES)[number]) => {
    setErrorMsg(null);
    setConfig((prev) => ({
      ...prev,
      topic: example.topic,
      category: CATEGORIES.includes(example.category as AutoVideoCategory)
        ? (example.category as AutoVideoCategory)
        : prev.category,
    }));
  };

  const handleUploadCustomMusicFile = async (
    file: File,
    targetProjectId?: string
  ): Promise<void> => {
    const allowed = ['audio/mpeg', 'audio/mp3', 'audio/wav', 'audio/x-wav', 'audio/wave'];
    if (!allowed.includes(file.type) && !/\.(mp3|wav)$/i.test(file.name)) {
      setErrorMsg('Please select a valid MP3 or WAV audio file.');
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      setErrorMsg('Background music audio file must be 15 MB or smaller.');
      return;
    }

    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = String(reader.result ?? '');
      if (!targetProjectId) {
        pendingMusicFileRef.current = { dataUrl, filename: file.name };
        setPendingMusicName(file.name);
        updateConfig('musicMood', 'Custom Upload');
        setNoticeMsg(`Audio "${file.name}" queued for this project.`);
        return;
      }

      setIsUploadingMusic(true);
      setErrorMsg(null);
      try {
        const res = await apiFetch(`/api/auto-projects/${targetProjectId}/music/upload`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ dataUrl, filename: file.name }),
        });
        const data = (await res.json()) as { project?: AutoProductionProject; message?: string };
        if (!res.ok || !data.project) {
          setErrorMsg(data.message || 'Failed to upload custom music file.');
          return;
        }
        setActiveProject(data.project);
        setConfig(data.project.config);
        syncProjectEverywhere(data.project);
        setNoticeMsg(`Custom music "${file.name}" uploaded.`);
      } catch {
        setErrorMsg('Network error uploading background music.');
      } finally {
        setIsUploadingMusic(false);
      }
    };
    reader.readAsDataURL(file);
  };

  const attachPendingMusicIfNeeded = async (
    project: AutoProductionProject
  ): Promise<AutoProductionProject> => {
    const pending = pendingMusicFileRef.current;
    if (!pending) return project;
    const res = await apiFetch(`/api/auto-projects/${project.id}/music/upload`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dataUrl: pending.dataUrl, filename: pending.filename }),
    });
    if (!res.ok) return project;
    const data = (await res.json()) as { project?: AutoProductionProject };
    pendingMusicFileRef.current = null;
    setPendingMusicName(null);
    return data.project ?? project;
  };

  const handleWriteStoryOnly = async (): Promise<AutoProductionProject | null> => {
    setErrorMsg(null);
    setNoticeMsg(null);
    if (!isSignedIn) {
      onSignIn();
      return null;
    }
    if (!config.topic.trim()) {
      setErrorMsg('Please enter a video topic or choose an example topic first.');
      return null;
    }

    setIsWritingScript(true);
    try {
      const res = await apiFetch('/api/auto-projects/script', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          config,
          costApprovedByUser: costApproved,
          existingProjectId:
            activeProject && activeProject.overallStatus === 'draft'
              ? activeProject.id
              : undefined,
        }),
      });
      const data = (await res.json()) as {
        project?: AutoProductionProject;
        message?: string;
        hint?: string;
      };
      if (!res.ok || !data.project) {
        setErrorMsg(
          [data.message || 'Story generation failed.', data.hint].filter(Boolean).join(' ')
        );
        return null;
      }

      const hydrated = await attachPendingMusicIfNeeded(data.project);
      setActiveProject(hydrated);
      syncProjectEverywhere(hydrated);
      setNoticeMsg('Story, scenes, and prompts created. Review or edit scenes below before production.');
      return hydrated;
    } catch {
      setErrorMsg('Network error communicating with AI Story Writer.');
      return null;
    } finally {
      setIsWritingScript(false);
    }
  };

  const handleGenerateCompleteVideo = async () => {
    setErrorMsg(null);
    setNoticeMsg(null);
    if (!isSignedIn) {
      onSignIn();
      return;
    }
    if (!config.topic.trim()) {
      setErrorMsg('Please enter a video topic first.');
      return;
    }
    if (estimate && !estimate.geminiAvailable) {
      setErrorMsg(
        'Gemini API key is required for story writing, voiceover narration, and background music. Configure it in API Configuration.'
      );
      return;
    }
    if (estimate && !estimate.videoProviderAvailable) {
      setErrorMsg(
        `${estimate.videoProviderName} is unavailable or disabled. Select another configured video provider or update credentials.`
      );
      return;
    }
    if (!costApproved) {
      setErrorMsg(
        'Please check the cost confirmation box above to approve estimated provider usage before starting automated generation.'
      );
      return;
    }

    let project = activeProject;
    if (!project || project.scenes.length === 0 || project.config.topic.trim() !== config.topic.trim()) {
      project = await handleWriteStoryOnly();
      if (!project) return;
    } else {
      // Save latest config & scene edits + approval before starting
      const patchRes = await apiFetch(`/api/auto-projects/${project.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: project.title,
          closingMessage: project.closingMessage,
          callToAction: project.callToAction,
          config,
          scenes: project.scenes,
          costApprovedByUser: true,
        }),
      });
      if (patchRes.ok) {
        const patched = (await patchRes.json()) as { project?: AutoProductionProject };
        if (patched.project) project = patched.project;
      }
    }

    const startRes = await apiFetch(`/api/auto-projects/${project.id}/produce`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ costApprovedByUser: true }),
    });
    const startData = (await startRes.json()) as {
      project?: AutoProductionProject;
      message?: string;
    };
    if (!startRes.ok || !startData.project) {
      setErrorMsg(startData.message || 'Unable to start automated video production.');
      return;
    }
    setActiveProject(startData.project);
    setNoticeMsg('Automated production started across all pipeline stages.');
  };

  const handleCancelProduction = async () => {
    if (!activeProject) return;
    const res = await apiFetch(`/api/auto-projects/${activeProject.id}/cancel`, {
      method: 'POST',
    });
    if (res.ok) {
      const data = (await res.json()) as { project?: AutoProductionProject };
      if (data.project) {
        setActiveProject(data.project);
        syncProjectEverywhere(data.project);
      }
    }
  };

  const handleSaveProjectEdits = async () => {
    if (!activeProject) return;
    setIsSavingEdits(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const res = await apiFetch(`/api/auto-projects/${activeProject.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: activeProject.title,
          closingMessage: activeProject.closingMessage,
          callToAction: activeProject.callToAction,
          config,
          scenes: activeProject.scenes,
          costApprovedByUser: costApproved || activeProject.costApprovedByUser,
        }),
      });
      const data = (await res.json()) as { project?: AutoProductionProject; message?: string };
      if (!res.ok || !data.project) {
        setErrorMsg(data.message || 'Failed to save scene edits.');
        return;
      }
      setActiveProject(data.project);
      syncProjectEverywhere(data.project);
      setNoticeMsg('Scene edits and project configuration saved.');
    } catch {
      setErrorMsg('Network error saving project edits.');
    } finally {
      setIsSavingEdits(false);
    }
  };

  const handleRegenerateScene = async (
    sceneId: string,
    target: 'visual' | 'voice' | 'both'
  ) => {
    if (!activeProject) return;
    if (!costApproved && !activeProject.costApprovedByUser) {
      setErrorMsg('Please confirm estimated API cost approval before regenerating scene media.');
      return;
    }

    setErrorMsg(null);
    setNoticeMsg(null);
    setRegeneratingSceneMap((prev) => ({ ...prev, [sceneId]: true }));

    try {
      // Save edits first so regeneration uses updated prompt/narration
      await apiFetch(`/api/auto-projects/${activeProject.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          config,
          scenes: activeProject.scenes,
          costApprovedByUser: true,
        }),
      });

      const res = await apiFetch(
        `/api/auto-projects/${activeProject.id}/scenes/${sceneId}/regenerate`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ target }),
        }
      );
      const data = (await res.json()) as { project?: AutoProductionProject; message?: string };
      if (data.project) {
        setActiveProject(data.project);
        syncProjectEverywhere(data.project);
      }
      if (!res.ok) {
        setErrorMsg(data.message || 'Scene regeneration failed.');
      } else {
        setNoticeMsg('Scene regenerated. Click "Re-Render Final MP4" to update final video.');
      }
    } catch {
      setErrorMsg('Network error regenerating scene.');
    } finally {
      setRegeneratingSceneMap((prev) => ({ ...prev, [sceneId]: false }));
    }
  };

  const handleGenerateMusic = async () => {
    if (!activeProject) return;
    setIsGeneratingMusic(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      await apiFetch(`/api/auto-projects/${activeProject.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ config }),
      });
      const res = await apiFetch(`/api/auto-projects/${activeProject.id}/music/generate`, {
        method: 'POST',
      });
      const data = (await res.json()) as { project?: AutoProductionProject; message?: string };
      if (!res.ok || !data.project) {
        setErrorMsg(data.message || 'Background music generation failed.');
        return;
      }
      setActiveProject(data.project);
      syncProjectEverywhere(data.project);
      setNoticeMsg('Background music track generated.');
    } catch {
      setErrorMsg('Network error generating background music.');
    } finally {
      setIsGeneratingMusic(false);
    }
  };

  const handleReRenderFinalVideo = async () => {
    if (!activeProject) return;
    setIsRenderingFinal(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      await apiFetch(`/api/auto-projects/${activeProject.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: activeProject.title,
          closingMessage: activeProject.closingMessage,
          callToAction: activeProject.callToAction,
          config,
          scenes: activeProject.scenes,
        }),
      });

      const res = await apiFetch(`/api/auto-projects/${activeProject.id}/render`, {
        method: 'POST',
      });
      const data = (await res.json()) as { project?: AutoProductionProject; message?: string };
      if (!res.ok || !data.project) {
        setErrorMsg(data.message || 'Final FFmpeg rendering failed.');
        return;
      }
      setActiveProject(data.project);
      syncProjectEverywhere(data.project);
      setNoticeMsg('Final MP4 video rendered successfully.');
    } catch {
      setErrorMsg('Network error during final video rendering.');
    } finally {
      setIsRenderingFinal(false);
    }
  };

  const handleOpenSavedProject = (project: AutoProductionProject) => {
    setActiveProject(project);
    setConfig(project.config);
    setCostApproved(project.costApprovedByUser);
    setActiveTab('studio');
    setErrorMsg(null);
    setNoticeMsg(null);
  };

  const handleDeleteSavedProject = async (projectId: string) => {
    const res = await apiFetch(`/api/auto-projects/${projectId}`, { method: 'DELETE' });
    if (res.ok || res.status === 404) {
      await deleteAutoProjectFromFirestore(projectId).catch(() => undefined);
      setSavedProjects((prev) => prev.filter((p) => p.id !== projectId));
      if (activeProject?.id === projectId) {
        setActiveProject(null);
      }
    }
  };

  const updateSceneField = <K extends keyof AutoScene>(
    sceneId: string,
    field: K,
    value: AutoScene[K]
  ) => {
    setActiveProject((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        scenes: prev.scenes.map((s) => (s.id === sceneId ? { ...s, [field]: value } : s)),
      };
    });
  };

  const moveSceneOrder = (index: number, direction: -1 | 1) => {
    setActiveProject((prev) => {
      if (!prev) return prev;
      const target = index + direction;
      if (target < 0 || target >= prev.scenes.length) return prev;
      const copy = [...prev.scenes];
      const [item] = copy.splice(index, 1);
      copy.splice(target, 0, item);
      return {
        ...prev,
        scenes: copy.map((s, idx) => ({ ...s, sceneNumber: idx + 1 })),
      };
    });
  };

  const isProducing = activeProject?.overallStatus === 'producing';
  const completedVisualCount =
    activeProject?.scenes.filter((s) => s.visualStatus === 'completed').length ?? 0;

  return (
    <div className="space-y-6">
      {/* Studio Top Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/[0.08] pb-4">
        <div>
          <h2 className="font-display text-xl font-semibold text-white flex items-center gap-2">
            <Wand2 className="w-5 h-5 text-sky-400" />
            <span>Automatic AI Video Creator</span>
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Enter a simple topic in English or Tamil to script scenes, generate AI video &amp; voiceover, score music, add subtitles, and assemble a complete MP4.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('studio')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'studio'
                ? 'bg-indigo-600 text-white'
                : 'bg-white/[0.05] text-slate-300 hover:bg-white/[0.1]'
            }`}
          >
            Production Studio
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('projects');
              void loadSavedProjects();
            }}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'projects'
                ? 'bg-indigo-600 text-white'
                : 'bg-white/[0.05] text-slate-300 hover:bg-white/[0.1]'
            }`}
          >
            <FolderOpen className="w-3.5 h-3.5" />
            <span>Saved Projects ({savedProjects.length})</span>
          </button>
        </div>
      </div>

      {!isSignedIn && (
        <div className="rounded-xl border border-sky-500/30 bg-[#0B0F1A] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-xs text-slate-300">
            Sign in with Google to run AI story planning, generate videos &amp; voiceovers, and save projects to your cloud library.
          </p>
          <button
            type="button"
            onClick={onSignIn}
            className="px-4 py-2 rounded-lg text-xs font-semibold text-white bg-gradient-to-r from-sky-500 to-indigo-600 hover:from-sky-400 hover:to-indigo-500 whitespace-nowrap shrink-0"
          >
            Sign In to Create
          </button>
        </div>
      )}

      {errorMsg && (
        <div className="flex items-start gap-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 p-3.5 text-xs text-rose-200">
          <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p>{errorMsg}</p>
            <div className="flex flex-wrap gap-3 pt-1">
              <button
                type="button"
                onClick={() => onNavigate('api-config')}
                className="text-sky-400 hover:text-sky-300 underline"
              >
                Open API Configuration
              </button>
              <button
                type="button"
                onClick={() => onNavigate('model-settings')}
                className="text-sky-400 hover:text-sky-300 underline"
              >
                Check AI Model Settings
              </button>
            </div>
          </div>
        </div>
      )}

      {noticeMsg && (
        <div className="flex items-start gap-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 p-3.5 text-xs text-emerald-200">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
          <span>{noticeMsg}</span>
        </div>
      )}

      {activeTab === 'projects' ? (
        <section className="rounded-2xl border border-white/[0.08] bg-[#0B0F1A] p-6 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-base font-semibold text-white">
                Saved Automatic Video Projects
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Reopen scripts to edit scenes, retry failed clips, re-render MP4s, or download exports.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void loadSavedProjects()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-slate-300 bg-white/[0.05] hover:bg-white/[0.1] whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoadingProjects ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>

          {isLoadingProjects && savedProjects.length === 0 ? (
            <div className="py-16 text-center text-xs text-slate-400">
              <Loader2 className="w-5 h-5 animate-spin mx-auto mb-2 text-sky-400" />
              Loading saved projects…
            </div>
          ) : savedProjects.length === 0 ? (
            <div className="py-16 text-center space-y-2">
              <Film className="w-8 h-8 text-slate-500 mx-auto" />
              <p className="text-sm font-medium text-white">No saved projects yet</p>
              <p className="text-xs text-slate-400">
                Create your first automated multi-scene video from the Production Studio tab.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {savedProjects.map((proj) => (
                <div
                  key={proj.id}
                  className="rounded-xl border border-white/[0.08] bg-[#060911] p-4 flex flex-col justify-between gap-3"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <h4 className="text-sm font-semibold text-white line-clamp-1">
                        {proj.title}
                      </h4>
                      <span
                        className={`text-[11px] font-medium whitespace-nowrap shrink-0 ${
                          proj.overallStatus === 'completed'
                            ? 'text-emerald-400'
                            : proj.overallStatus === 'failed'
                              ? 'text-rose-400'
                              : proj.overallStatus === 'producing'
                                ? 'text-sky-400'
                                : 'text-slate-400'
                        }`}
                      >
                        {proj.overallStatus.replace(/_/g, ' ')}
                      </span>
                    </div>
                    <p className="text-xs text-slate-400 line-clamp-2">{proj.config.topic}</p>
                    <p className="text-[11px] text-slate-500 tabular-nums">
                      {proj.scenes.length} scenes · {proj.config.aspectRatio} · {proj.config.language.toUpperCase()} · {new Date(proj.updatedAt).toLocaleDateString()}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-white/[0.06]">
                    <button
                      type="button"
                      onClick={() => handleOpenSavedProject(proj)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 whitespace-nowrap shrink-0"
                    >
                      <Play className="w-3.5 h-3.5" />
                      <span>Open Studio</span>
                    </button>
                    {proj.finalDownloadUrl && (
                      <a
                        href={proj.finalDownloadUrl}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-slate-200 bg-white/[0.06] hover:bg-white/[0.12] whitespace-nowrap shrink-0"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>MP4</span>
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleDeleteSavedProject(proj.id)}
                      className="ml-auto p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10"
                      title="Delete project"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* LEFT: Topic & Production Settings */}
          <section className="xl:col-span-5 rounded-2xl border border-white/[0.08] bg-[#0B0F1A] p-5 sm:p-6 space-y-5">
            <div>
              <label htmlFor="auto-topic" className="block text-xs font-semibold text-slate-200 mb-1.5">
                Enter Your Video Topic (English or தமிழ்)
              </label>
              <textarea
                id="auto-topic"
                rows={3}
                value={config.topic}
                onChange={(e) => updateConfig('topic', e.target.value)}
                disabled={isProducing}
                placeholder="e.g., Honoring our elders on International Elders Day, or தமிழ் இயற்கை வளங்களைப் பாதுகாப்போம்..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#060911] border border-white/[0.1] text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-sky-500 disabled:opacity-60"
              />
              <div className="mt-2.5">
                <p className="text-[11px] text-slate-500 mb-1.5">Quick example topics:</p>
                <div className="flex flex-wrap gap-1.5">
                  {AUTO_TOPIC_EXAMPLES.map((ex) => (
                    <button
                      key={ex.label}
                      type="button"
                      disabled={isProducing}
                      onClick={() => handleSelectExample(ex)}
                      className="px-2.5 py-1 rounded-md text-[11px] text-slate-300 bg-white/[0.04] hover:bg-white/[0.1] border border-white/[0.08] transition-colors whitespace-nowrap"
                    >
                      {ex.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div>
              <label htmlFor="auto-desc" className="block text-xs font-medium text-slate-300 mb-1">
                Video Description &amp; Key Points (optional)
              </label>
              <textarea
                id="auto-desc"
                rows={2}
                value={config.description}
                onChange={(e) => updateConfig('description', e.target.value)}
                disabled={isProducing}
                placeholder="Add organization name, tone, specific message, or event details..."
                className="w-full px-3 py-2 rounded-lg bg-[#060911] border border-white/[0.1] text-xs text-white placeholder:text-slate-600 focus:outline-none focus:border-sky-500"
              />
            </div>

            {/* Language, Category, Duration, Orientation */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="auto-lang" className="block text-xs text-slate-400 mb-1">
                  Video Language
                </label>
                <select
                  id="auto-lang"
                  value={config.language}
                  disabled={isProducing}
                  onChange={(e) => updateConfig('language', e.target.value as AutoVideoLanguage)}
                  className="w-full px-3 py-2 rounded-lg bg-[#060911] border border-white/[0.1] text-xs text-white"
                >
                  <option value="en">English</option>
                  <option value="ta">Tamil (தமிழ்)</option>
                  <option value="bilingual">Bilingual (EN + தமிழ்)</option>
                </select>
              </div>

              <div>
                <label htmlFor="auto-cat" className="block text-xs text-slate-400 mb-1">
                  Video Category
                </label>
                <select
                  id="auto-cat"
                  value={config.category}
                  disabled={isProducing}
                  onChange={(e) => updateConfig('category', e.target.value as AutoVideoCategory)}
                  className="w-full px-3 py-2 rounded-lg bg-[#060911] border border-white/[0.1] text-xs text-white"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="auto-dur" className="block text-xs text-slate-400 mb-1">
                  Target Duration
                </label>
                <select
                  id="auto-dur"
                  value={config.targetDurationSec}
                  disabled={isProducing}
                  onChange={(e) => updateConfig('targetDurationSec', Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-lg bg-[#060911] border border-white/[0.1] text-xs text-white tabular-nums"
                >
                  {DURATIONS.map((sec) => (
                    <option key={sec} value={sec}>
                      {sec} seconds
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="auto-ratio" className="block text-xs text-slate-400 mb-1">
                  Orientation
                </label>
                <select
                  id="auto-ratio"
                  value={config.aspectRatio}
                  disabled={isProducing}
                  onChange={(e) => updateConfig('aspectRatio', e.target.value as AspectRatioOption)}
                  className="w-full px-3 py-2 rounded-lg bg-[#060911] border border-white/[0.1] text-xs text-white"
                >
                  <option value="16:9">16:9 Landscape</option>
                  <option value="9:16">9:16 Portrait (Reels)</option>
                  <option value="1:1">1:1 Square</option>
                </select>
              </div>
            </div>

            {/* Style, Resolution, Voice, Music */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="auto-style" className="block text-xs text-slate-400 mb-1">
                  Visual Style
                </label>
                <select
                  id="auto-style"
                  value={config.visualStyle}
                  disabled={isProducing}
                  onChange={(e) => updateConfig('visualStyle', e.target.value as AutoVisualStyle)}
                  className="w-full px-3 py-2 rounded-lg bg-[#060911] border border-white/[0.1] text-xs text-white"
                >
                  {VISUAL_STYLES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="auto-res" className="block text-xs text-slate-400 mb-1">
                  Export Resolution
                </label>
                <select
                  id="auto-res"
                  value={config.resolution}
                  disabled={isProducing}
                  onChange={(e) =>
                    updateConfig('resolution', e.target.value as '720p' | '1080p' | '4k')
                  }
                  className="w-full px-3 py-2 rounded-lg bg-[#060911] border border-white/[0.1] text-xs text-white"
                >
                  <option value="720p">720p HD</option>
                  <option value="1080p">1080p Full HD</option>
                  <option value="4k">4K Ultra HD (when source supports)</option>
                </select>
              </div>

              <div>
                <label htmlFor="auto-voice" className="block text-xs text-slate-400 mb-1">
                  Voice Narration
                </label>
                <select
                  id="auto-voice"
                  value={config.voiceId}
                  disabled={isProducing}
                  onChange={(e) => updateConfig('voiceId', e.target.value as AutoVoiceOptionId)}
                  className="w-full px-3 py-2 rounded-lg bg-[#060911] border border-white/[0.1] text-xs text-white"
                >
                  {AUTO_VOICES.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="auto-music" className="block text-xs text-slate-400 mb-1">
                  Background Music
                </label>
                <select
                  id="auto-music"
                  value={config.musicMood}
                  disabled={isProducing}
                  onChange={(e) => updateConfig('musicMood', e.target.value as AutoMusicMood)}
                  className="w-full px-3 py-2 rounded-lg bg-[#060911] border border-white/[0.1] text-xs text-white"
                >
                  {AUTO_MUSIC_MOODS.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {config.musicMood === 'Custom Upload' && (
              <div className="rounded-lg border border-white/[0.08] bg-[#060911] p-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-medium text-white truncate">
                    {pendingMusicName || activeProject?.musicLicenseNote || 'Upload MP3 or WAV track'}
                  </p>
                  <p className="text-[11px] text-slate-500">Max 15 MB · looped cleanly behind narration</p>
                </div>
                <input
                  ref={musicFileInputRef}
                  type="file"
                  accept="audio/mpeg,audio/mp3,audio/wav,.mp3,.wav"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void handleUploadCustomMusicFile(file, activeProject?.id);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  disabled={isUploadingMusic}
                  onClick={() => musicFileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-white bg-white/[0.08] hover:bg-white/[0.15] whitespace-nowrap shrink-0"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>{isUploadingMusic ? 'Uploading…' : 'Choose Audio'}</span>
                </button>
              </div>
            )}

            {/* AI Provider & Image Reference Selection */}
            <div className="space-y-3 pt-2 border-t border-white/[0.08]">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="auto-video-model" className="block text-xs text-slate-400 mb-1">
                    AI Video Model
                  </label>
                  <select
                    id="auto-video-model"
                    value={config.videoModelId}
                    disabled={isProducing}
                    onChange={(e) => updateConfig('videoModelId', e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-[#060911] border border-white/[0.1] text-xs text-white"
                  >
                    {allModels.map((m) => {
                      const prov = providerAvailabilityById.get(m.providerId);
                      const statusTag = prov?.available ? 'Ready' : prov?.enabled === false ? 'Disabled' : 'No Key';
                      return (
                        <option key={m.id} value={m.id}>
                          {m.providerName} · {m.shortLabel} ({statusTag})
                        </option>
                      );
                    })}
                  </select>
                </div>

                <div>
                  <label htmlFor="auto-image-model" className="block text-xs text-slate-400 mb-1">
                    AI Keyframe Image Model
                  </label>
                  <select
                    id="auto-image-model"
                    value={config.imageModelId}
                    disabled={isProducing}
                    onChange={(e) => updateConfig('imageModelId', e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-[#060911] border border-white/[0.1] text-xs text-white"
                  >
                    {IMAGE_GENERATION_MODELS.map((im) => (
                      <option key={im.id} value={im.id}>
                        {im.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <label className="flex items-start gap-2.5 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.useImageReference}
                  disabled={isProducing}
                  onChange={(e) => updateConfig('useImageReference', e.target.checked)}
                  className="mt-0.5 rounded border-white/20 bg-[#060911] text-sky-500"
                />
                <span>
                  Generate cohesive scene keyframe images first and animate with Image-to-Video (when supported by selected model)
                </span>
              </label>
            </div>

            {/* Audio Mix & Subtitle Controls */}
            <div className="space-y-3 pt-2 border-t border-white/[0.08]">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <div className="flex justify-between text-[11px] text-slate-400 mb-1 tabular-nums">
                    <span>Narration Volume</span>
                    <span>{Math.round(config.narrationVolume * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1.8}
                    step={0.05}
                    value={config.narrationVolume}
                    onChange={(e) => updateConfig('narrationVolume', Number(e.target.value))}
                    className="w-full accent-sky-500"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-[11px] text-slate-400 mb-1 tabular-nums">
                    <span>Music Volume</span>
                    <span>{Math.round(config.musicVolume * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1.0}
                    step={0.05}
                    value={config.musicVolume}
                    onChange={(e) => updateConfig('musicVolume', Number(e.target.value))}
                    className="w-full accent-violet-500"
                  />
                </div>
              </div>

              <div className="space-y-2.5">
                <label className="flex items-center justify-between text-xs text-slate-200 cursor-pointer">
                  <span className="flex items-center gap-1.5 font-medium">
                    <Subtitles className="w-3.5 h-3.5 text-sky-400" />
                    <span>Burn-In Automatic Subtitles</span>
                  </span>
                  <input
                    type="checkbox"
                    checked={config.subtitleSettings.enabled}
                    onChange={(e) => updateSubtitleSetting('enabled', e.target.checked)}
                    className="rounded border-white/20 bg-[#060911] text-sky-500"
                  />
                </label>

                {config.subtitleSettings.enabled && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <select
                      aria-label="Subtitle language"
                      value={config.subtitleSettings.language}
                      onChange={(e) =>
                        updateSubtitleSetting(
                          'language',
                          e.target.value as SubtitleSettings['language']
                        )
                      }
                      className="px-2 py-1.5 rounded-lg bg-[#060911] border border-white/[0.1] text-[11px] text-white"
                    >
                      <option value="en">English</option>
                      <option value="ta">Tamil</option>
                      <option value="dual">Dual EN+TA</option>
                    </select>
                    <select
                      aria-label="Subtitle font"
                      value={config.subtitleSettings.fontFamily}
                      onChange={(e) =>
                        updateSubtitleSetting(
                          'fontFamily',
                          e.target.value as SubtitleSettings['fontFamily']
                        )
                      }
                      className="px-2 py-1.5 rounded-lg bg-[#060911] border border-white/[0.1] text-[11px] text-white"
                    >
                      <option value="Noto Sans">Noto Sans</option>
                      <option value="Noto Sans Tamil">Noto Tamil</option>
                      <option value="DejaVu Serif">Serif</option>
                    </select>
                    <select
                      aria-label="Subtitle size"
                      value={config.subtitleSettings.fontSize}
                      onChange={(e) =>
                        updateSubtitleSetting(
                          'fontSize',
                          e.target.value as SubtitleSettings['fontSize']
                        )
                      }
                      className="px-2 py-1.5 rounded-lg bg-[#060911] border border-white/[0.1] text-[11px] text-white"
                    >
                      <option value="small">Small</option>
                      <option value="medium">Medium</option>
                      <option value="large">Large</option>
                    </select>
                    <select
                      aria-label="Subtitle position"
                      value={config.subtitleSettings.position}
                      onChange={(e) =>
                        updateSubtitleSetting(
                          'position',
                          e.target.value as SubtitleSettings['position']
                        )
                      }
                      className="px-2 py-1.5 rounded-lg bg-[#060911] border border-white/[0.1] text-[11px] text-white"
                    >
                      <option value="bottom">Bottom</option>
                      <option value="center">Center</option>
                      <option value="top">Top</option>
                    </select>
                  </div>
                )}
              </div>
            </div>

            {/* Pre-Flight Cost & Provider Readiness Gate */}
            <div className="rounded-xl border border-white/[0.1] bg-[#060911] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-white">
                  Pre-Flight Readiness &amp; Cost Estimate
                </span>
                {isEstimating && <Loader2 className="w-3.5 h-3.5 animate-spin text-sky-400" />}
              </div>

              {estimate ? (
                <div className="space-y-2 text-xs">
                  <div className="flex items-center justify-between text-slate-300 tabular-nums">
                    <span>
                      {estimate.sceneCount} scenes · {estimate.videoProviderName}
                    </span>
                    <span className="font-semibold text-white">
                      Est. ${estimate.totalEstimatedCostUsd.toFixed(2)} USD
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400 tabular-nums">
                    Video ~${estimate.estimatedVideoCostUsd.toFixed(2)} · Images ~$
                    {estimate.estimatedImageCostUsd.toFixed(2)} · Voice &amp; Music ~$
                    {estimate.estimatedAudioCostUsd.toFixed(2)}
                  </p>
                  <div className="flex flex-wrap gap-3 text-[11px]">
                    <span
                      className={
                        estimate.geminiAvailable ? 'text-emerald-400' : 'text-rose-400'
                      }
                    >
                      Gemini API: {estimate.geminiAvailable ? 'Configured' : 'Missing Key'}
                    </span>
                    <span
                      className={
                        estimate.videoProviderAvailable ? 'text-emerald-400' : 'text-rose-400'
                      }
                    >
                      {estimate.videoProviderName}:{' '}
                      {estimate.videoProviderAvailable ? 'Ready' : 'Unavailable'}
                    </span>
                  </div>
                  {estimate.notes.length > 0 && (
                    <ul className="space-y-1 text-[11px] text-amber-300/90 pt-1">
                      {estimate.notes.map((n, i) => (
                        <li key={i}>• {n}</li>
                      ))}
                    </ul>
                  )}
                </div>
              ) : (
                <p className="text-[11px] text-slate-400">
                  Sign in to inspect real-time provider readiness and estimated production cost.
                </p>
              )}

              <label className="flex items-start gap-2.5 pt-2 border-t border-white/[0.08] text-xs text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={costApproved}
                  disabled={isProducing}
                  onChange={(e) => setCostApproved(e.target.checked)}
                  className="mt-0.5 rounded border-white/20 bg-[#0B0F1A] text-sky-500"
                />
                <span>
                  I confirm the estimated provider usage/cost above and authorize real AI media generation.
                </span>
              </label>
            </div>

            {/* Primary Studio Buttons */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                disabled={isWritingScript || isProducing}
                onClick={() => void handleWriteStoryOnly()}
                className="py-3 px-4 rounded-xl text-xs font-semibold text-white bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.1] disabled:opacity-50 flex items-center justify-center gap-2 whitespace-nowrap"
              >
                {isWritingScript ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Writing Story…</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4 text-sky-400" />
                    <span>Write Story &amp; Scenes</span>
                  </>
                )}
              </button>

              <button
                type="button"
                disabled={isWritingScript || isProducing}
                onClick={() => void handleGenerateCompleteVideo()}
                className="py-3 px-4 rounded-xl text-xs font-semibold text-white bg-gradient-to-r from-sky-500 via-indigo-600 to-violet-600 hover:from-sky-400 hover:to-violet-500 disabled:opacity-50 flex items-center justify-center gap-2 whitespace-nowrap"
              >
                {isProducing ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Producing Video…</span>
                  </>
                ) : (
                  <>
                    <Wand2 className="w-4 h-4" />
                    <span>Generate Complete Video</span>
                  </>
                )}
              </button>
            </div>
          </section>

          {/* RIGHT: 10-Stage Live Pipeline, Final Preview, and Interactive Scene Editor */}
          <section className="xl:col-span-7 space-y-6">
            {!activeProject ? (
              <div className="rounded-2xl border border-white/[0.08] bg-[#0B0F1A] py-20 px-6 text-center space-y-4">
                <div className="w-12 h-12 rounded-2xl bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center mx-auto">
                  <Wand2 className="w-6 h-6 text-sky-400" />
                </div>
                <div className="space-y-1.5 max-w-md mx-auto">
                  <h3 className="font-display text-lg font-semibold text-white">
                    Automated End-to-End Video Production
                  </h3>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    Start by entering a topic on the left. Click <strong className="text-slate-200">Write Story &amp; Scenes</strong> to review and customize every scene first, or click <strong className="text-slate-200">Generate Complete Video</strong> to execute the full 10-stage pipeline automatically.
                  </p>
                </div>
              </div>
            ) : (
              <>
                {/* 10-Stage Live Production Progress Tracker */}
                <div className="rounded-2xl border border-white/[0.08] bg-[#0B0F1A] p-5 sm:p-6 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <h3 className="font-display text-base font-semibold text-white truncate">
                          {activeProject.title}
                        </h3>
                        <span className="text-[11px] font-medium text-sky-400 uppercase tracking-wide shrink-0">
                          {activeProject.overallStatus.replace(/_/g, ' ')}
                        </span>
                      </div>
                      <p className="text-xs text-slate-400 mt-0.5">{activeProject.statusMessage}</p>
                    </div>

                    {isProducing && (
                      <button
                        type="button"
                        onClick={() => void handleCancelProduction()}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-rose-200 bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 whitespace-nowrap shrink-0"
                      >
                        <Square className="w-3.5 h-3.5" />
                        <span>Cancel Production</span>
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                    {AUTO_STAGE_LABELS.map((stage, idx) => {
                      const state: AutoStageState =
                        activeProject.stageStates[stage.id] ?? 'pending';
                      return (
                        <div
                          key={stage.id}
                          className={`rounded-lg border px-2.5 py-2 text-[11px] flex items-center gap-2 ${
                            state === 'completed'
                              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
                              : state === 'active'
                                ? 'border-sky-500/40 bg-sky-500/15 text-white'
                                : state === 'failed'
                                  ? 'border-rose-500/40 bg-rose-500/10 text-rose-200'
                                  : state === 'skipped'
                                    ? 'border-white/[0.06] bg-white/[0.02] text-slate-500'
                                    : 'border-white/[0.06] bg-[#060911] text-slate-400'
                          }`}
                        >
                          {state === 'completed' ? (
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                          ) : state === 'active' ? (
                            <Loader2 className="w-3.5 h-3.5 text-sky-400 animate-spin shrink-0" />
                          ) : state === 'failed' ? (
                            <XCircle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                          ) : (
                            <Clock className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                          )}
                          <span className="truncate">
                            {idx + 1}. {stage.label}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Final Rendered Video Preview & Downloads */}
                {activeProject.finalVideoUrl && (
                  <div className="rounded-2xl border border-emerald-500/30 bg-[#0B0F1A] p-5 sm:p-6 space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <h3 className="font-display text-base font-semibold text-white">
                          Final Produced Video
                        </h3>
                        <p className="text-xs text-slate-400">
                          Ready for preview, download, and sharing.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => syncProjectEverywhere(activeProject)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-sky-300 bg-sky-500/10 hover:bg-sky-500/20 border border-sky-500/25 whitespace-nowrap shrink-0"
                      >
                        <Cloud className="w-3.5 h-3.5" />
                        <span>Sync Project to Cloud</span>
                      </button>
                    </div>

                    <div className="rounded-xl overflow-hidden bg-black border border-white/[0.08]">
                      <video
                        key={activeProject.finalVideoUrl + activeProject.updatedAt}
                        controls
                        src={`${activeProject.finalVideoUrl}?t=${encodeURIComponent(
                          activeProject.updatedAt
                        )}`}
                        className="w-full max-h-[420px] mx-auto"
                      />
                    </div>

                    <div className="flex flex-wrap gap-2.5">
                      {activeProject.finalDownloadUrl && (
                        <a
                          href={activeProject.finalDownloadUrl}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold text-white bg-gradient-to-r from-sky-500 to-indigo-600 hover:from-sky-400 hover:to-indigo-500 whitespace-nowrap shrink-0"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Download Final MP4</span>
                        </a>
                      )}
                      {activeProject.narrationMixUrl && (
                        <a
                          href={activeProject.narrationMixUrl}
                          download={`${activeProject.id}-narration.wav`}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium text-slate-200 bg-white/[0.06] hover:bg-white/[0.12] whitespace-nowrap shrink-0"
                        >
                          <AudioLines className="w-3.5 h-3.5 text-sky-400" />
                          <span>Download Narration WAV</span>
                        </a>
                      )}
                      {activeProject.subtitlesSrtUrl && (
                        <a
                          href={activeProject.subtitlesSrtUrl}
                          download={`${activeProject.id}-subtitles.srt`}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium text-slate-200 bg-white/[0.06] hover:bg-white/[0.12] whitespace-nowrap shrink-0"
                        >
                          <Subtitles className="w-3.5 h-3.5 text-violet-400" />
                          <span>Download Subtitles SRT</span>
                        </a>
                      )}
                    </div>
                  </div>
                )}

                {/* Story Overview & Audio Controls */}
                <div className="rounded-2xl border border-white/[0.08] bg-[#0B0F1A] p-5 sm:p-6 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <h3 className="font-display text-base font-semibold text-white">
                      Story, Closing Slate &amp; Music
                    </h3>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={isSavingEdits || isProducing}
                        onClick={() => void handleSaveProjectEdits()}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-white bg-white/[0.08] hover:bg-white/[0.15] whitespace-nowrap shrink-0"
                      >
                        <Save className="w-3.5 h-3.5" />
                        <span>{isSavingEdits ? 'Saving…' : 'Save Edits'}</span>
                      </button>

                      {completedVisualCount > 0 && (
                        <button
                          type="button"
                          disabled={isRenderingFinal || isProducing}
                          onClick={() => void handleReRenderFinalVideo()}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 whitespace-nowrap shrink-0"
                        >
                          {isRenderingFinal ? (
                            <>
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              <span>Rendering MP4…</span>
                            </>
                          ) : (
                            <>
                              <Film className="w-3.5 h-3.5" />
                              <span>Re-Render Final MP4</span>
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">Video Title</label>
                      <input
                        type="text"
                        value={activeProject.title}
                        onChange={(e) =>
                          setActiveProject((prev) =>
                            prev ? { ...prev, title: e.target.value } : prev
                          )
                        }
                        className="w-full px-3 py-2 rounded-lg bg-[#060911] border border-white/[0.1] text-xs text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">
                        Closing Message
                      </label>
                      <input
                        type="text"
                        value={activeProject.closingMessage}
                        onChange={(e) =>
                          setActiveProject((prev) =>
                            prev ? { ...prev, closingMessage: e.target.value } : prev
                          )
                        }
                        className="w-full px-3 py-2 rounded-lg bg-[#060911] border border-white/[0.1] text-xs text-white"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">
                        Call to Action (Closing Slate)
                      </label>
                      <input
                        type="text"
                        value={activeProject.callToAction}
                        onChange={(e) =>
                          setActiveProject((prev) =>
                            prev ? { ...prev, callToAction: e.target.value } : prev
                          )
                        }
                        className="w-full px-3 py-2 rounded-lg bg-[#060911] border border-white/[0.1] text-xs text-white"
                      />
                    </div>
                    <div className="flex flex-col justify-end">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={isGeneratingMusic || isProducing}
                          onClick={() => void handleGenerateMusic()}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-white bg-white/[0.07] hover:bg-white/[0.14] whitespace-nowrap shrink-0"
                        >
                          <Music className="w-3.5 h-3.5 text-violet-400" />
                          <span>
                            {isGeneratingMusic ? 'Scoring Music…' : 'Generate/Replace Music'}
                          </span>
                        </button>
                        <button
                          type="button"
                          disabled={isUploadingMusic || isProducing}
                          onClick={() => musicFileInputRef.current?.click()}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-slate-300 bg-white/[0.05] hover:bg-white/[0.1] whitespace-nowrap shrink-0"
                        >
                          <Upload className="w-3.5 h-3.5" />
                          <span>Upload Audio</span>
                        </button>
                      </div>
                    </div>
                  </div>

                  {activeProject.storyline && (
                    <p className="text-xs text-slate-400 bg-[#060911] border border-white/[0.06] rounded-lg p-3 leading-relaxed">
                      <strong className="text-slate-200">Storyline: </strong>
                      {activeProject.storyline}
                    </p>
                  )}

                  {activeProject.musicAudioUrl && (
                    <div className="rounded-lg bg-[#060911] border border-white/[0.08] p-3 space-y-1.5">
                      <div className="flex items-center justify-between text-[11px] text-slate-400">
                        <span>Background Music Track ({activeProject.config.musicMood})</span>
                        <span>{activeProject.musicLicenseNote}</span>
                      </div>
                      <audio controls src={activeProject.musicAudioUrl} className="w-full h-9" />
                    </div>
                  )}
                </div>

                {/* Interactive Scene Editor */}
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="font-display text-base font-semibold text-white">
                      Interactive Scene Timeline ({activeProject.scenes.length} Scenes)
                    </h3>
                    <span className="text-xs text-slate-400 tabular-nums">
                      Visuals ready: {completedVisualCount}/{activeProject.scenes.length}
                    </span>
                  </div>

                  {activeProject.scenes.map((scene, index) => {
                    const isRegen = Boolean(regeneratingSceneMap[scene.id]);
                    return (
                      <div
                        key={scene.id}
                        className="rounded-2xl border border-white/[0.08] bg-[#0B0F1A] p-4 sm:p-5 space-y-4"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/[0.06]">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="text-xs font-semibold text-sky-400 tabular-nums shrink-0">
                              Scene {scene.sceneNumber}
                            </span>
                            <span className="text-slate-600">·</span>
                            <span className="text-xs text-slate-400 truncate">
                              Visual: {scene.visualStatus} · Voice: {scene.voiceStatus}
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              disabled={index === 0 || isProducing}
                              onClick={() => moveSceneOrder(index, -1)}
                              title="Move scene earlier"
                              className="p-1.5 rounded-lg text-slate-400 hover:text-white bg-white/[0.04] disabled:opacity-30"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={index === activeProject.scenes.length - 1 || isProducing}
                              onClick={() => moveSceneOrder(index, 1)}
                              title="Move scene later"
                              className="p-1.5 rounded-lg text-slate-400 hover:text-white bg-white/[0.04] disabled:opacity-30"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={isRegen || isProducing}
                              onClick={() => void handleRegenerateScene(scene.id, 'visual')}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-medium text-white bg-white/[0.07] hover:bg-white/[0.14] disabled:opacity-40 whitespace-nowrap"
                            >
                              <RefreshCw className={`w-3 h-3 ${isRegen ? 'animate-spin' : ''}`} />
                              <span>Regenerate Visual</span>
                            </button>
                            <button
                              type="button"
                              disabled={isRegen || isProducing}
                              onClick={() => void handleRegenerateScene(scene.id, 'voice')}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-medium text-white bg-white/[0.07] hover:bg-white/[0.14] disabled:opacity-40 whitespace-nowrap"
                            >
                              <AudioLines className="w-3 h-3 text-sky-400" />
                              <span>Regenerate Voice</span>
                            </button>
                          </div>
                        </div>

                        {(scene.visualError || scene.voiceError) && (
                          <div className="rounded-lg bg-rose-500/10 border border-rose-500/30 p-2.5 text-xs text-rose-200 space-y-1">
                            {scene.visualError && <p>Visual error: {scene.visualError}</p>}
                            {scene.voiceError && <p>Voice error: {scene.voiceError}</p>}
                          </div>
                        )}

                        {/* Media Previews when generated */}
                        {(scene.referenceImageUrl || scene.sceneVideoUrl || scene.voiceAudioUrl) && (
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            {scene.sceneVideoUrl ? (
                              <div className="rounded-lg overflow-hidden bg-black border border-white/[0.08]">
                                <video
                                  controls
                                  src={`${scene.sceneVideoUrl}?v=${encodeURIComponent(
                                    activeProject.updatedAt
                                  )}`}
                                  className="w-full max-h-48 object-contain"
                                />
                              </div>
                            ) : scene.referenceImageUrl ? (
                              <div className="rounded-lg overflow-hidden bg-black border border-white/[0.08] relative">
                                <img
                                  src={scene.referenceImageUrl}
                                  alt={scene.title}
                                  className="w-full max-h-48 object-cover"
                                />
                                <span className="text-[11px] text-slate-300 bg-black/75 px-2 py-0.5 absolute bottom-2 left-2 rounded flex items-center gap-1">
                                  <ImageIcon className="w-3 h-3" /> Keyframe Reference
                                </span>
                              </div>
                            ) : null}

                            {scene.voiceAudioUrl && (
                              <div className="rounded-lg bg-[#060911] border border-white/[0.08] p-3 flex flex-col justify-center gap-2">
                                <span className="text-[11px] text-slate-400">
                                  Voiceover Narration Preview
                                </span>
                                <audio
                                  controls
                                  src={`${scene.voiceAudioUrl}?v=${encodeURIComponent(
                                    activeProject.updatedAt
                                  )}`}
                                  className="w-full h-9"
                                />
                              </div>
                            )}
                          </div>
                        )}

                        {/* Editable Scene Fields */}
                        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                          <div className="sm:col-span-6">
                            <label className="block text-[11px] text-slate-400 mb-1">
                              Scene Title
                            </label>
                            <input
                              type="text"
                              value={scene.title}
                              onChange={(e) => updateSceneField(scene.id, 'title', e.target.value)}
                              className="w-full px-3 py-1.5 rounded-lg bg-[#060911] border border-white/[0.1] text-xs text-white"
                            />
                          </div>

                          <div className="sm:col-span-3">
                            <label className="block text-[11px] text-slate-400 mb-1">
                              Duration (sec)
                            </label>
                            <input
                              type="number"
                              min={2}
                              max={25}
                              value={scene.durationSec}
                              onChange={(e) =>
                                updateSceneField(scene.id, 'durationSec', Number(e.target.value))
                              }
                              className="w-full px-3 py-1.5 rounded-lg bg-[#060911] border border-white/[0.1] text-xs text-white tabular-nums"
                            />
                          </div>

                          <div className="sm:col-span-3">
                            <label className="block text-[11px] text-slate-400 mb-1">
                              Transition
                            </label>
                            <select
                              value={scene.transition}
                              onChange={(e) =>
                                updateSceneField(
                                  scene.id,
                                  'transition',
                                  e.target.value as AutoTransitionType
                                )
                              }
                              className="w-full px-2.5 py-1.5 rounded-lg bg-[#060911] border border-white/[0.1] text-xs text-white"
                            >
                              {TRANSITIONS.map((t) => (
                                <option key={t.value} value={t.value}>
                                  {t.label}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>

                        <div>
                          <label className="block text-[11px] text-slate-400 mb-1">
                            Scene Visual Prompt (English · Camera: {scene.cameraMovement})
                          </label>
                          <textarea
                            rows={2}
                            value={scene.visualPrompt}
                            onChange={(e) =>
                              updateSceneField(scene.id, 'visualPrompt', e.target.value)
                            }
                            className="w-full px-3 py-2 rounded-lg bg-[#060911] border border-white/[0.1] text-xs text-white"
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] text-slate-400 mb-1">
                            Voiceover Narration &amp; Subtitle Script
                          </label>
                          <textarea
                            rows={2}
                            value={scene.narrationText}
                            onChange={(e) =>
                              updateSceneField(scene.id, 'narrationText', e.target.value)
                            }
                            className="w-full px-3 py-2 rounded-lg bg-[#060911] border border-white/[0.1] text-xs text-white"
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
