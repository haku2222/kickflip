import React from 'react';
import { ArrowLeft } from 'lucide-react';
import { CustomizeConfig, DeckGraphicId } from '../game/types';
import { soundEngine } from '../game/audio';

interface CustomizePanelProps {
  customize: CustomizeConfig;
  onChange: (next: CustomizeConfig) => void;
  onBack: () => void;
}

const SHIRT_COLORS = [
  { name: 'Charcoal', hex: '#2A2C30' },
  { name: 'Ivory', hex: '#F4F1E8' },
  { name: 'Onyx', hex: '#18181b' },
  { name: 'Cherry', hex: '#D92332' },
  { name: 'Olive', hex: '#556b45' },
  { name: 'Cobalt', hex: '#2e5894' },
];

const PANTS_COLORS = [
  { name: 'Black Denim', hex: '#16171A' },
  { name: 'Slate Denim', hex: '#2B303A' },
  { name: 'Khaki', hex: '#a68d6b' },
  { name: 'Charcoal', hex: '#3e4246' },
  { name: 'Indigo', hex: '#243c63' },
];

const WHEEL_COLORS = [
  { name: 'Cherry Red', hex: '#D92332' },
  { name: 'Classic Bone', hex: '#F4F1E8' },
  { name: 'Urethane Gold', hex: '#e5a935' },
  { name: 'Street Black', hex: '#1b1b1e' },
  { name: 'Mint', hex: '#48a885' },
];

const SHOE_COLORS = [
  { name: 'Black Suede', hex: '#111111' },
  { name: 'Ivory Canvas', hex: '#EAE5D9' },
  { name: 'Cherry Red', hex: '#D92332' },
  { name: 'Charcoal', hex: '#383a3e' },
];

const DECK_GRAPHICS: { id: DeckGraphicId; label: string; accent: string }[] = [
  { id: 'cherry_bomb', label: 'CHERRY 02', accent: '#D92332' },
  { id: 'checker_99', label: 'CHECKER 99', accent: '#111111' },
  { id: 'concrete_wave', label: 'PACIFIC', accent: '#d9822b' },
  { id: 'skull_z', label: 'SKULL Z', accent: '#303030' },
  { id: 'ivory_stripe', label: 'IVORY STRIPE', accent: '#F4F1E8' },
];

export const CustomizePanel: React.FC<CustomizePanelProps> = ({
  customize,
  onChange,
  onBack,
}) => {
  const update = (patch: Partial<CustomizeConfig>) => {
    soundEngine.playUiClick();
    onChange({ ...customize, ...patch });
  };

  return (
    <div className="fixed inset-y-0 left-0 z-20 w-full sm:w-[400px] bg-[#111111]/94 border-r border-[#303030] flex flex-col justify-between p-6 overflow-y-auto animate-kf-slide">
      <div className="flex flex-col gap-6">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#F4F1E8]/20 pb-4">
          <h2 className="font-display font-extrabold text-3xl tracking-wide text-[#F4F1E8]">
            CUSTOMIZE
          </h2>
          <button
            type="button"
            onClick={() => {
              soundEngine.playUiClick();
              onBack();
            }}
            className="px-3 py-1.5 bg-[#303030] text-[#F4F1E8] hover:bg-[#D92332] transition-colors flex items-center gap-1.5 text-xs font-display font-bold tracking-wider"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>BACK</span>
          </button>
        </div>

        {/* T-Shirt Color */}
        <div>
          <div className="text-xs font-mono-num text-[#F4F1E8]/60 mb-2">OVERSIZED TEE</div>
          <div className="flex flex-wrap gap-2">
            {SHIRT_COLORS.map((c) => (
              <button
                key={c.hex}
                type="button"
                title={c.name}
                onClick={() => update({ shirtColor: c.hex })}
                className={`w-9 h-9 border-2 transition-transform ${
                  customize.shirtColor === c.hex
                    ? 'border-[#D92332] scale-110'
                    : 'border-[#303030] hover:border-[#F4F1E8]'
                }`}
                style={{ backgroundColor: c.hex }}
              />
            ))}
          </div>
        </div>

        {/* Wide Pants Color */}
        <div>
          <div className="text-xs font-mono-num text-[#F4F1E8]/60 mb-2">WIDE SKATE PANTS</div>
          <div className="flex flex-wrap gap-2">
            {PANTS_COLORS.map((c) => (
              <button
                key={c.hex}
                type="button"
                title={c.name}
                onClick={() => update({ pantsColor: c.hex })}
                className={`w-9 h-9 border-2 transition-transform ${
                  customize.pantsColor === c.hex
                    ? 'border-[#D92332] scale-110'
                    : 'border-[#303030] hover:border-[#F4F1E8]'
                }`}
                style={{ backgroundColor: c.hex }}
              />
            ))}
          </div>
        </div>

        {/* Shoe Color */}
        <div>
          <div className="text-xs font-mono-num text-[#F4F1E8]/60 mb-2">SKATE SHOES</div>
          <div className="flex flex-wrap gap-2">
            {SHOE_COLORS.map((c) => (
              <button
                key={c.hex}
                type="button"
                title={c.name}
                onClick={() => update({ shoeColor: c.hex })}
                className={`w-9 h-9 border-2 transition-transform ${
                  customize.shoeColor === c.hex
                    ? 'border-[#D92332] scale-110'
                    : 'border-[#303030] hover:border-[#F4F1E8]'
                }`}
                style={{ backgroundColor: c.hex }}
              />
            ))}
          </div>
        </div>

        {/* Deck Graphic */}
        <div>
          <div className="text-xs font-mono-num text-[#F4F1E8]/60 mb-2">DECK GRAPHIC</div>
          <div className="grid grid-cols-1 gap-1.5">
            {DECK_GRAPHICS.map((g) => {
              const active = customize.deckGraphic === g.id;
              return (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => update({ deckGraphic: g.id })}
                  className={`flex items-center justify-between px-3 py-2 border text-left transition-colors ${
                    active
                      ? 'bg-[#D92332] border-[#D92332] text-[#F4F1E8]'
                      : 'bg-[#18181a] border-[#303030] text-[#F4F1E8]/80 hover:border-[#F4F1E8]/40'
                  }`}
                >
                  <span className="font-display font-bold text-base tracking-wider">{g.label}</span>
                  <span
                    className="w-5 h-5 border border-[#F4F1E8]/40"
                    style={{ backgroundColor: g.accent }}
                  />
                </button>
              );
            })}
          </div>
        </div>

        {/* Wheel Color */}
        <div>
          <div className="text-xs font-mono-num text-[#F4F1E8]/60 mb-2">URETHANE WHEELS</div>
          <div className="flex flex-wrap gap-2">
            {WHEEL_COLORS.map((c) => (
              <button
                key={c.hex}
                type="button"
                title={c.name}
                onClick={() => update({ wheelColor: c.hex })}
                className={`w-9 h-9 border-2 transition-transform ${
                  customize.wheelColor === c.hex
                    ? 'border-[#D92332] scale-110'
                    : 'border-[#303030] hover:border-[#F4F1E8]'
                }`}
                style={{ backgroundColor: c.hex }}
              />
            ))}
          </div>
        </div>
      </div>

      <div className="pt-4 mt-6 border-t border-[#303030] text-xs font-mono-num text-[#F4F1E8]/55">
        DRAG RIGHT VIEWPORT TO ROTATE 3D PREVIEW · AUTO-SAVED
      </div>
    </div>
  );
};
