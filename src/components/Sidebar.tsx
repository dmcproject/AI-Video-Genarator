import {
  AudioLines,
  Clapperboard,
  Cpu,
  Film,
  HelpCircle,
  History,
  Image as ImageIcon,
  KeyRound,
  LayoutDashboard,
  Music,
  Settings,
  Sparkles,
  Type,
  Wand2,
  X,
} from 'lucide-react';
import type { ComponentType } from 'react';
import type { DashboardSection } from '../shared/types.ts';

interface SidebarProps {
  activeSection: DashboardSection;
  onSelectSection: (section: DashboardSection) => void;
  videoCount: number;
  isAdmin: boolean;
  isOpenMobile: boolean;
  onCloseMobile: () => void;
}

interface NavItem {
  id: DashboardSection;
  label: string;
  icon: ComponentType<{ className?: string }>;
  count?: number;
  adminTag?: boolean;
}

export function Sidebar({
  activeSection,
  onSelectSection,
  videoCount,
  isAdmin,
  isOpenMobile,
  onCloseMobile,
}: SidebarProps) {
  const overviewItems: NavItem[] = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  ];

  const videoStudioItems: NavItem[] = [
    { id: 'auto-creator', label: 'Automatic AI Video Creator', icon: Wand2 },
    { id: 'text-to-video', label: 'Text to Video', icon: Type },
    { id: 'image-to-video', label: 'Image to Video', icon: Clapperboard },
  ];

  const creativeToolsItems: NavItem[] = [
    { id: 'image-generator', label: 'AI Image Generator', icon: ImageIcon },
    { id: 'prompt-enhancer', label: 'AI Prompt Enhancer', icon: Sparkles },
    { id: 'voice-generator', label: 'AI Voice Generator', icon: AudioLines },
    { id: 'background-music', label: 'Background Music', icon: Music },
  ];

  const libraryItems: NavItem[] = [
    { id: 'my-videos', label: 'My Videos', icon: Film, count: videoCount },
    { id: 'video-history', label: 'Video History', icon: History },
  ];

  const systemItems: NavItem[] = [
    { id: 'model-settings', label: 'AI Model Settings', icon: Cpu },
    { id: 'api-config', label: 'API Configuration', icon: KeyRound, adminTag: true },
    { id: 'user-settings', label: 'User Settings', icon: Settings },
    { id: 'help-center', label: 'Help Center', icon: HelpCircle },
  ];

  const handleNavClick = (section: DashboardSection) => {
    onSelectSection(section);
    onCloseMobile();
  };

  const renderGroup = (heading: string, items: NavItem[]) => (
    <div className="space-y-1">
      <div className="px-3 pb-1 text-xs font-medium text-slate-500">{heading}</div>
      {items.map((item) => {
        const Icon = item.icon;
        const isActive = activeSection === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => handleNavClick(item.id)}
            className={`w-full flex items-center justify-between gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 ${
              isActive
                ? 'bg-gradient-to-r from-indigo-600/25 via-violet-600/15 to-transparent text-white border border-sky-500/30'
                : 'text-slate-400 hover:text-slate-100 hover:bg-white/[0.04] border border-transparent'
            }`}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <Icon
                className={`w-4 h-4 shrink-0 ${isActive ? 'text-sky-400' : 'text-slate-400'}`}
              />
              <span className="truncate">{item.label}</span>
            </span>
            {typeof item.count === 'number' && item.count > 0 && (
              <span className="text-xs font-mono tabular-nums text-slate-400 shrink-0">
                {item.count}
              </span>
            )}
            {item.adminTag && (
              <span className="text-[11px] font-medium text-slate-500 shrink-0">
                {isAdmin ? 'Admin' : 'Locked'}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#070A12] border-r border-white/[0.08]">
      <div className="h-16 px-5 flex items-center justify-between border-b border-white/[0.08] shrink-0">
        <button
          type="button"
          onClick={() => handleNavClick('dashboard')}
          className="flex items-center gap-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 rounded-md"
        >
          <span className="w-7 h-7 rounded-lg bg-gradient-to-br from-sky-500 via-indigo-600 to-violet-600 flex items-center justify-center shrink-0">
            <Film className="w-4 h-4 text-white" />
          </span>
          <span className="font-display text-base font-bold tracking-tight text-white whitespace-nowrap shrink-0">
            AI VIDEO STUDIO
          </span>
        </button>

        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation menu"
          className="lg:hidden p-2 -mr-2 text-slate-400 hover:text-white rounded-lg"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5" aria-label="Main navigation">
        {renderGroup('Overview', overviewItems)}
        {renderGroup('Video Studio', videoStudioItems)}
        {renderGroup('Creative Suite', creativeToolsItems)}
        {renderGroup('Library', libraryItems)}
        {renderGroup('System & Admin', systemItems)}
      </nav>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block w-64 shrink-0 h-screen sticky top-0">
        {sidebarContent}
      </aside>

      {isOpenMobile && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/75 backdrop-blur-xs"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative w-72 max-w-[85vw] h-full z-10">{sidebarContent}</div>
        </div>
      )}
    </>
  );
}
