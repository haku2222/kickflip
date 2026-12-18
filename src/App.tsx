import { useCallback, useEffect, useRef, useState } from 'react';
import {
  CHALLENGES,
  ChallengeDef,
  CustomizeConfig,
  GameScreen,
  HudSnapshot,
  SaveData,
  SettingsConfig,
  TimeOfDay,
} from './game/types';
import { loadSaveData, resetSaveData, saveSaveData } from './game/storage';
import { KickflipEngine } from './game/engine';
import { soundEngine } from './game/audio';
import { MainMenu } from './components/MainMenu';
import { GameHUD } from './components/GameHUD';
import { ChallengesModal } from './components/ChallengesModal';
import { CustomizePanel } from './components/CustomizePanel';
import { SettingsPanel } from './components/SettingsPanel';
import { PauseMenu } from './components/PauseMenu';

const INITIAL_HUD: HudSnapshot = {
  score: 0,
  highScore: 0,
  speedKmh: 0,
  district: 'downtown',
  districtName: 'DOWNTOWN',
  comboPoints: 0,
  comboMultiplier: 1,
  comboTricks: [],
  comboState: 'none',
  lastBankedPoints: 0,
  isGrounded: true,
  isGrinding: false,
  isManual: false,
  isBailed: false,
  playerX: -36,
  playerY: 0.25,
  playerZ: -42,
  playerYaw: 0,
  challengeId: null,
  challengeTimeLeft: 0,
  challengeCompleted: false,
  challengeFailed: false,
  challengeProgressText: '',
};

export default function App() {
  const mountRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<KickflipEngine | null>(null);

  const [saveData, setSaveData] = useState<SaveData>(() => loadSaveData());
  const saveRef = useRef<SaveData>(saveData);
  saveRef.current = saveData;

  const [screen, setScreen] = useState<GameScreen>('menu');
  const [paused, setPaused] = useState(false);
  const [settingsFromPause, setSettingsFromPause] = useState(false);
  const [hud, setHud] = useState<HudSnapshot>(() => ({
    ...INITIAL_HUD,
    highScore: saveData.highScore,
  }));

  const persistSave = useCallback((updater: (prev: SaveData) => SaveData) => {
    setSaveData((prev) => {
      const next = updater(prev);
      saveSaveData(next);
      return next;
    });
  }, []);

  const togglePauseRef = useRef<() => void>(() => {});
  togglePauseRef.current = () => {
    setPaused((prev) => {
      const next = !prev;
      engineRef.current?.setPaused(next);
      return next;
    });
  };

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const initial = saveRef.current;
    soundEngine.setVolume(initial.settings.sfxVolume);

    const engine = new KickflipEngine(
      container,
      initial.customize,
      initial.settings,
      initial.highScore,
      initial.bestCombo,
      initial.totalTricks,
      (snapshot) => {
        setHud(snapshot);
      },
      (score, bestCombo, totalTricks) => {
        persistSave((prev) => ({
          ...prev,
          highScore: Math.max(prev.highScore, score),
          bestCombo: Math.max(prev.bestCombo, bestCombo),
          totalTricks: Math.max(prev.totalTricks, totalTricks),
        }));
      },
      (challengeId, runScore) => {
        persistSave((prev) => {
          const completed = prev.completedChallenges.includes(challengeId)
            ? prev.completedChallenges
            : [...prev.completedChallenges, challengeId];
          const prevBest = prev.challengeBestScores[challengeId] || 0;
          return {
            ...prev,
            completedChallenges: completed,
            challengeBestScores: {
              ...prev.challengeBestScores,
              [challengeId]: Math.max(prevBest, runScore),
            },
          };
        });
      },
      () => togglePauseRef.current(),
    );

    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, [persistSave]);

  const navigateScreen = (next: GameScreen) => {
    setScreen(next);
    engineRef.current?.setScreen(next);
  };

  const handleFreeSkate = () => {
    setPaused(false);
    setScreen('playing');
    engineRef.current?.startFreeSkate([-36, 0.25, -42], 0);
  };

  const handleStartChallenge = (ch: ChallengeDef) => {
    setPaused(false);
    setScreen('playing');
    engineRef.current?.startChallenge(ch);
  };

  const handleRetryChallenge = (id: string) => {
    const ch = CHALLENGES.find((c) => c.id === id);
    if (ch) handleStartChallenge(ch);
  };

  const handleCustomizeChange = (nextCustomize: CustomizeConfig) => {
    persistSave((prev) => ({ ...prev, customize: nextCustomize }));
    engineRef.current?.updateCustomize(nextCustomize);
  };

  const handleSettingsChange = (nextSettings: SettingsConfig) => {
    persistSave((prev) => ({ ...prev, settings: nextSettings }));
    engineRef.current?.updateSettings(nextSettings);
  };

  const handleTimeOfDay = (tod: TimeOfDay) => {
    handleSettingsChange({ ...saveData.settings, timeOfDay: tod });
  };

  const handleResetSave = () => {
    const fresh = resetSaveData();
    setSaveData(fresh);
    engineRef.current?.updateCustomize(fresh.customize);
    engineRef.current?.updateSettings(fresh.settings);
  };

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#111111]">
      {/* Isolated Fullscreen WebGL Canvas Container */}
      <div ref={mountRef} className="fixed inset-0 z-0" />

      {screen === 'menu' && (
        <MainMenu
          saveData={saveData}
          onFreeSkate={handleFreeSkate}
          onOpenChallenges={() => navigateScreen('challenges')}
          onOpenCustomize={() => navigateScreen('customize')}
          onOpenSettings={() => {
            setSettingsFromPause(false);
            navigateScreen('settings');
          }}
          onChangeTimeOfDay={handleTimeOfDay}
        />
      )}

      {screen === 'challenges' && (
        <ChallengesModal
          saveData={saveData}
          onStartChallenge={handleStartChallenge}
          onBack={() => navigateScreen('menu')}
        />
      )}

      {screen === 'customize' && (
        <CustomizePanel
          customize={saveData.customize}
          onChange={handleCustomizeChange}
          onBack={() => navigateScreen('menu')}
        />
      )}

      {screen === 'settings' && (
        <SettingsPanel
          settings={saveData.settings}
          onChange={handleSettingsChange}
          onResetData={handleResetSave}
          onBack={() => {
            if (settingsFromPause) {
              setScreen('playing');
              setPaused(true);
            } else {
              navigateScreen('menu');
            }
          }}
        />
      )}

      {screen === 'playing' && (
        <>
          <GameHUD
            hud={hud}
            engine={engineRef.current}
            onPause={() => {
              setPaused(true);
              engineRef.current?.setPaused(true);
            }}
            onRetryChallenge={handleRetryChallenge}
            onExitToChallenges={() => {
              setPaused(false);
              navigateScreen('challenges');
            }}
          />

          {paused && (
            <PauseMenu
              timeOfDay={saveData.settings.timeOfDay}
              onResume={() => {
                setPaused(false);
                engineRef.current?.setPaused(false);
              }}
              onResetSpot={() => {
                engineRef.current?.resetSkaterPosition();
                setPaused(false);
                engineRef.current?.setPaused(false);
              }}
              onWarpDistrict={(pos, yaw) => {
                engineRef.current?.startFreeSkate(pos, yaw);
                setPaused(false);
                engineRef.current?.setPaused(false);
              }}
              onChangeTimeOfDay={handleTimeOfDay}
              onOpenSettings={() => {
                setSettingsFromPause(true);
                setScreen('settings');
              }}
              onQuitToMenu={() => {
                setPaused(false);
                navigateScreen('menu');
              }}
            />
          )}
        </>
      )}
    </div>
  );
}
