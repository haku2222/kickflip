import React, { useEffect, useState } from 'react';
import { Pause, RotateCcw, HelpCircle } from 'lucide-react';
import { CHALLENGES, HudSnapshot } from '../game/types';
import { KickflipEngine } from '../game/engine';
import { Minimap } from './Minimap';
import { MobileControls } from './MobileControls';

interface GameHUDProps {
  hud: HudSnapshot;
  engine: KickflipEngine | null;
  onPause: () => void;
  onRetryChallenge: (challengeId: string) => void;
  onExitToChallenges: () => void;
}

export const GameHUD: React.FC<GameHUDProps> = ({
  hud,
  engine,
  onPause,
  onRetryChallenge,
  onExitToChallenges,
}) => {
  const [showHelp, setShowHelp] = useState(false);
  const [isTouchDevice, setIsTouchDevice] = useState(false);

  useEffect(() => {
    const checkTouch = () => {
      const coarse = window.matchMedia?.('(pointer: coarse)').matches;
      setIsTouchDevice(Boolean(coarse || navigator.maxTouchPoints > 0 || window.innerWidth < 820));
    };
    checkTouch();
    window.addEventListener('resize', checkTouch);
    return () => window.removeEventListener('resize', checkTouch);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'KeyH') {
        setShowHelp((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const activeChallenge = hud.challengeId
    ? CHALLENGES.find((c) => c.id === hud.challengeId)
    : null;

  return (
    <div className="fixed inset-0 z-10 pointer-events-none select-none">
      {/* TOP ROW */}
      <div className="flex items-start justify-between p-4 sm:p-6 gap-4">
        {/* Top-Left: Current Score + Challenge Objective */}
        <div className="flex flex-col gap-2 pointer-events-auto">
          <div className="bg-[#111111]/90 border border-[#303030] px-4 py-2.5 min-w-[168px]">
            <div className="text-[11px] font-mono-num tracking-wider text-[#F4F1E8]/60">
              SCORE · BEST {hud.highScore.toLocaleString()}
            </div>
            <div className="font-display font-extrabold text-3xl sm:text-4xl leading-none text-[#F4F1E8] tabular-nums mt-0.5">
              {hud.score.toLocaleString()}
            </div>
          </div>

          {activeChallenge && (
            <div className="bg-[#111111]/92 border border-[#D92332] px-3.5 py-2 max-w-[270px]">
              <div className="flex items-center justify-between gap-4">
                <span className="font-display font-bold text-sm tracking-wider text-[#D92332]">
                  {activeChallenge.title}
                </span>
                <span className="font-mono-num text-sm font-bold text-[#F4F1E8]">
                  {hud.challengeTimeLeft}S
                </span>
              </div>
              <div className="text-xs text-[#F4F1E8]/85 mt-1">{hud.challengeProgressText}</div>
            </div>
          )}
        </div>

        {/* Top-Center: Active Trick & Combo */}
        <div className="flex-1 flex flex-col items-center pt-1">
          {hud.comboState === 'active' && hud.comboTricks.length > 0 && (
            <div key={hud.comboTricks.length} className="animate-kf-pop text-center">
              <div className="bg-[#111111]/90 border border-[#F4F1E8]/25 px-4 py-1.5">
                <div className="font-display font-extrabold text-2xl sm:text-3xl tracking-wide text-[#F4F1E8] tabular-nums">
                  {hud.comboPoints.toLocaleString()}
                  {hud.comboMultiplier > 1 && (
                    <span className="text-[#D92332] ml-2">×{hud.comboMultiplier}</span>
                  )}
                </div>
                <div className="text-xs font-mono-num tracking-wider text-[#F4F1E8]/80 uppercase">
                  {hud.comboTricks.slice(-4).join(' + ')}
                </div>
              </div>
            </div>
          )}

          {hud.comboState === 'landed' && (
            <div className="animate-kf-pop bg-[#F4F1E8] text-[#111111] px-4 py-1 font-display font-extrabold text-xl tracking-wider tabular-nums">
              +{hud.lastBankedPoints.toLocaleString()} LANDED
            </div>
          )}

          {hud.comboState === 'bailed' && (
            <div className="animate-kf-pop bg-[#D92332] text-[#F4F1E8] px-4 py-1 font-display font-extrabold text-xl tracking-wider">
              BAIL — COMBO LOST
            </div>
          )}
        </div>

        {/* Top-Right: Minimap + Pause */}
        <div className="flex items-start gap-2 pointer-events-auto">
          <button
            type="button"
            onClick={onPause}
            aria-label="Pause Game"
            className="w-10 h-10 bg-[#111111]/90 border border-[#303030] flex items-center justify-center text-[#F4F1E8] hover:border-[#D92332] hover:text-[#D92332] transition-colors"
          >
            <Pause className="w-4 h-4" />
          </button>
          <div className="hidden sm:block">
            <Minimap
              playerX={hud.playerX}
              playerZ={hud.playerZ}
              playerYaw={hud.playerYaw}
              districtName={hud.districtName}
              activeChallengeId={hud.challengeId}
            />
          </div>
        </div>
      </div>

      {/* Challenge Complete / Failed Center Banner */}
      {(hud.challengeCompleted || hud.challengeFailed) && activeChallenge && (
        <div className="fixed inset-x-0 top-1/3 z-30 flex justify-center px-4 pointer-events-auto">
          <div className="bg-[#111111] border-2 border-[#F4F1E8] p-6 max-w-md w-full animate-kf-pop">
            <div
              className={`font-display font-extrabold text-4xl tracking-wide ${
                hud.challengeCompleted ? 'text-[#F4F1E8]' : 'text-[#D92332]'
              }`}
            >
              {hud.challengeCompleted ? 'CHALLENGE CLEARED' : 'TIME UP'}
            </div>
            <p className="text-sm text-[#F4F1E8]/80 mt-2">{activeChallenge.title}</p>
            <div className="flex items-center gap-3 mt-5">
              <button
                type="button"
                onClick={() => onRetryChallenge(activeChallenge.id)}
                className="flex-1 bg-[#D92332] text-[#F4F1E8] py-2.5 px-4 font-display font-bold text-lg tracking-wider hover:bg-[#b81d2a] transition-colors"
              >
                RETRY RUN
              </button>
              <button
                type="button"
                onClick={onExitToChallenges}
                className="flex-1 bg-[#303030] text-[#F4F1E8] py-2.5 px-4 font-display font-bold text-lg tracking-wider hover:bg-[#444444] transition-colors"
              >
                CHALLENGES
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bottom-Right: Speedometer + Stance + Optional Controls Guide */}
      {!isTouchDevice && (
        <div className="fixed bottom-5 right-6 flex flex-col items-end gap-2 pointer-events-auto">
          {showHelp && (
            <div className="bg-[#111111]/95 border border-[#303030] p-3.5 text-xs font-mono-num text-[#F4F1E8]/90 w-64 space-y-1">
              <div className="flex justify-between"><span>PUSH / BRAKE</span><span>W / S</span></div>
              <div className="flex justify-between"><span>CARVE</span><span>A / D</span></div>
              <div className="flex justify-between"><span>BOOST</span><span>SHIFT</span></div>
              <div className="flex justify-between"><span>OLLIE</span><span>SPACE</span></div>
              <div className="flex justify-between"><span>KICK / HEEL</span><span>Q / E</span></div>
              <div className="flex justify-between"><span>SHOVE / 180 / 360</span><span>Z / X / C</span></div>
              <div className="flex justify-between"><span>GRIND / MANUAL</span><span>R / F</span></div>
              <div className="flex justify-between"><span>CAMERA</span><span>MOUSE DRAG</span></div>
            </div>
          )}

          <div className="flex items-end gap-2">
            <button
              type="button"
              onClick={() => engine?.resetSkaterPosition()}
              title="Reset Position"
              className="h-10 px-3 bg-[#111111]/90 border border-[#303030] text-xs font-mono-num text-[#F4F1E8]/80 hover:text-[#F4F1E8] hover:border-[#F4F1E8]/40 flex items-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>RESET</span>
            </button>
            <button
              type="button"
              onClick={() => setShowHelp((v) => !v)}
              className="h-10 px-3 bg-[#111111]/90 border border-[#303030] text-xs font-mono-num text-[#F4F1E8]/80 hover:text-[#F4F1E8] hover:border-[#F4F1E8]/40 flex items-center gap-1.5"
            >
              <HelpCircle className="w-3.5 h-3.5" />
              <span>KEYS (H)</span>
            </button>
            <div className="bg-[#111111]/90 border border-[#303030] px-4 py-2 text-right min-w-[116px]">
              <div className="text-[10px] font-mono-num text-[#F4F1E8]/60">
                {hud.isGrinding ? 'GRINDING' : hud.isManual ? 'MANUAL' : !hud.isGrounded ? 'AIRBORNE' : 'SPEED'}
              </div>
              <div className="font-display font-extrabold text-3xl leading-none text-[#F4F1E8] tabular-nums">
                {hud.speedKmh} <span className="text-sm text-[#D92332]">KM/H</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Mobile Touch Controls */}
      {isTouchDevice && <MobileControls engine={engine} />}
    </div>
  );
};
