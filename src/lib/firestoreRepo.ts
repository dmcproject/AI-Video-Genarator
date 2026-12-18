import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import type {
  AutoProductionProject,
  AutoScene,
  HistoryEntry,
  ProviderId,
  UserPreferences,
  VideoRecord,
} from '../shared/types.ts';
import { OperationType, db, handleFirestoreError } from './firebase.ts';

const BOOTSTRAPPED_ADMIN_EMAIL = 'dsmanthai26@gmail.com';

export async function ensureUserAccountDocs(
  user: User
): Promise<{ isAdmin: boolean; preferences: UserPreferences }> {
  const uid = user.uid;
  const email = user.email ?? '';
  const isBootstrappedAdmin =
    Boolean(user.emailVerified) && email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL;

  const userDocRef = doc(db, 'users', uid);
  const privateDocRef = doc(db, 'users', uid, 'private', 'info');

  let preferences: UserPreferences = {
    defaultAspectRatio: '16:9',
    defaultQuality: 'High',
    preferredLanguage: 'en',
    autoCaptureThumbnails: true,
  };

  try {
    const snap = await getDoc(userDocRef);
    if (!snap.exists()) {
      await setDoc(userDocRef, {
        uid,
        displayName: (user.displayName ?? 'Creator').slice(0, 120),
        photoURL: (user.photoURL ?? '').slice(0, 512),
        defaultAspectRatio: preferences.defaultAspectRatio,
        defaultQuality: preferences.defaultQuality,
        preferredLanguage: preferences.preferredLanguage,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const data = snap.data() as Partial<UserPreferences>;
      preferences = {
        defaultAspectRatio:
          data.defaultAspectRatio === '9:16' || data.defaultAspectRatio === '1:1'
            ? data.defaultAspectRatio
            : '16:9',
        defaultQuality:
          data.defaultQuality === 'Standard' || data.defaultQuality === 'Ultra'
            ? data.defaultQuality
            : 'High',
        preferredLanguage: data.preferredLanguage === 'ta' ? 'ta' : 'en',
        autoCaptureThumbnails: true,
      };
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}`);
  }

  try {
    const privSnap = await getDoc(privateDocRef);
    if (!privSnap.exists()) {
      await setDoc(privateDocRef, {
        uid,
        email: email.slice(0, 254),
        role: isBootstrappedAdmin ? 'admin' : 'user',
        createdAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}/private/info`);
  }

  let isAdmin = isBootstrappedAdmin;
  if (!isAdmin) {
    try {
      const adminSnap = await getDoc(doc(db, 'admins', uid));
      isAdmin = adminSnap.exists();
    } catch {
      isAdmin = false;
    }
  }

  return { isAdmin, preferences };
}

export async function saveUserPreferencesToFirestore(
  uid: string,
  prefs: UserPreferences
): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      defaultAspectRatio: prefs.defaultAspectRatio,
      defaultQuality: prefs.defaultQuality,
      preferredLanguage: prefs.preferredLanguage,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function saveVideoMetadataToFirestore(video: VideoRecord): Promise<void> {
  const path = `videos/${video.id}`;
  try {
    await setDoc(doc(db, 'videos', video.id), {
      id: video.id,
      ownerId: video.ownerId,
      title: video.title.slice(0, 120),
      prompt: video.prompt.slice(0, 4000),
      ...(video.negativePrompt ? { negativePrompt: video.negativePrompt.slice(0, 1000) } : {}),
      mode: video.mode,
      providerId: video.providerId,
      providerName: video.providerName,
      modelId: video.modelId,
      modelName: video.modelName,
      aspectRatio: video.aspectRatio,
      resolution: video.resolution,
      quality: video.quality,
      duration: video.duration,
      estimatedCostUsd: video.estimatedCostUsd,
      fileSizeBytes: video.fileSizeBytes,
      videoUrl: video.videoUrl,
      downloadUrl: video.downloadUrl,
      ...(video.thumbnailUrl ? { thumbnailUrl: video.thumbnailUrl } : {}),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function saveHistoryEntryToFirestore(entry: HistoryEntry): Promise<void> {
  const path = `generationHistory/${entry.id}`;
  try {
    await setDoc(doc(db, 'generationHistory', entry.id), {
      id: entry.id,
      ownerId: entry.ownerId,
      title: entry.title.slice(0, 120),
      prompt: entry.prompt.slice(0, 4000),
      mode: entry.mode,
      providerId: entry.providerId,
      providerName: entry.providerName,
      modelId: entry.modelId,
      modelName: entry.modelName,
      aspectRatio: entry.aspectRatio,
      resolution: entry.resolution,
      quality: entry.quality,
      duration: entry.duration,
      status: entry.status,
      estimatedCostUsd: entry.estimatedCostUsd,
      ...(entry.errorMessage ? { errorMessage: entry.errorMessage.slice(0, 1000) } : {}),
      ...(entry.videoId ? { videoId: entry.videoId } : {}),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateVideoThumbnailInFirestore(
  videoId: string,
  thumbnailUrl: string
): Promise<void> {
  const path = `videos/${videoId}`;
  try {
    await updateDoc(doc(db, 'videos', videoId), { thumbnailUrl });
  } catch {
    // Non-fatal if video doc isn't in Firestore yet
  }
}

export async function deleteVideoFromFirestore(videoId: string): Promise<void> {
  const path = `videos/${videoId}`;
  try {
    await deleteDoc(doc(db, 'videos', videoId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function deleteHistoryFromFirestore(entryId: string): Promise<void> {
  const path = `generationHistory/${entryId}`;
  try {
    await deleteDoc(doc(db, 'generationHistory', entryId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function saveProviderToggleToFirestore(
  providerId: ProviderId,
  enabled: boolean,
  adminUid: string
): Promise<void> {
  const path = `providers/${providerId}`;
  try {
    await setDoc(doc(db, 'providers', providerId), {
      providerId,
      enabled,
      updatedBy: adminUid,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function fetchUserVideosFromFirestore(
  uid: string,
  isAdmin: boolean
): Promise<VideoRecord[]> {
  const path = 'videos';
  try {
    const colRef = collection(db, 'videos');
    const q = isAdmin
      ? query(colRef, orderBy('createdAt', 'desc'), limit(100))
      : query(colRef, where('ownerId', '==', uid), orderBy('createdAt', 'desc'), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      const createdAtVal = data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : new Date().toISOString();
      return {
        ...data,
        createdAt: createdAtVal,
      } as VideoRecord;
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function fetchHistoryFromFirestore(
  uid: string,
  isAdmin: boolean
): Promise<HistoryEntry[]> {
  const path = 'generationHistory';
  try {
    const colRef = collection(db, 'generationHistory');
    const q = isAdmin
      ? query(colRef, orderBy('createdAt', 'desc'), limit(150))
      : query(colRef, where('ownerId', '==', uid), orderBy('createdAt', 'desc'), limit(150));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      const createdAtVal = data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : new Date().toISOString();
      return {
        ...data,
        createdAt: createdAtVal,
      } as HistoryEntry;
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function saveAutoProjectToFirestore(project: AutoProductionProject): Promise<void> {
  const projectPath = `autoProjects/${project.id}`;
  const projectRef = doc(db, 'autoProjects', project.id);

  const mutablePayload: Record<string, unknown> = {
    id: project.id,
    ownerId: project.ownerId,
    title: (project.title || project.config.topic || 'Untitled Project').slice(0, 200),
    topic: (project.config.topic || project.title || 'Untitled Topic').slice(0, 1000),
    language: project.config.language,
    category: (project.config.category || 'Awareness').slice(0, 64),
    visualStyle: (project.config.visualStyle || 'Cinematic').slice(0, 64),
    aspectRatio: project.config.aspectRatio,
    resolution: project.config.resolution,
    voiceId: (project.config.voiceId || 'en-female').slice(0, 32),
    musicMood: (project.config.musicMood || 'Inspirational').slice(0, 64),
    videoModelId: (project.config.videoModelId || 'gemini-omni-1.2-flash').slice(0, 128),
    imageModelId: (project.config.imageModelId || 'gemini-3.1-flash-lite-image').slice(0, 128),
    targetDurationSec: Math.max(5, Math.min(600, Math.round(project.config.targetDurationSec || 30))),
    sceneCount: Math.max(0, Math.min(30, project.scenes.length)),
    overallStatus: project.overallStatus,
    currentStage: project.currentStage,
    estimatedCostUsd: Math.max(0, Number(project.estimatedCostUsd) || 0),
    costApprovedByUser: Boolean(project.costApprovedByUser),
    ...(project.introduction ? { introduction: project.introduction.slice(0, 4000) } : {}),
    ...(project.storyline ? { storyline: project.storyline.slice(0, 8000) } : {}),
    ...(project.closingMessage ? { closingMessage: project.closingMessage.slice(0, 2000) } : {}),
    ...(project.callToAction ? { callToAction: project.callToAction.slice(0, 1000) } : {}),
    ...(project.finalVideoUrl ? { finalVideoUrl: project.finalVideoUrl.slice(0, 512) } : {}),
    ...(project.finalDownloadUrl ? { finalDownloadUrl: project.finalDownloadUrl.slice(0, 512) } : {}),
    ...(project.narrationMixUrl ? { narrationMixUrl: project.narrationMixUrl.slice(0, 512) } : {}),
    ...(project.subtitlesSrtUrl ? { subtitlesSrtUrl: project.subtitlesSrtUrl.slice(0, 512) } : {}),
    ...(project.musicAudioUrl ? { musicAudioUrl: project.musicAudioUrl.slice(0, 512) } : {}),
    ...(project.errorMessage ? { errorMessage: project.errorMessage.slice(0, 1000) } : {}),
  };

  try {
    const existingSnap = await getDoc(projectRef);
    if (!existingSnap.exists()) {
      await setDoc(projectRef, {
        ...mutablePayload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(projectRef, {
        ...mutablePayload,
        updatedAt: serverTimestamp(),
      });
    }

    const scenesCol = collection(db, 'autoProjects', project.id, 'scenes');
    const existingScenesSnap = await getDocs(scenesCol);
    const keepIds = new Set(project.scenes.map((s) => s.id));

    await Promise.all(
      existingScenesSnap.docs
        .filter((d) => !keepIds.has(d.id))
        .map((d) => deleteDoc(d.ref))
    );

    await Promise.all(
      project.scenes.map((scene) => {
        const safeDesc = (scene.description || scene.title || 'Scene visual').slice(0, 4000);
        const safePrompt = (scene.visualPrompt || safeDesc).slice(0, 4000);
        const safeNarration = (scene.narrationText || safeDesc).slice(0, 4000);
        return setDoc(doc(db, 'autoProjects', project.id, 'scenes', scene.id), {
          id: scene.id,
          projectId: project.id,
          ownerId: project.ownerId,
          sceneNumber: Math.max(1, Math.min(50, scene.sceneNumber)),
          title: (scene.title || `Scene ${scene.sceneNumber}`).slice(0, 200),
          description: safeDesc,
          visualPrompt: safePrompt,
          ...(scene.imagePrompt ? { imagePrompt: scene.imagePrompt.slice(0, 4000) } : {}),
          cameraMovement: (scene.cameraMovement || '').slice(0, 300),
          lighting: (scene.lighting || '').slice(0, 300),
          ...(scene.characterDescriptions
            ? { characterDescriptions: scene.characterDescriptions.slice(0, 2000) }
            : {}),
          narrationText: safeNarration,
          durationSec: Math.max(1, Math.min(60, Number(scene.durationSec) || 5)),
          transition: scene.transition,
          visualStatus: scene.visualStatus,
          voiceStatus: scene.voiceStatus,
          ...(scene.referenceImageUrl
            ? { referenceImageUrl: scene.referenceImageUrl.slice(0, 512) }
            : {}),
          ...(scene.sceneVideoUrl ? { sceneVideoUrl: scene.sceneVideoUrl.slice(0, 512) } : {}),
          ...(scene.voiceAudioUrl ? { voiceAudioUrl: scene.voiceAudioUrl.slice(0, 512) } : {}),
          updatedAt: serverTimestamp(),
        });
      })
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, projectPath);
  }
}

export async function fetchAutoProjectsFromFirestore(
  uid: string,
  isAdmin: boolean
): Promise<AutoProductionProject[]> {
  const path = 'autoProjects';
  try {
    const colRef = collection(db, 'autoProjects');
    const q = isAdmin
      ? query(colRef, orderBy('updatedAt', 'desc'), limit(40))
      : query(colRef, where('ownerId', '==', uid), orderBy('updatedAt', 'desc'), limit(40));
    const snap = await getDocs(q);

    const projects = await Promise.all(
      snap.docs.map(async (d) => {
        const data = d.data();
        const scenesSnap = await getDocs(
          query(collection(db, 'autoProjects', d.id, 'scenes'), orderBy('sceneNumber', 'asc'))
        );
        const scenes: AutoScene[] = scenesSnap.docs.map((sd) => {
          const s = sd.data();
          return {
            id: String(s.id ?? sd.id),
            sceneNumber: Number(s.sceneNumber ?? 1),
            title: String(s.title ?? 'Scene'),
            description: String(s.description ?? ''),
            visualPrompt: String(s.visualPrompt ?? ''),
            imagePrompt: String(s.imagePrompt ?? s.visualPrompt ?? ''),
            cameraMovement: String(s.cameraMovement ?? ''),
            lighting: String(s.lighting ?? ''),
            characterDescriptions: String(s.characterDescriptions ?? ''),
            narrationText: String(s.narrationText ?? ''),
            durationSec: Number(s.durationSec ?? 5),
            transition: (s.transition as AutoScene['transition']) ?? 'crossfade',
            generationStrategy: s.referenceImageUrl ? 'image-to-video' : 'text-to-video',
            visualStatus: (s.visualStatus as AutoScene['visualStatus']) ?? 'pending',
            voiceStatus: (s.voiceStatus as AutoScene['voiceStatus']) ?? 'pending',
            ...(s.referenceImageUrl ? { referenceImageUrl: String(s.referenceImageUrl) } : {}),
            ...(s.sceneVideoUrl ? { sceneVideoUrl: String(s.sceneVideoUrl) } : {}),
            ...(s.voiceAudioUrl ? { voiceAudioUrl: String(s.voiceAudioUrl) } : {}),
          };
        });

        const createdAtVal = data.createdAt?.toDate
          ? data.createdAt.toDate().toISOString()
          : new Date().toISOString();
        const updatedAtVal = data.updatedAt?.toDate
          ? data.updatedAt.toDate().toISOString()
          : createdAtVal;

        return {
          id: String(data.id ?? d.id),
          ownerId: String(data.ownerId ?? uid),
          title: String(data.title ?? 'Automated Video Project'),
          introduction: String(data.introduction ?? ''),
          storyline: String(data.storyline ?? ''),
          closingMessage: String(data.closingMessage ?? ''),
          callToAction: String(data.callToAction ?? ''),
          config: {
            topic: String(data.topic ?? data.title ?? ''),
            description: '',
            language: (data.language as AutoProductionProject['config']['language']) ?? 'en',
            category: (data.category as AutoProductionProject['config']['category']) ?? 'Awareness',
            targetDurationSec: Number(data.targetDurationSec ?? 30),
            aspectRatio:
              (data.aspectRatio as AutoProductionProject['config']['aspectRatio']) ?? '16:9',
            resolution:
              (data.resolution as AutoProductionProject['config']['resolution']) ?? '720p',
            visualStyle:
              (data.visualStyle as AutoProductionProject['config']['visualStyle']) ?? 'Cinematic',
            voiceId: (data.voiceId as AutoProductionProject['config']['voiceId']) ?? 'en-female',
            musicMood:
              (data.musicMood as AutoProductionProject['config']['musicMood']) ?? 'Inspirational',
            narrationVolume: 1.0,
            musicVolume: 0.25,
            videoModelId: String(data.videoModelId ?? 'gemini-omni-1.2-flash'),
            imageModelId: String(data.imageModelId ?? 'gemini-3.1-flash-lite-image'),
            useImageReference: true,
            subtitleSettings: {
              enabled: true,
              language: data.language === 'ta' ? 'ta' : data.language === 'bilingual' ? 'dual' : 'en',
              fontFamily: data.language === 'ta' ? 'Noto Sans Tamil' : 'Noto Sans',
              fontSize: 'medium',
              position: 'bottom',
            },
          },
          scenes,
          stageStates: {
            understanding_topic: 'completed',
            writing_story: scenes.length > 0 ? 'completed' : 'pending',
            creating_scene_prompts: scenes.length > 0 ? 'completed' : 'pending',
            generating_visuals:
              data.overallStatus === 'completed' ? 'completed' : 'pending',
            generating_voiceover:
              data.overallStatus === 'completed' ? 'completed' : 'pending',
            creating_music:
              data.overallStatus === 'completed' ? 'completed' : 'pending',
            editing_video:
              data.overallStatus === 'completed' ? 'completed' : 'pending',
            adding_subtitles:
              data.overallStatus === 'completed' ? 'completed' : 'pending',
            rendering_final:
              data.overallStatus === 'completed' ? 'completed' : 'pending',
            completed: data.overallStatus === 'completed' ? 'completed' : 'pending',
          },
          currentStage:
            (data.currentStage as AutoProductionProject['currentStage']) ?? 'understanding_topic',
          overallStatus:
            (data.overallStatus as AutoProductionProject['overallStatus']) ?? 'draft',
          statusMessage:
            data.overallStatus === 'completed' ? 'Final video ready' : 'Saved project',
          ...(data.errorMessage ? { errorMessage: String(data.errorMessage) } : {}),
          musicStatus: data.musicAudioUrl ? 'completed' : 'pending',
          ...(data.musicAudioUrl ? { musicAudioUrl: String(data.musicAudioUrl) } : {}),
          ...(data.finalVideoUrl ? { finalVideoUrl: String(data.finalVideoUrl) } : {}),
          ...(data.finalDownloadUrl ? { finalDownloadUrl: String(data.finalDownloadUrl) } : {}),
          ...(data.narrationMixUrl ? { narrationMixUrl: String(data.narrationMixUrl) } : {}),
          ...(data.subtitlesSrtUrl ? { subtitlesSrtUrl: String(data.subtitlesSrtUrl) } : {}),
          estimatedCostUsd: Number(data.estimatedCostUsd ?? 0),
          costApprovedByUser: Boolean(data.costApprovedByUser),
          supportsCancel: true,
          createdAt: createdAtVal,
          updatedAt: updatedAtVal,
        } satisfies AutoProductionProject;
      })
    );

    return projects;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function deleteAutoProjectFromFirestore(projectId: string): Promise<void> {
  const path = `autoProjects/${projectId}`;
  try {
    const scenesSnap = await getDocs(collection(db, 'autoProjects', projectId, 'scenes'));
    await Promise.all(scenesSnap.docs.map((d) => deleteDoc(d.ref)));
    await deleteDoc(doc(db, 'autoProjects', projectId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}
