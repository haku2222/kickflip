import React, { useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { GraphicsQuality, SettingsConfig, TimeOfDay } from '../game/types';
import { soundEngine } from '../game/audio';

interface SettingsPanelProps {
  settings: SettingsConfig;
  onChange: (next: SettingsConfig) => void;
  onResetData: () => void;
  onBack: () => void;
}

export const SettingsPanel: React.FC<SettingsPanelProps> = ({
  settings,
  onChange,
  onResetData,
  onBack,
}) => {
  const [confirmReset, setConfirmReset] = useState(false);

  const update = (patch: Partial<SettingsConfig>) => {
    onChange({ ...settings, ...patch });
  };

  const qualities: GraphicsQuality[] = ['low', 'medium', 'high'];
  const times: TimeOfDay[] = ['day', 'sunset', 'night'];

  return (
    <div className="fixed inset-0 z-30 bg-[#111111]/95 flex flex-col p-6 md:p-10 overflow-y-auto animate-kf-slide">
      <div className="max-w-4xl w-full mx-auto flex flex-col gap-8">
        <div className="flex items-center justify-between border-b border-[#F4F1E8]/20 pb-4">
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => {
                soundEngine.playUiClick();
                onBack();
              }}
              className="px-3 py-2 bg-[#303030] text-[#F4F1E8] hover:bg-[#D92332] transition-colors flex items-center gap-2 text-xs font-display font-bold tracking-wider"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>BACK</span>
            </button>
            <h2 className="font-display font-extrabold text-4xl sm:text-5xl tracking-wide text-[#F4F1E8]">
              SETTINGS
            </h2>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
          {/* Left: Graphics, Time, Audio, Camera */}
          <div className="flex flex-col gap-6">
            <div>
              <div className="text-xs font-mono-num text-[#F4F1E8]/60 mb-2">GRAPHICS QUALITY</div>
              <div className="grid grid-cols-3 border border-[#303030]">
                {qualities.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => {
                      soundEngine.playUiClick();
                      update({ graphicsQuality: q });
                    }}
                    className={`py-2.5 font-display font-bold text-sm uppercase tracking-wider transition-colors ${
                      settings.graphicsQuality === q
                        ? 'bg-[#D92332] text-[#F4F1E8]'
                        : 'bg-[#18181a] text-[#F4F1E8]/70 hover:text-[#F4F1E8]'
                    }`}
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="text-xs font-mono-num text-[#F4F1E8]/60 mb-2">TIME OF DAY</div>
              <div className="grid grid-cols-3 border border-[#303030]">
                {times.map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => {
                      soundEngine.playUiClick();
                      update({ timeOfDay: t });
                    }}
                    className={`py-2.5 font-display font-bold text-sm uppercase tracking-wider transition-colors ${
                      settings.timeOfDay === t
                        ? 'bg-[#D92332] text-[#F4F1E8]'
                        : 'bg-[#18181a] text-[#F4F1E8]/70 hover:text-[#F4F1E8]'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="flex justify-between text-xs font-mono-num text-[#F4F1E8]/80 mb-2">
                <span>CAMERA SENSITIVITY</span>
                <span>{settings.cameraSensitivity.toFixed(1)}×</span>
              </div>
              <input
                type="range"
                min="0.3"
                max="2.0"
                step="0.1"
                value={settings.cameraSensitivity}
                onChange={(e) => update({ cameraSensitivity: parseFloat(e.target.value) })}
                className="w-full accent-[#D92332]"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs font-mono-num text-[#F4F1E8]/80 mb-2">
                <span>SFX VOLUME</span>
                <span>{Math.round(settings.sfxVolume * 100)}%</span>
              </div>
              <input
                type="range"
                min="0"
                max="1"
                step="0.05"
                value={settings.sfxVolume}
                onChange={(e) => update({ sfxVolume: parseFloat(e.target.value) })}
                className="w-full accent-[#D92332]"
              />
            </div>

            <div className="pt-4 border-t border-[#303030]">
              {!confirmReset ? (
                <button
                  type="button"
                  onClick={() => setConfirmReset(true)}
                  className="px-4 py-2.5 bg-[#303030] hover:bg-[#D92332] text-[#F4F1E8] font-display font-bold text-sm tracking-wider transition-colors"
                >
                  RESET SAVE DATA
                </button>
              ) : (
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playUiClick();
                      onResetData();
                      setConfirmReset(false);
                    }}
                    className="px-4 py-2.5 bg-[#D92332] text-[#F4F1E8] font-display font-bold text-sm tracking-wider"
                  >
                    CONFIRM WIPE
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmReset(false)}
                    className="px-4 py-2.5 bg-[#303030] text-[#F4F1E8] font-display font-bold text-sm tracking-wider"
                  >
                    CANCEL
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Right: Controls Reference */}
          <div className="bg-[#18181a] border border-[#303030] p-5">
            <div className="font-display font-bold text-xl tracking-wider text-[#F4F1E8] mb-3">
              PC CONTROLS
            </div>
            <div className="space-y-2 text-xs font-mono-num text-[#F4F1E8]/85">
              <div className="flex justify-between py-1 border-b border-[#303030]">
                <span>ACCELERATE / BRAKE</span>
                <span className="text-[#F4F1E8]">W / S</span>
              </div>
              <div className="flex justify-between py-1 border-b border-[#303030]">
                <span>STEER LEFT / RIGHT</span>
                <span className="text-[#F4F1E8]">A / D</span>
              </div>
              <div className="flex justify-between py-1 border-b border-[#303030]">
                <span>SPRINT PUSH</span>
                <span className="text-[#F4F1E8]">SHIFT</span>
              </div>
              <div className="flex justify-between py-1 border-b border-[#303030]">
                <span>OLLIE</span>
                <span className="text-[#F4F1E8]">SPACE</span>
              </div>
              <div className="flex justify-between py-1 border-b border-[#303030]">
                <span>KICKFLIP / HEELFLIP</span>
                <span className="text-[#F4F1E8]">Q / E</span>
              </div>
              <div className="flex justify-between py-1 border-b border-[#303030]">
                <span>POP SHOVE-IT / 180 / 360</span>
                <span className="text-[#F4F1E8]">Z / X / C</span>
              </div>
              <div className="flex justify-between py-1 border-b border-[#303030]">
                <span>GRIND / MANUAL</span>
                <span className="text-[#F4F1E8]">R / F</span>
              </div>
              <div className="flex justify-between py-1 border-b border-[#303030]">
                <span>ORBIT CAMERA</span>
                <span className="text-[#F4F1E8]">MOUSE DRAG</span>
              </div>
              <div className="flex justify-between py-1">
                <span>PAUSE / CONTROLS</span>
                <span className="text-[#F4F1E8]">ESC / H</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
