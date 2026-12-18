import type { User } from 'firebase/auth';
import { CheckCircle2, LogIn, LogOut, Save, ShieldCheck, User as UserIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import type {
  AspectRatioOption,
  UserPreferences,
  VideoQualityOption,
} from '../shared/types.ts';

interface UserSettingsViewProps {
  user: User | null;
  isAdmin: boolean;
  preferences: UserPreferences;
  onSavePreferences: (prefs: UserPreferences) => Promise<void>;
  onSignIn: () => void;
  onSignOut: () => void;
}

export function UserSettingsView({
  user,
  isAdmin,
  preferences,
  onSavePreferences,
  onSignIn,
  onSignOut,
}: UserSettingsViewProps) {
  const [draft, setDraft] = useState<UserPreferences>(preferences);
  const [isSaving, setIsSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    setDraft(preferences);
  }, [preferences]);

  const handleSave = async () => {
    setIsSaving(true);
    setSavedNotice(false);
    try {
      await onSavePreferences(draft);
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 2500);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-6 max-w-3xl">
      {/* Account Card */}
      <section className="rounded-2xl border border-white/[0.08] bg-[#0B0F1A] p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            {user?.photoURL ? (
              <img
                src={user.photoURL}
                alt={user.displayName || 'Profile'}
                referrerPolicy="no-referrer"
                className="w-12 h-12 rounded-xl object-cover border border-white/[0.12]"
              />
            ) : (
              <div className="w-12 h-12 rounded-xl bg-white/[0.06] border border-white/[0.1] flex items-center justify-center">
                <UserIcon className="w-5 h-5 text-sky-400" />
              </div>
            )}
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-display text-base font-semibold text-white">
                  {user ? user.displayName || 'Authenticated Creator' : 'Guest Session'}
                </h2>
                {isAdmin && (
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-sky-400">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>Admin</span>
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                {user
                  ? user.email
                  : 'Sign in with Google to sync preferences, video history, and studio assets across devices.'}
              </p>
            </div>
          </div>

          {user ? (
            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-medium text-slate-200 bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.09] whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onSignIn}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold text-white bg-gradient-to-r from-sky-500 to-indigo-600 hover:from-sky-400 hover:to-indigo-500 whitespace-nowrap shrink-0"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>Sign In with Google</span>
            </button>
          )}
        </div>
      </section>

      {/* Studio Preferences */}
      <section className="rounded-2xl border border-white/[0.08] bg-[#0B0F1A] p-6 space-y-5">
        <div>
          <h3 className="font-display text-base font-semibold text-white">
            Default Studio Preferences
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            {user
              ? 'Synced to your private Firestore profile across sessions.'
              : 'Sign in to save these defaults permanently to your profile.'}
          </p>
        </div>

        <div className="space-y-4">
          <div>
            <span className="block text-xs font-medium text-slate-300 mb-2">
              Default Aspect Ratio
            </span>
            <div className="grid grid-cols-3 gap-2.5">
              {(['16:9', '9:16', '1:1'] as AspectRatioOption[]).map((ratio) => (
                <button
                  key={ratio}
                  type="button"
                  onClick={() => setDraft((d) => ({ ...d, defaultAspectRatio: ratio }))}
                  className={`py-2.5 px-3 rounded-xl border text-xs font-medium transition-colors ${
                    draft.defaultAspectRatio === ratio
                      ? 'bg-sky-500/20 border-sky-400 text-white'
                      : 'bg-[#060911] border-white/[0.09] text-slate-300 hover:border-white/[0.2]'
                  }`}
                >
                  {ratio === '16:9'
                    ? 'Landscape (16:9)'
                    : ratio === '9:16'
                      ? 'Portrait (9:16)'
                      : 'Square (1:1)'}
                </button>
              ))}
            </div>
          </div>

          <div>
            <span className="block text-xs font-medium text-slate-300 mb-2">
              Default Quality Tier
            </span>
            <div className="grid grid-cols-3 gap-2.5">
              {(['Standard', 'High', 'Ultra'] as VideoQualityOption[]).map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => setDraft((d) => ({ ...d, defaultQuality: q }))}
                  className={`py-2.5 px-3 rounded-xl border text-xs font-medium transition-colors ${
                    draft.defaultQuality === q
                      ? 'bg-sky-500/20 border-sky-400 text-white'
                      : 'bg-[#060911] border-white/[0.09] text-slate-300 hover:border-white/[0.2]'
                  }`}
                >
                  {q}
                </button>
              ))}
            </div>
          </div>

          <div>
            <span className="block text-xs font-medium text-slate-300 mb-2">
              Preferred Prompt Language
            </span>
            <div className="grid grid-cols-2 gap-2.5">
              {(
                [
                  ['en', 'English'],
                  ['ta', 'Tamil (தமிழ்)'],
                ] as Array<['en' | 'ta', string]>
              ).map(([lang, label]) => (
                <button
                  key={lang}
                  type="button"
                  onClick={() => setDraft((d) => ({ ...d, preferredLanguage: lang }))}
                  className={`py-2.5 px-3 rounded-xl border text-xs font-medium transition-colors ${
                    draft.preferredLanguage === lang
                      ? 'bg-sky-500/20 border-sky-400 text-white'
                      : 'bg-[#060911] border-white/[0.09] text-slate-300 hover:border-white/[0.2]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <label className="flex items-center justify-between gap-4 pt-2 border-t border-white/[0.07] cursor-pointer">
            <div>
              <p className="text-xs font-medium text-slate-200">
                Auto-Capture Video Thumbnails
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Automatically save a JPEG preview frame when a generated video loads in the player.
              </p>
            </div>
            <input
              type="checkbox"
              checked={draft.autoCaptureThumbnails}
              onChange={(e) =>
                setDraft((d) => ({ ...d, autoCaptureThumbnails: e.target.checked }))
              }
              className="w-4 h-4 accent-sky-500 rounded"
            />
          </label>
        </div>

        <div className="flex items-center justify-between gap-3 pt-3 border-t border-white/[0.07]">
          <div className="text-xs text-emerald-400 flex items-center gap-1.5">
            {savedNotice && (
              <>
                <CheckCircle2 className="w-4 h-4" />
                <span>Preferences saved</span>
              </>
            )}
          </div>
          <button
            type="button"
            disabled={isSaving}
            onClick={() => void handleSave()}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold text-white bg-gradient-to-r from-sky-500 to-indigo-600 hover:from-sky-400 hover:to-indigo-500 disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{isSaving ? 'Saving…' : 'Save Preferences'}</span>
          </button>
        </div>
      </section>
    </div>
  );
}
