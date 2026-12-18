import React from 'react';
import { TimeOfDay } from '../game/types';
import { soundEngine } from '../game/audio';

interface PauseMenuProps {
  timeOfDay: TimeOfDay;
  onResume: () => void;
  onResetSpot: () => void;
  onWarpDistrict: (pos: [number, number, number], yaw: number) => void;
  onChangeTimeOfDay: (tod: TimeOfDay) => void;
  onOpenSettings: () => void;
  onQuitToMenu: () => void;
}

const DISTRICTS: { label: string; pos: [number, number, number]; yaw: number }[] = [
  { label: 'DOWNTOWN', pos: [-36, 0.25, -42], yaw: 0 },
  { label: 'SKATE PARK', pos: [62, 0.1, -60], yaw: Math.PI * 0.5 },
  { label: 'SCHOOL & PLAZA', pos: [-48, 0.15, 48], yaw: 0 },
  { label: 'UNDERGROUND GARAGE', pos: [56, -2.9, 52], yaw: 0 },
  { label: 'COASTAL ROAD', pos: [140, 0.15, -20], yaw: 0 },
];

export const PauseMenu: React.FC<PauseMenuProps> = ({
  timeOfDay,
  onResume,
  onResetSpot,
  onWarpDistrict,
  onChangeTimeOfDay,
  onOpenSettings,
  onQuitToMenu,
}) => {
  const times: TimeOfDay[] = ['day', 'sunset', 'night'];

  return (
    <div className="fixed inset-0 z-20 bg-[#111111]/88 flex items-center justify-center p-6">
      <div className="bg-[#111111] border-2 border-[#F4F1E8]/25 max-w-md w-full p-6 flex flex-col gap-5 animate-kf-pop">
        <div className="flex items-center justify-between border-b border-[#303030] pb-3">
          <h2 className="font-display font-extrabold text-4xl tracking-wide text-[#F4F1E8]">
            PAUSED
          </h2>
          <div className="flex border border-[#303030]">
            {times.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => {
                  soundEngine.playUiClick();
                  onChangeTimeOfDay(t);
                }}
                className={`px-2.5 py-1 text-[11px] font-display font-bold uppercase tracking-wider ${
                  timeOfDay === t
                    ? 'bg-[#D92332] text-[#F4F1E8]'
                    : 'text-[#F4F1E8]/60 hover:text-[#F4F1E8]'
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <button
            type="button"
            onClick={() => {
              soundEngine.playUiClick();
              onResume();
            }}
            className="w-full py-3 bg-[#D92332] hover:bg-[#b81d2a] text-[#F4F1E8] font-display font-extrabold text-xl tracking-wider transition-colors"
          >
            RESUME
          </button>
          <button
            type="button"
            onClick={() => {
              soundEngine.playUiClick();
              onResetSpot();
            }}
            className="w-full py-2.5 bg-[#303030] hover:bg-[#444444] text-[#F4F1E8] font-display font-bold text-lg tracking-wider transition-colors"
          >
            RESET SKATER SPOT
          </button>
          <button
            type="button"
            onClick={() => {
              soundEngine.playUiClick();
              onOpenSettings();
            }}
            className="w-full py-2.5 bg-[#1a1a1c] border border-[#303030] hover:border-[#F4F1E8]/40 text-[#F4F1E8] font-display font-bold text-lg tracking-wider transition-colors"
          >
            SETTINGS
          </button>
          <button
            type="button"
            onClick={() => {
              soundEngine.playUiClick();
              onQuitToMenu();
            }}
            className="w-full py-2.5 bg-[#1a1a1c] border border-[#303030] hover:border-[#D92332] text-[#F4F1E8]/80 hover:text-[#D92332] font-display font-bold text-lg tracking-wider transition-colors"
          >
            MAIN MENU
          </button>
        </div>

        {/* Fast District Drop-in */}
        <div className="pt-3 border-t border-[#303030]">
          <div className="text-[11px] font-mono-num text-[#F4F1E8]/55 mb-2">
            QUICK SPOT TRAVEL
          </div>
          <div className="flex flex-wrap gap-1.5">
            {DISTRICTS.map((d) => (
              <button
                key={d.label}
                type="button"
                onClick={() => {
                  soundEngine.playUiClick();
                  onWarpDistrict(d.pos, d.yaw);
                }}
                className="px-2.5 py-1 bg-[#1e1e21] border border-[#303030] hover:border-[#D92332] text-[11px] font-display font-bold tracking-wider text-[#F4F1E8]"
              >
                {d.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
