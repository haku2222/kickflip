import { SaveData } from './types';

const STORAGE_KEY = 'kickflip_save_v1';

export const DEFAULT_SAVE_DATA: SaveData = {
  highScore: 0,
  bestCombo: 0,
  totalTricks: 0,
  completedChallenges: [],
  challengeBestScores: {},
  customize: {
    shirtColor: '#2A2C30',
    pantsColor: '#16171A',
    deckGraphic: 'cherry_bomb',
    wheelColor: '#D92332',
    shoeColor: '#F4F1E8',
  },
  settings: {
    graphicsQuality: 'high',
    cameraSensitivity: 1.0,
    sfxVolume: 0.7,
    timeOfDay: 'day',
  },
};

export function loadSaveData(): SaveData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return structuredClone(DEFAULT_SAVE_DATA);
    const parsed = JSON.parse(raw) as Partial<SaveData>;
    return {
      highScore: typeof parsed.highScore === 'number' ? parsed.highScore : 0,
      bestCombo: typeof parsed.bestCombo === 'number' ? parsed.bestCombo : 0,
      totalTricks: typeof parsed.totalTricks === 'number' ? parsed.totalTricks : 0,
      completedChallenges: Array.isArray(parsed.completedChallenges) ? parsed.completedChallenges : [],
      challengeBestScores:
        parsed.challengeBestScores && typeof parsed.challengeBestScores === 'object'
          ? parsed.challengeBestScores
          : {},
      customize: {
        ...DEFAULT_SAVE_DATA.customize,
        ...(parsed.customize || {}),
      },
      settings: {
        ...DEFAULT_SAVE_DATA.settings,
        ...(parsed.settings || {}),
      },
    };
  } catch {
    return structuredClone(DEFAULT_SAVE_DATA);
  }
}

export function saveSaveData(data: SaveData): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota errors silently
  }
}

export function resetSaveData(): SaveData {
  const fresh = structuredClone(DEFAULT_SAVE_DATA);
  saveSaveData(fresh);
  return fresh;
}
