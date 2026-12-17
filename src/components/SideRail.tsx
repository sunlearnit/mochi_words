import { User } from 'firebase/auth';
import {
  BookOpen,
  Gamepad2,
  GraduationCap,
  HelpCircle,
  Home,
  Layers,
  LogIn,
  LogOut,
  Plus,
} from 'lucide-react';
import { ActiveTab } from '../types';

interface SideRailProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  onQuickAddWords: () => void;
  user: User | null;
  authReady: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
}

const NAV_ITEMS: { id: ActiveTab; label: string; icon: typeof Home }[] = [
  { id: 'create', label: 'Dashboard', icon: Home },
  { id: 'decks', label: 'Word Bank', icon: BookOpen },
  { id: 'flashcards', label: 'Flashcards', icon: Layers },
  { id: 'quiz', label: 'IELTS Quiz', icon: HelpCircle },
  { id: 'games', label: 'Mini Games', icon: Gamepad2 },
];

export function SideRail({
  activeTab,
  onSelectTab,
  onQuickAddWords,
  user,
  authReady,
  onSignIn,
  onSignOut,
}: SideRailProps) {
  const initials = (user?.displayName || 'MW')
    .split(' ')
    .map((s) => s[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <>
      {/* Desktop Left Slim Circular Icon Rail */}
      <aside
        aria-label="Primary navigation"
        className="hidden lg:flex flex-col items-center justify-between w-[84px] shrink-0 py-7 border-r border-[#EFF2EC] bg-white"
      >
        {/* Top Brand Emblem */}
        <button
          type="button"
          onClick={() => onSelectTab('create')}
          title="MochiWords IELTS"
          className="w-12 h-12 rounded-full border-[1.5px] border-[#1A1C1A] flex items-center justify-center text-[#1A1C1A] hover:bg-[#CBE5B4] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1A1C1A]"
        >
          <GraduationCap className="w-5 h-5" aria-hidden="true" />
        </button>

        {/* Middle Action + Nav Circles */}
        <div className="flex flex-col items-center gap-3.5">
          <button
            type="button"
            onClick={onQuickAddWords}
            title="Add new IELTS words"
            aria-label="Add new IELTS words"
            className="w-12 h-12 rounded-full bg-[#1A1C1A] text-white flex items-center justify-center hover:bg-[#333833] transition-transform active:scale-95 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1A1C1A]"
          >
            <Plus className="w-5 h-5" aria-hidden="true" />
          </button>

          <nav className="flex flex-col items-center gap-3 pt-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectTab(item.id)}
                  title={item.label}
                  aria-label={item.label}
                  aria-current={isActive ? 'page' : undefined}
                  className={`w-12 h-12 rounded-full flex items-center justify-center transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1A1C1A] ${
                    isActive
                      ? 'bg-[#CBE5B4] text-[#1A1C1A]'
                      : 'bg-[#F6F8F4] text-[#5B615A] hover:bg-[#EAF4E2] hover:text-[#1A1C1A]'
                  }`}
                >
                  <Icon className="w-5 h-5" aria-hidden="true" />
                </button>
              );
            })}
          </nav>
        </div>

        {/* Bottom Auth / Profile Circle */}
        <div className="flex flex-col items-center gap-3">
          {!authReady ? (
            <div className="w-11 h-11 rounded-full bg-[#F2F4F0]" aria-hidden="true" />
          ) : user ? (
            <>
              <button
                type="button"
                onClick={onSignOut}
                title="Sign out"
                aria-label="Sign out"
                className="w-10 h-10 rounded-full bg-[#F6F8F4] text-[#5B615A] hover:bg-[#FCE2E8] hover:text-[#9A243C] flex items-center justify-center transition-colors cursor-pointer"
              >
                <LogOut className="w-4 h-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={onSignOut}
                title={`Signed in as ${user.displayName || user.email || 'Learner'}`}
                className="w-11 h-11 rounded-full overflow-hidden border-2 border-[#CBE5B4] bg-[#1A1C1A] text-white text-xs font-bold flex items-center justify-center cursor-pointer"
              >
                {user.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt={user.displayName || 'User profile'}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <span>{initials}</span>
                )}
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={onSignIn}
              title="Sign in with Google to save decks"
              aria-label="Sign in with Google"
              className="w-11 h-11 rounded-full bg-[#F6F8F4] border border-[#E2E7DE] text-[#1A1C1A] hover:bg-[#CBE5B4] flex items-center justify-center transition-colors cursor-pointer"
            >
              <LogIn className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </aside>

      {/* Mobile / Tablet Compact Top Bar */}
      <header className="lg:hidden sticky top-0 z-30 bg-white/95 backdrop-blur-sm border-b border-[#EFF2EC] px-4 py-3 flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => onSelectTab('create')}
          className="inline-flex items-center gap-2 font-display text-lg font-bold text-[#1A1C1A] whitespace-nowrap shrink-0 cursor-pointer"
        >
          <span className="w-8 h-8 rounded-full border border-[#1A1C1A] flex items-center justify-center">
            <GraduationCap className="w-4 h-4" aria-hidden="true" />
          </span>
          <span>MochiWords</span>
        </button>

        <nav className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {NAV_ITEMS.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`px-3 py-1.5 min-h-[36px] rounded-full text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-[#CBE5B4] text-[#1A1C1A]'
                    : 'bg-[#F6F8F4] text-[#5B615A] hover:text-[#1A1C1A]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="shrink-0">
          {user ? (
            <button
              type="button"
              onClick={onSignOut}
              className="px-3 py-1.5 min-h-[36px] rounded-full bg-[#F6F8F4] text-xs font-semibold text-[#1A1C1A] whitespace-nowrap cursor-pointer"
            >
              Sign out
            </button>
          ) : (
            <button
              type="button"
              onClick={onSignIn}
              className="px-3.5 py-1.5 min-h-[36px] rounded-full bg-[#1A1C1A] text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
            >
              Sign in
            </button>
          )}
        </div>
      </header>
    </>
  );
}
