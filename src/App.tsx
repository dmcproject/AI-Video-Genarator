import { onAuthStateChanged } from 'firebase/auth';
import type { User } from 'firebase/auth';
import { AlertCircle, RefreshCw } from 'lucide-react';
import { Component, useCallback, useEffect, useState } from 'react';
import type { ErrorInfo, ReactNode } from 'react';
import { ApiConfigView } from './components/ApiConfigView.tsx';
import { AutoCreatorDashboard } from './components/AutoCreatorDashboard.tsx';
import { BackgroundMusicView } from './components/BackgroundMusicView.tsx';
import { DashboardHome } from './components/DashboardHome.tsx';
import { Header } from './components/Header.tsx';
import { HelpCenterView } from './components/HelpCenterView.tsx';
import { ImageGeneratorView } from './components/ImageGeneratorView.tsx';
import { ModelSettingsView } from './components/ModelSettingsView.tsx';
import { PromptEnhancerView } from './components/PromptEnhancerView.tsx';
import { Sidebar } from './components/Sidebar.tsx';
import { UserSettingsView } from './components/UserSettingsView.tsx';
import { VideoGallery } from './components/VideoGallery.tsx';
import { VideoHistory } from './components/VideoHistory.tsx';
import { VideoStudioView } from './components/VideoStudioView.tsx';
import { VoiceGeneratorView } from './components/VoiceGeneratorView.tsx';
import { apiFetch } from './lib/apiClient.ts';
import {
  auth,
  signInWithGooglePopup,
  signOutUser,
  testFirestoreConnection,
} from './lib/firebase.ts';
import {
  deleteHistoryFromFirestore,
  deleteVideoFromFirestore,
  ensureUserAccountDocs,
  fetchHistoryFromFirestore,
  fetchUserVideosFromFirestore,
  saveHistoryEntryToFirestore,
  saveProviderToggleToFirestore,
  saveUserPreferencesToFirestore,
  saveVideoMetadataToFirestore,
  updateVideoThumbnailInFirestore,
} from './lib/firestoreRepo.ts';
import type {
  AspectRatioOption,
  DashboardSection,
  GeneratedImageItem,
  GenerationMode,
  HistoryEntry,
  ProviderId,
  ProviderStatusSummary,
  UserPreferences,
  VideoDurationOption,
  VideoGenerationJob,
  VideoQualityOption,
  VideoRecord,
  VideoResolutionOption,
} from './shared/types.ts';

const DEFAULT_PREFERENCES: UserPreferences = {
  defaultAspectRatio: '16:9',
  defaultQuality: 'High',
  preferredLanguage: 'en',
  autoCaptureThumbnails: true,
};

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

class ErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || 'An unexpected rendering error occurred.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Studio ErrorBoundary caught:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#06070D] text-slate-100 flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-2xl border border-rose-500/30 bg-[#0B0F1A] p-6 space-y-4 text-center">
            <AlertCircle className="w-8 h-8 text-rose-400 mx-auto" />
            <h1 className="font-display text-lg font-semibold text-white">
              Something went wrong in AI Video Studio
            </h1>
            <p className="text-xs text-slate-400 break-words">{this.state.message}</p>
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, message: '' })}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Reload Studio View</span>
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  const [activeSection, setActiveSection] = useState<DashboardSection>('dashboard');
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);
  const [authBannerError, setAuthBannerError] = useState<string | null>(null);

  const [preferences, setPreferences] = useState<UserPreferences>(DEFAULT_PREFERENCES);
  const [providers, setProviders] = useState<ProviderStatusSummary[]>([]);
  const [videos, setVideos] = useState<VideoRecord[]>([]);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [isLoadingLibrary, setIsLoadingLibrary] = useState(false);
  const [selectedGalleryVideo, setSelectedGalleryVideo] = useState<VideoRecord | null>(null);

  const [prefillRequest, setPrefillRequest] = useState<{
    key: number;
    mode: GenerationMode;
    prompt: string;
    negativePrompt?: string;
    modelId?: string;
    aspectRatio?: AspectRatioOption;
    resolution?: VideoResolutionOption;
    quality?: VideoQualityOption;
    duration?: VideoDurationOption;
    imageDataUrl?: string;
    imageMimeType?: string;
    imageName?: string;
  } | null>(null);

  const refreshProviders = useCallback(async () => {
    try {
      const res = await fetch('/api/providers');
      if (!res.ok) return;
      const data = (await res.json()) as { providers?: ProviderStatusSummary[] };
      if (Array.isArray(data.providers)) {
        setProviders(data.providers);
      }
    } catch {
      // ignore transient provider fetch failure
    }
  }, []);

  const loadLibrary = useCallback(async (uid: string, adminFlag: boolean) => {
    setIsLoadingLibrary(true);
    try {
      const serverPromise = apiFetch(`/api/videos${adminFlag ? '?scope=all' : ''}`)
        .then(async (res) => {
          if (!res.ok) return { videos: [] as VideoRecord[], history: [] as HistoryEntry[] };
          const data = (await res.json()) as {
            videos?: VideoRecord[];
            history?: HistoryEntry[];
          };
          return {
            videos: Array.isArray(data.videos) ? data.videos : [],
            history: Array.isArray(data.history) ? data.history : [],
          };
        })
        .catch(() => ({ videos: [] as VideoRecord[], history: [] as HistoryEntry[] }));

      const firestoreVideosPromise = fetchUserVideosFromFirestore(uid, adminFlag).catch(
        () => [] as VideoRecord[]
      );
      const firestoreHistoryPromise = fetchHistoryFromFirestore(uid, adminFlag).catch(
        () => [] as HistoryEntry[]
      );

      const [serverData, fsVideos, fsHistory] = await Promise.all([
        serverPromise,
        firestoreVideosPromise,
        firestoreHistoryPromise,
      ]);

      // Prefer server disk entries (which verify live MP4 presence), supplement with any Firestore metadata
      const mergedVideosMap = new Map<string, VideoRecord>();
      for (const fv of fsVideos) mergedVideosMap.set(fv.id, fv);
      for (const sv of serverData.videos) mergedVideosMap.set(sv.id, sv);
      const mergedVideos = Array.from(mergedVideosMap.values()).sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );

      const mergedHistoryMap = new Map<string, HistoryEntry>();
      for (const fh of fsHistory) mergedHistoryMap.set(fh.id, fh);
      for (const sh of serverData.history) mergedHistoryMap.set(sh.id, sh);
      const mergedHistory = Array.from(mergedHistoryMap.values()).sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );

      setVideos(mergedVideos);
      setHistory(mergedHistory);
    } finally {
      setIsLoadingLibrary(false);
    }
  }, []);

  useEffect(() => {
    void testFirestoreConnection();
    void refreshProviders();
  }, [refreshProviders]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      if (!currentUser) {
        setIsAdmin(false);
        setPreferences(DEFAULT_PREFERENCES);
        setVideos([]);
        setHistory([]);
        setAuthLoading(false);
        return;
      }

      void (async () => {
        try {
          const { isAdmin: adminRole, preferences: userPrefs } =
            await ensureUserAccountDocs(currentUser);
          setIsAdmin(adminRole);
          setPreferences(userPrefs);
          await loadLibrary(currentUser.uid, adminRole);
        } catch (err) {
          console.error('Failed to initialize user session:', err);
        } finally {
          setAuthLoading(false);
        }
      })();
    });

    return () => unsubscribe();
  }, [loadLibrary]);

  const handleSignIn = async () => {
    setAuthBannerError(null);
    try {
      await signInWithGooglePopup();
    } catch (err) {
      setAuthBannerError(
        err instanceof Error ? err.message : 'Unable to complete Google Sign-In.'
      );
    }
  };

  const handleSignOut = async () => {
    setAuthBannerError(null);
    await signOutUser();
  };

  const handleVideoCompleted = useCallback((video: VideoRecord) => {
    setVideos((prev) => [video, ...prev.filter((v) => v.id !== video.id)]);
    void saveVideoMetadataToFirestore(video).catch((err) =>
      console.error('Firestore video metadata save failed:', err)
    );
  }, []);

  const handleHistoryRecorded = useCallback((job: VideoGenerationJob) => {
    if (job.status !== 'completed' && job.status !== 'failed' && job.status !== 'cancelled') {
      return;
    }
    const cleaned = job.prompt.replace(/\s+/g, ' ').trim();
    const words = cleaned.split(' ').slice(0, 7).join(' ');
    const title = cleaned
      ? words.length < cleaned.length
        ? `${words}…`
        : words
      : job.mode === 'image-to-video'
        ? 'Animated Reference Clip'
        : 'Untitled AI Video';

    const entry: HistoryEntry = {
      id: job.id,
      ownerId: job.ownerId,
      title: job.video?.title ?? title,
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
      status: job.status,
      estimatedCostUsd: job.status === 'completed' ? job.estimatedCostUsd : 0,
      createdAt: job.createdAt,
      ...(job.error?.message ? { errorMessage: job.error.message } : {}),
      ...(job.video?.id ? { videoId: job.video.id } : {}),
    };

    setHistory((prev) => [entry, ...prev.filter((h) => h.id !== entry.id)]);
    void saveHistoryEntryToFirestore(entry).catch((err) =>
      console.error('Firestore history save failed:', err)
    );
  }, []);

  const handleThumbnailCaptured = useCallback((videoId: string, thumbnailUrl: string) => {
    setVideos((prev) => prev.map((v) => (v.id === videoId ? { ...v, thumbnailUrl } : v)));
    void updateVideoThumbnailInFirestore(videoId, thumbnailUrl);
  }, []);

  const handleDeleteVideo = async (videoId: string) => {
    const res = await apiFetch(`/api/videos/${videoId}`, { method: 'DELETE' });
    if (res.ok || res.status === 404) {
      await deleteVideoFromFirestore(videoId).catch(() => undefined);
      setVideos((prev) => prev.filter((v) => v.id !== videoId));
      setHistory((prev) => prev.filter((h) => h.videoId !== videoId && h.id !== videoId));
      if (selectedGalleryVideo?.id === videoId) {
        setSelectedGalleryVideo(null);
      }
    }
  };

  const handleDeleteHistoryEntry = async (entryId: string) => {
    const res = await apiFetch(`/api/history/${entryId}`, { method: 'DELETE' });
    if (res.ok || res.status === 404) {
      await deleteHistoryFromFirestore(entryId).catch(() => undefined);
      setHistory((prev) => prev.filter((h) => h.id !== entryId));
    }
  };

  const handleToggleProvider = async (providerId: ProviderId, enabled: boolean) => {
    if (!user || !isAdmin) {
      throw new Error('Administrator sign-in is required to toggle providers.');
    }
    const res = await apiFetch(`/api/admin/providers/${providerId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled }),
    });
    const data = (await res.json()) as {
      providers?: ProviderStatusSummary[];
      message?: string;
    };
    if (!res.ok || !data.providers) {
      throw new Error(data.message || 'Failed to update provider availability.');
    }
    setProviders(data.providers);
    await saveProviderToggleToFirestore(providerId, enabled, user.uid).catch(() => undefined);
  };

  const handleSavePreferences = async (next: UserPreferences) => {
    setPreferences(next);
    if (user) {
      await saveUserPreferencesToFirestore(user.uid, next);
    }
  };

  const handleRegenerateFromVideo = (video: VideoRecord) => {
    setPrefillRequest({
      key: Date.now(),
      mode: video.mode,
      prompt: video.prompt,
      negativePrompt: video.negativePrompt,
      modelId: video.modelId,
      aspectRatio: video.aspectRatio,
      resolution: video.resolution,
      quality: video.quality,
      duration: video.duration,
    });
    setActiveSection(video.mode === 'image-to-video' ? 'image-to-video' : 'text-to-video');
  };

  const handleReusePromptFromHistory = (entry: HistoryEntry) => {
    setPrefillRequest({
      key: Date.now(),
      mode: entry.mode,
      prompt: entry.prompt,
      modelId: entry.modelId,
      aspectRatio: entry.aspectRatio,
      resolution: entry.resolution,
      quality: entry.quality,
      duration: entry.duration,
    });
    setActiveSection(entry.mode === 'image-to-video' ? 'image-to-video' : 'text-to-video');
  };

  const handleUsePromptInVideo = (prompt: string, mode: GenerationMode) => {
    setPrefillRequest({
      key: Date.now(),
      mode,
      prompt,
    });
    setActiveSection(mode);
  };

  const handleSendImageToVideo = (image: GeneratedImageItem) => {
    const mimeMatch = image.dataUrl.match(/^data:([^;]+);base64,/);
    setPrefillRequest({
      key: Date.now(),
      mode: 'image-to-video',
      prompt: `Slow cinematic camera motion bringing this scene to life: ${image.prompt}`,
      imageDataUrl: image.dataUrl,
      imageMimeType: mimeMatch?.[1] ?? 'image/png',
      imageName: `generated-${image.id.slice(0, 8)}.png`,
    });
    setActiveSection('image-to-video');
  };

  const handleOpenGalleryVideo = (video: VideoRecord) => {
    setSelectedGalleryVideo(video);
    setActiveSection('my-videos');
  };

  return (
    <ErrorBoundary>
      <div className="min-h-screen bg-[#06070D] text-slate-100 flex">
        <Sidebar
          activeSection={activeSection}
          onSelectSection={setActiveSection}
          videoCount={videos.length}
          isAdmin={isAdmin}
          isOpenMobile={isMobileMenuOpen}
          onCloseMobile={() => setIsMobileMenuOpen(false)}
        />

        <div className="flex-1 min-w-0 flex flex-col">
          <Header
            activeSection={activeSection}
            user={user}
            isAdmin={isAdmin}
            authLoading={authLoading}
            onSignIn={() => void handleSignIn()}
            onSignOut={() => void handleSignOut()}
            onOpenMobileMenu={() => setIsMobileMenuOpen(true)}
            onNewVideo={() => setActiveSection('text-to-video')}
          />

          <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto space-y-6">
            {authBannerError && (
              <div className="flex items-start gap-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 p-3.5 text-xs text-rose-200">
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <span>{authBannerError}</span>
              </div>
            )}

            {activeSection === 'dashboard' && (
              <DashboardHome
                isAdmin={isAdmin}
                isSignedIn={Boolean(user)}
                videos={videos}
                history={history}
                providers={providers}
                onNavigate={setActiveSection}
                onPlayVideo={handleOpenGalleryVideo}
                onSignIn={() => void handleSignIn()}
              />
            )}

            {activeSection === 'auto-creator' && (
              <AutoCreatorDashboard
                providers={providers}
                preferences={preferences}
                uid={user?.uid ?? null}
                isSignedIn={Boolean(user)}
                isAdmin={isAdmin}
                onSignIn={() => void handleSignIn()}
                onNavigate={setActiveSection}
              />
            )}

            {(activeSection === 'text-to-video' || activeSection === 'image-to-video') && (
              <VideoStudioView
                mode={activeSection}
                providers={providers}
                preferences={preferences}
                isSignedIn={Boolean(user)}
                isAdmin={isAdmin}
                prefillRequest={prefillRequest}
                onSignIn={() => void handleSignIn()}
                onNavigate={setActiveSection}
                onVideoCompleted={handleVideoCompleted}
                onHistoryRecorded={handleHistoryRecorded}
                onThumbnailCaptured={handleThumbnailCaptured}
              />
            )}

            {activeSection === 'image-generator' && (
              <ImageGeneratorView
                isSignedIn={Boolean(user)}
                onSignIn={() => void handleSignIn()}
                onSendToImageToVideo={handleSendImageToVideo}
              />
            )}

            {activeSection === 'prompt-enhancer' && (
              <PromptEnhancerView
                isSignedIn={Boolean(user)}
                onSignIn={() => void handleSignIn()}
                onUsePromptInVideo={handleUsePromptInVideo}
              />
            )}

            {activeSection === 'voice-generator' && (
              <VoiceGeneratorView
                isSignedIn={Boolean(user)}
                onSignIn={() => void handleSignIn()}
              />
            )}

            {activeSection === 'background-music' && (
              <BackgroundMusicView
                isSignedIn={Boolean(user)}
                onSignIn={() => void handleSignIn()}
              />
            )}

            {activeSection === 'my-videos' && (
              <VideoGallery
                videos={videos}
                isLoading={isLoadingLibrary}
                selectedVideo={selectedGalleryVideo}
                onSelectVideo={setSelectedGalleryVideo}
                onDeleteVideo={handleDeleteVideo}
                onRegenerate={handleRegenerateFromVideo}
                onCreateNew={() => setActiveSection('text-to-video')}
                onThumbnailCaptured={handleThumbnailCaptured}
                autoCaptureThumbnails={preferences.autoCaptureThumbnails}
              />
            )}

            {activeSection === 'video-history' && (
              <VideoHistory
                history={history}
                videos={videos}
                isLoading={isLoadingLibrary}
                onPlayVideo={handleOpenGalleryVideo}
                onReusePrompt={handleReusePromptFromHistory}
                onDeleteEntry={handleDeleteHistoryEntry}
              />
            )}

            {activeSection === 'model-settings' && (
              <ModelSettingsView
                providers={providers}
                isAdmin={isAdmin}
                onToggleProvider={handleToggleProvider}
                onNavigate={setActiveSection}
              />
            )}

            {activeSection === 'api-config' && (
              <ApiConfigView
                isSignedIn={Boolean(user)}
                isAdmin={isAdmin}
                onSignIn={() => void handleSignIn()}
                onSecretsUpdated={() => void refreshProviders()}
              />
            )}

            {activeSection === 'user-settings' && (
              <UserSettingsView
                user={user}
                isAdmin={isAdmin}
                preferences={preferences}
                onSavePreferences={handleSavePreferences}
                onSignIn={() => void handleSignIn()}
                onSignOut={() => void handleSignOut()}
              />
            )}

            {activeSection === 'help-center' && <HelpCenterView />}
          </main>
        </div>
      </div>
    </ErrorBoundary>
  );
}
