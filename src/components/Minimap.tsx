import React from 'react';
import { CHALLENGES, DistrictId } from '../game/types';

interface MinimapProps {
  playerX: number;
  playerZ: number;
  playerYaw: number;
  districtName: string;
  activeChallengeId: string | null;
}

// World spans x: [-125, 160], z: [-125, 140] -> map to [0..140, 0..140]
const WORLD_MIN_X = -125;
const WORLD_MAX_X = 160;
const WORLD_MIN_Z = -125;
const WORLD_MAX_Z = 140;

function toMapX(x: number): number {
  return ((x - WORLD_MIN_X) / (WORLD_MAX_X - WORLD_MIN_X)) * 132 + 4;
}
function toMapY(z: number): number {
  return ((z - WORLD_MIN_Z) / (WORLD_MAX_Z - WORLD_MIN_Z)) * 132 + 4;
}

export const Minimap: React.FC<MinimapProps> = ({
  playerX,
  playerZ,
  playerYaw,
  districtName,
  activeChallengeId,
}) => {
  const px = Math.max(6, Math.min(134, toMapX(playerX)));
  const py = Math.max(6, Math.min(134, toMapY(playerZ)));
  const deg = (-playerYaw * 180) / Math.PI + 180;

  const ch = activeChallengeId
    ? CHALLENGES.find((c) => c.id === activeChallengeId)
    : null;

  const zones: { id: DistrictId; x: number; y: number; w: number; h: number; fill: string; label: string }[] = [
    {
      id: 'downtown',
      x: toMapX(-115),
      y: toMapY(-115),
      w: toMapX(15) - toMapX(-115),
      h: toMapY(15) - toMapY(-115),
      fill: '#303030',
      label: 'DT',
    },
    {
      id: 'skatepark',
      x: toMapX(15),
      y: toMapY(-115),
      w: toMapX(122) - toMapX(15),
      h: toMapY(15) - toMapY(-115),
      fill: '#4a463f',
      label: 'PARK',
    },
    {
      id: 'school',
      x: toMapX(-115),
      y: toMapY(15),
      w: toMapX(15) - toMapX(-115),
      h: toMapY(112) - toMapY(15),
      fill: '#3b3733',
      label: 'SCH',
    },
    {
      id: 'garage',
      x: toMapX(15),
      y: toMapY(15),
      w: toMapX(122) - toMapX(15),
      h: toMapY(112) - toMapY(15),
      fill: '#22262b',
      label: 'GAR',
    },
    {
      id: 'coast',
      x: toMapX(122),
      y: toMapY(-115),
      w: toMapX(154) - toMapX(122),
      h: toMapY(134) - toMapY(-115),
      fill: '#264f66',
      label: 'CST',
    },
  ];

  return (
    <div className="flex flex-col items-end gap-1">
      <div className="bg-[#111111]/90 border border-[#F4F1E8]/20 p-1">
        <svg width="140" height="140" viewBox="0 0 140 140" className="block">
          {/* Ocean backdrop */}
          <rect x="0" y="0" width="140" height="140" fill="#17384a" />
          {zones.map((z) => (
            <g key={z.id}>
              <rect
                x={z.x}
                y={z.y}
                width={z.w}
                height={z.h}
                fill={z.fill}
                stroke="#111111"
                strokeWidth="1"
              />
              <text
                x={z.x + z.w * 0.5}
                y={z.y + z.h * 0.5 + 3}
                textAnchor="middle"
                fill="rgba(244,241,232,0.35)"
                fontSize="8"
                fontWeight="700"
              >
                {z.label}
              </text>
            </g>
          ))}
          {/* South coastal promenade */}
          <rect
            x={toMapX(-115)}
            y={toMapY(112)}
            width={toMapX(154) - toMapX(-115)}
            height={toMapY(134) - toMapY(112)}
            fill="#5e4938"
          />

          {/* Challenge Target Zone */}
          {ch?.targetZone && (
            <circle
              cx={toMapX(ch.targetZone.x)}
              cy={toMapY(ch.targetZone.z)}
              r="6"
              fill="none"
              stroke="#D92332"
              strokeWidth="2"
            />
          )}

          {/* Player Arrow */}
          <g transform={`translate(${px}, ${py}) rotate(${deg})`}>
            <polygon points="0,-6 4.5,5 0,2.5 -4.5,5" fill="#D92332" stroke="#F4F1E8" strokeWidth="1" />
          </g>
        </svg>
      </div>
      <div className="bg-[#111111]/90 px-2 py-0.5 border border-[#303030] text-[11px] font-display font-bold tracking-wider text-[#F4F1E8]">
        {districtName}
      </div>
    </div>
  );
};
