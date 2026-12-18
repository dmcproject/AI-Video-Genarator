import type { User } from 'firebase/auth';
import { LogIn, LogOut, Menu, Plus, ShieldCheck } from 'lucide-react';
import type { DashboardSection } from '../shared/types.ts';

interface HeaderProps {
  activeSection: DashboardSection;
  user: User | null;
  isAdmin: boolean;
  authLoading: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
  onOpenMobileMenu: () => void;
  onNewVideo: () => void;
}

const SECTION_TITLES: Record<DashboardSection, string> = {
  dashboard: 'Dashboard',
  'auto-creator': 'Automatic AI Video Creator',
  'text-to-video': 'Text to Video',
  'image-to-video': 'Image to Video',
  'image-generator': 'AI Image Generator',
  'prompt-enhancer': 'AI Prompt Enhancer',
  'voice-generator': 'AI Voice Generator',
  'background-music': 'Background Music',
  'my-videos': 'My Videos',
  'video-history': 'Video History',
  'model-settings': 'AI Model Settings',
  'api-config': 'API Configuration',
  'user-settings': 'User Settings',
  'help-center': 'Help Center',
};

export function Header({
  activeSection,
  user,
  isAdmin,
  authLoading,
  onSignIn,
  onSignOut,
  onOpenMobileMenu,
  onNewVideo,
}: HeaderProps) {
  return (
    <header className="h-16 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4 border-b border-white/[0.08] bg-[#070911]/90 backdrop-blur-md sticky top-0 z-30">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="lg:hidden p-2 -ml-2 rounded-lg text-slate-300 hover:text-white hover:bg-white/[0.06] min-h-[44px] min-w-[44px] flex items-center justify-center"
        >
          <Menu className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-2 text-sm min-w-0">
          <span className="text-slate-500 hidden sm:inline whitespace-nowrap shrink-0">
            AI Video Studio
          </span>
          <span className="text-slate-600 hidden sm:inline" aria-hidden="true">
            /
          </span>
          <h1 className="font-display text-base sm:text-lg font-semibold text-white truncate">
            {SECTION_TITLES[activeSection]}
          </h1>
        </div>
      </div>

      <div className="flex items-center gap-3 shrink-0">
        {activeSection !== 'text-to-video' && activeSection !== 'image-to-video' && (
          <button
            type="button"
            onClick={onNewVideo}
            className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold text-white bg-gradient-to-r from-sky-500 via-indigo-600 to-violet-600 hover:from-sky-400 hover:to-violet-500 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Create Video</span>
          </button>
        )}

        {authLoading ? (
          <span className="text-xs text-slate-500 whitespace-nowrap">Checking session…</span>
        ) : user ? (
          <div className="flex items-center gap-2.5">
            <div className="hidden md:flex flex-col items-end">
              <span className="text-xs font-medium text-slate-200 max-w-[160px] truncate flex items-center gap-1">
                {isAdmin && <ShieldCheck className="w-3.5 h-3.5 text-sky-400 shrink-0" />}
                <span>{user.displayName || user.email}</span>
              </span>
              <span className="text-[11px] text-slate-500">
                {isAdmin ? 'Administrator' : 'Creator'}
              </span>
            </div>
            <button
              type="button"
              onClick={onSignOut}
              title="Sign out"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-slate-300 bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] transition-colors whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={onSignIn}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold text-white bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.12] transition-colors whitespace-nowrap shrink-0"
          >
            <LogIn className="w-3.5 h-3.5 text-sky-400" />
            <span>Sign In with Google</span>
          </button>
        )}
      </div>
    </header>
  );
}
