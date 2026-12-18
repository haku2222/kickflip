export type GameScreen = 'menu' | 'playing' | 'challenges' | 'customize' | 'settings';

export type DistrictId = 'downtown' | 'skatepark' | 'school' | 'garage' | 'coast';

export type TimeOfDay = 'day' | 'sunset' | 'night';

export type GraphicsQuality = 'low' | 'medium' | 'high';

export type DeckGraphicId =
  | 'cherry_bomb'
  | 'checker_99'
  | 'concrete_wave'
  | 'skull_z'
  | 'ivory_stripe';

export type TrickName =
  | 'Ollie'
  | 'Kickflip'
  | 'Heelflip'
  | 'Pop Shove-it'
  | '180'
  | '360'
  | 'Grind'
  | 'Manual';

export interface CustomizeConfig {
  shirtColor: string;
  pantsColor: string;
  deckGraphic: DeckGraphicId;
  wheelColor: string;
  shoeColor: string;
}

export interface SettingsConfig {
  graphicsQuality: GraphicsQuality;
  cameraSensitivity: number;
  sfxVolume: number;
  timeOfDay: TimeOfDay;
}

export interface SaveData {
  highScore: number;
  bestCombo: number;
  totalTricks: number;
  completedChallenges: string[];
  challengeBestScores: Record<string, number>;
  customize: CustomizeConfig;
  settings: SettingsConfig;
}

export interface ChallengeDef {
  id: string;
  title: string;
  district: DistrictId | 'any';
  districtLabel: string;
  description: string;
  objectiveLabel: string;
  spawnPos: [number, number, number];
  spawnYaw: number;
  timeLimit: number;
  targetScore?: number;
  requiredCombo?: number;
  requiresGrind?: boolean;
  requiredTricks?: TrickName[];
  targetZone?: {
    x: number;
    z: number;
    radius: number;
  };
}

export interface HudSnapshot {
  score: number;
  highScore: number;
  speedKmh: number;
  district: DistrictId;
  districtName: string;
  comboPoints: number;
  comboMultiplier: number;
  comboTricks: string[];
  comboState: 'none' | 'active' | 'landed' | 'bailed';
  lastBankedPoints: number;
  isGrounded: boolean;
  isGrinding: boolean;
  isManual: boolean;
  isBailed: boolean;
  playerX: number;
  playerY: number;
  playerZ: number;
  playerYaw: number;
  challengeId: string | null;
  challengeTimeLeft: number;
  challengeCompleted: boolean;
  challengeFailed: boolean;
  challengeProgressText: string;
}

export const DISTRICT_NAMES: Record<DistrictId, string> = {
  downtown: 'DOWNTOWN',
  skatepark: 'SKATE PARK',
  school: 'SCHOOL & PLAZA',
  garage: 'UNDERGROUND GARAGE',
  coast: 'COASTAL ROAD',
};

export const CHALLENGES: ChallengeDef[] = [
  {
    id: 'downtown_stairs',
    title: 'DOWNTOWN STAIR GAP',
    district: 'downtown',
    districtLabel: 'DOWNTOWN',
    description: 'Launch off the Downtown Plaza stairs and nail a Kickflip or Heelflip.',
    objectiveLabel: 'Land Kickflip or Heelflip at Plaza Stairs',
    spawnPos: [-36, 0.25, -42],
    spawnYaw: 0,
    timeLimit: 60,
    requiredTricks: ['Kickflip', 'Heelflip'],
    targetZone: { x: -36, z: -26, radius: 14 },
  },
  {
    id: 'park_session',
    title: 'BOWL & VERT SESSION',
    district: 'skatepark',
    districtLabel: 'SKATE PARK',
    description: 'Build speed on the halfpipe and quarterpipes to rack up 2,500 points.',
    objectiveLabel: 'Score 2,500 pts in Skate Park',
    spawnPos: [62, 0.1, -60],
    spawnYaw: Math.PI * 0.5,
    timeLimit: 60,
    targetScore: 2500,
  },
  {
    id: 'school_rail',
    title: 'COURTYARD RAIL BARON',
    district: 'school',
    districtLabel: 'SCHOOL & PLAZA',
    description: 'Grind the school stair rails and link at least one flip or spin trick.',
    objectiveLabel: 'Land a Grind + 2x Combo at School',
    spawnPos: [-48, 0.15, 48],
    spawnYaw: 0,
    timeLimit: 75,
    requiredCombo: 2,
    requiresGrind: true,
  },
  {
    id: 'garage_flow',
    title: 'SUB-LEVEL FLOW',
    district: 'garage',
    districtLabel: 'UNDERGROUND GARAGE',
    description: 'Link flip tricks, manuals, and ramps inside the concrete garage.',
    objectiveLabel: 'Land a 3x Trick Combo in Garage',
    spawnPos: [56, -2.9, 52],
    spawnYaw: 0,
    timeLimit: 75,
    requiredCombo: 3,
  },
  {
    id: 'coast_heater',
    title: 'BOARDWALK HEATER',
    district: 'coast',
    districtLabel: 'COASTAL ROAD',
    description: 'Carve down the oceanfront promenade and stick a 360 or Pop Shove-it.',
    objectiveLabel: 'Land 360 or Pop Shove-it on Coast',
    spawnPos: [140, 0.15, -30],
    spawnYaw: 0,
    timeLimit: 60,
    requiredTricks: ['360', 'Pop Shove-it'],
  },
  {
    id: 'all_city_run',
    title: 'ALL-CITY LINE',
    district: 'any',
    districtLabel: 'ALL DISTRICTS',
    description: 'Roam the open world without stopping and hit 5,000 points before time runs out.',
    objectiveLabel: 'Score 5,000 pts anywhere in 90s',
    spawnPos: [-10, 0.15, -10],
    spawnYaw: Math.PI * 0.25,
    timeLimit: 90,
    targetScore: 5000,
  },
];
