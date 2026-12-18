import React from 'react';
import { CHALLENGES, SaveData, TimeOfDay } from '../game/types';
import { soundEngine } from '../game/audio';

interface MainMenuProps {
  saveData: SaveData;
  onFreeSkate: () => void;
  onOpenChallenges: () => void;
  onOpenCustomize: () => void;
  onOpenSettings: () => void;
  onChangeTimeOfDay: (tod: TimeOfDay) => void;
}

export const MainMenu: React.FC<MainMenuProps> = ({
  saveData,
  onFreeSkate,
  onOpenChallenges,
  onOpenCustomize,
  onOpenSettings,
  onChangeTimeOfDay,
}) => {
  const menuItems = [
    { label: 'FREE SKATE', sub: 'Open City Roam', action: onFreeSkate },
    {
      label: 'CHALLENGES',
      sub: `${saveData.completedChallenges.length} / ${CHALLENGES.length} Cleared`,
      action: onOpenChallenges,
    },
    { label: 'CUSTOMIZE', sub: 'Deck & Streetwear', action: onOpenCustomize },
    { label: 'SETTINGS', sub: 'Graphics, Audio & Controls', action: onOpenSettings },
  ];

  const times: { id: TimeOfDay; label: string }[] = [
    { id: 'day', label: 'DAY' },
    { id: 'sunset', label: 'SUNSET' },
    { id: 'night', label: 'NIGHT' },
  ];

  return (
    <div className="fixed inset-0 z-10 pointer-events-none flex flex-col justify-between p-6 md:p-12">
      {/* Subtle directional gradient scrim on left for sharp typography contrast */}
      <div
        className="fixed inset-y-0 left-0 w-full md:w-[520px] pointer-events-none"
        style={{
          background:
            'linear-gradient(90deg, rgba(17,17,17,0.92) 0%, rgba(17,17,17,0.72) 65%, rgba(17,17,17,0) 100%)',
        }}
      />

      {/* Top Metadata Strip */}
      <div className="relative z-10 flex items-center justify-between gap-4 pointer-events-auto animate-kf-slide">
        <div className="flex items-center gap-3 text-xs font-mono-num tracking-wider text-[#F4F1E8]/80">
          <span>HIGH {saveData.highScore.toLocaleString()}</span>
          <span aria-hidden="true">·</span>
          <span>BEST COMBO {saveData.bestCombo.toLocaleString()}</span>
          <span aria-hidden="true">·</span>
          <span>TRICKS {saveData.totalTricks.toLocaleString()}</span>
        </div>

        <div className="flex items-center bg-[#111111] border border-[#303030]">
          {times.map((t) => {
            const active = saveData.settings.timeOfDay === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  soundEngine.unlock();
                  soundEngine.playUiClick();
                  onChangeTimeOfDay(t.id);
                }}
                className={`px-3 py-1.5 text-xs font-display font-bold tracking-wider transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-[#D92332] text-[#F4F1E8]'
                    : 'text-[#F4F1E8]/70 hover:text-[#F4F1E8] hover:bg-[#303030]/60'
                }`}
              >
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Console Title + Navigation */}
      <div className="relative z-10 my-auto max-w-md pointer-events-auto animate-kf-slide">
        <div className="mb-8">
          <div className="inline-block bg-[#D92332] px-2.5 py-0.5 text-[11px] font-bold tracking-[0.2em] text-[#F4F1E8] mb-2">
            OPEN-WORLD SKATEBOARDING
          </div>
          <h1 className="font-display font-extrabold text-[72px] sm:text-[96px] md:text-[116px] leading-[0.86] tracking-tight text-[#F4F1E8]">
            KICKFLIP
          </h1>
        </div>

        <nav className="flex flex-col border-t border-[#F4F1E8]/20">
          {menuItems.map((item) => (
            <button
              key={item.label}
              type="button"
              onClick={() => {
                soundEngine.unlock();
                soundEngine.playUiClick();
                item.action();
              }}
              className="group flex items-center justify-between py-4 px-2 border-b border-[#F4F1E8]/15 text-left transition-transform duration-150 hover:translate-x-2 focus-visible:outline-none focus-visible:bg-[#303030]"
            >
              <span className="flex items-center gap-3">
                <span className="w-2.5 h-6 bg-[#D92332] opacity-0 group-hover:opacity-100 transition-opacity" />
                <span className="font-display font-extrabold text-3xl sm:text-4xl tracking-wide text-[#F4F1E8] group-hover:text-[#D92332] transition-colors whitespace-nowrap">
                  {item.label}
                </span>
              </span>
              <span className="text-xs font-mono-num text-[#F4F1E8]/60 group-hover:text-[#F4F1E8] transition-colors whitespace-nowrap shrink-0">
                {item.sub}
              </span>
            </button>
          ))}
        </nav>
      </div>

      {/* Quiet Footer Hint */}
      <div className="relative z-10 flex items-center justify-between text-xs text-[#F4F1E8]/60 font-mono-num">
        <span>WASD MOVE · SPACE OLLIE · Q/E/Z/X/C TRICKS · R GRIND · F MANUAL</span>
      </div>
    </div>
  );
};
