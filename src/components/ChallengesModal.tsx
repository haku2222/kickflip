import React from 'react';
import { ArrowLeft, Check, Play } from 'lucide-react';
import { CHALLENGES, ChallengeDef, SaveData } from '../game/types';
import { soundEngine } from '../game/audio';

interface ChallengesModalProps {
  saveData: SaveData;
  onStartChallenge: (c: ChallengeDef) => void;
  onBack: () => void;
}

export const ChallengesModal: React.FC<ChallengesModalProps> = ({
  saveData,
  onStartChallenge,
  onBack,
}) => {
  return (
    <div className="fixed inset-0 z-20 bg-[#111111]/92 flex flex-col p-6 md:p-10 overflow-y-auto animate-kf-slide">
      <div className="max-w-5xl w-full mx-auto flex flex-col gap-8">
        {/* Header */}
        <div className="flex items-center justify-between gap-4 border-b border-[#F4F1E8]/20 pb-4">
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
              CHALLENGES
            </h2>
          </div>

          <div className="text-sm font-mono-num text-[#F4F1E8]/80">
            {saveData.completedChallenges.length} / {CHALLENGES.length} COMPLETED
          </div>
        </div>

        {/* Editorial List */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {CHALLENGES.map((ch, idx) => {
            const done = saveData.completedChallenges.includes(ch.id);
            const best = saveData.challengeBestScores[ch.id] || 0;
            return (
              <div
                key={ch.id}
                className="bg-[#18181a] border border-[#303030] p-5 flex flex-col justify-between gap-4 hover:border-[#F4F1E8]/50 transition-colors"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 text-xs font-mono-num text-[#F4F1E8]/60 mb-1.5">
                    <span>
                      0{idx + 1}. {ch.districtLabel} · {ch.timeLimit}S
                    </span>
                    <span className={done ? 'text-[#F4F1E8] font-bold' : 'text-[#D92332] font-bold'}>
                      {done ? 'CLEARED' : 'OPEN'}
                    </span>
                  </div>
                  <h3 className="font-display font-extrabold text-2xl tracking-wide text-[#F4F1E8]">
                    {ch.title}
                  </h3>
                  <p className="text-sm text-[#F4F1E8]/75 mt-1.5 leading-relaxed">
                    {ch.description}
                  </p>
                </div>

                <div className="flex items-center justify-between gap-3 pt-3 border-t border-[#303030]">
                  <div className="text-xs font-mono-num text-[#F4F1E8]/70">
                    {best > 0 ? `BEST ${best.toLocaleString()} PTS` : ch.objectiveLabel}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playUiClick();
                      onStartChallenge(ch);
                    }}
                    className="px-4 py-2 bg-[#D92332] hover:bg-[#b81d2a] text-[#F4F1E8] font-display font-bold text-sm tracking-wider flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
                  >
                    {done ? <Check className="w-4 h-4" /> : <Play className="w-3.5 h-3.5" />}
                    <span>{done ? 'REPLAY' : 'START RUN'}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
