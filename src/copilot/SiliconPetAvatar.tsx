import { useEffect, useState } from 'react';
import type { PetMood } from './types';

interface SiliconPetAvatarProps {
  mood: PetMood;
  pupilOffset: { x: number; y: number };
  bubbleOpen: boolean;
}

/**
 * Precision-crafted miniature GPU Die Companion ("Core").
 * Expresses 6 live hardware-tutor moods with natural blinking, subtle cursor eye-tracking,
 * diagnostic sensor antenna, and animated voice waveform bars.
 */
export function SiliconPetAvatar({ mood, pupilOffset, bubbleOpen }: SiliconPetAvatarProps) {
  const [blinking, setBlinking] = useState(false);

  useEffect(() => {
    let blinkTimeout: number;
    const interval = window.setInterval(() => {
      setBlinking(true);
      blinkTimeout = window.setTimeout(() => setBlinking(false), 140);
    }, 4100);
    return () => {
      window.clearInterval(interval);
      window.clearTimeout(blinkTimeout);
    };
  }, []);

  const accent =
    mood === 'spotted-bug'
      ? '#f2b134'
      : mood === 'observing'
        ? '#4ea8de'
        : '#76b900';

  const px = Math.max(-2.4, Math.min(2.4, pupilOffset.x));
  const py = Math.max(-2.0, Math.min(2.0, pupilOffset.y));

  return (
    <div
      className={`silicon-pet-body mood-${mood} ${bubbleOpen ? 'open' : 'compact'}`}
      aria-hidden="true"
    >
      <svg width="56" height="56" viewBox="0 0 56 56" fill="none">
        {/* Top micro-antenna sensor pin */}
        <line x1="28" y1="3" x2="28" y2="8" stroke={accent} strokeWidth="2" strokeLinecap="round" />
        <circle
          cx="28"
          cy="2.8"
          r={mood === 'spotted-bug' || mood === 'observing' ? 2.6 : 2}
          fill={mood === 'spotted-bug' ? '#f25c54' : accent}
        />

        {/* Machined BGA / QFN perimeter silicon pins */}
        {[17, 28, 39].map((pos) => (
          <g key={pos}>
            <rect x="4" y={pos - 1.5} width="4" height="3" rx="0.8" fill="#4a4a4a" />
            <rect x="48" y={pos - 1.5} width="4" height="3" rx="0.8" fill="#4a4a4a" />
            <rect x={pos - 1.5} y="48" width="3" height="4" rx="0.8" fill="#4a4a4a" />
          </g>
        ))}
        <rect x="15.5" y="4" width="3" height="4" rx="0.8" fill="#4a4a4a" />
        <rect x="37.5" y="4" width="3" height="4" rx="0.8" fill="#4a4a4a" />

        {/* Anodized dark outer chip package */}
        <rect
          x="7.5"
          y="7.5"
          width="41"
          height="41"
          rx="11"
          fill="#171717"
          stroke={accent}
          strokeWidth="1.75"
        />

        {/* Inner polished silicon die visor */}
        <rect
          x="12"
          y="13"
          width="32"
          height="30"
          rx="7"
          fill="#0a0a0a"
          stroke="#2a2a2a"
          strokeWidth="1"
        />

        {/* Expressive Optical LED Eyes */}
        {mood === 'cheering' ? (
          <>
            <path
              d="M17.5 25.5 Q21 21 24.5 25.5"
              stroke="#76b900"
              strokeWidth="2.4"
              strokeLinecap="round"
              fill="none"
            />
            <path
              d="M31.5 25.5 Q35 21 38.5 25.5"
              stroke="#76b900"
              strokeWidth="2.4"
              strokeLinecap="round"
              fill="none"
            />
          </>
        ) : blinking ? (
          <>
            <line x1="17.5" y1="24" x2="24.5" y2="24" stroke={accent} strokeWidth="2.2" strokeLinecap="round" />
            <line x1="31.5" y1="24" x2="38.5" y2="24" stroke={accent} strokeWidth="2.2" strokeLinecap="round" />
          </>
        ) : mood === 'spotted-bug' ? (
          <>
            {/* Focused diagnostic expression: one wide eye, one raised brow */}
            <line x1="17" y1="18.5" x2="24.5" y2="17.5" stroke="#f2b134" strokeWidth="1.6" strokeLinecap="round" />
            <rect x={18 + px * 0.6} y={20.5 + py * 0.6} width="5.5" height="6.5" rx="2.5" fill="#f2b134" />
            <circle cx={20.5 + px * 0.8} cy={22.8 + py * 0.8} r="1.1" fill="#ffffff" />

            <line x1="31.5" y1="17.5" x2="39" y2="19" stroke="#f2b134" strokeWidth="1.6" strokeLinecap="round" />
            <rect x={32 + px * 0.6} y={21 + py * 0.6} width="5.5" height="5.5" rx="2.5" fill="#f2b134" />
            <circle cx={34.5 + px * 0.8} cy={23 + py * 0.8} r="1.1" fill="#ffffff" />
          </>
        ) : (
          <>
            <rect x={18 + px} y={20.5 + py} width="5.4" height="6.8" rx="2.6" fill={accent} />
            <circle cx={20.2 + px * 1.1} cy={22.5 + py * 1.1} r="1.15" fill="#ffffff" />
            <rect x={32.6 + px} y={20.5 + py} width="5.4" height="6.8" rx="2.6" fill={accent} />
            <circle cx={34.8 + px * 1.1} cy={22.5 + py * 1.1} r="1.15" fill="#ffffff" />
          </>
        )}

        {/* Mouth / Live Equalizer / Telemetry Scanner */}
        {mood === 'speaking' ? (
          <g className="pet-eq-bars">
            <rect className="pet-eq b1" x="21" y="33" width="2.4" height="6" rx="1.2" fill="#76b900" />
            <rect className="pet-eq b2" x="25" y="31.5" width="2.4" height="8" rx="1.2" fill="#8bd400" />
            <rect className="pet-eq b3" x="29" y="32.5" width="2.4" height="7" rx="1.2" fill="#76b900" />
            <rect className="pet-eq b4" x="33" y="34" width="2.4" height="5" rx="1.2" fill="#8bd400" />
          </g>
        ) : mood === 'cheering' ? (
          <path
            d="M23.5 33.5 Q28 38 32.5 33.5"
            stroke="#76b900"
            strokeWidth="2.1"
            strokeLinecap="round"
            fill="none"
          />
        ) : mood === 'observing' ? (
          <g>
            <rect x="20" y="34.5" width="16" height="2.4" rx="1.2" fill="#1e2c38" />
            <rect className="pet-scan-dot" x="20" y="34.5" width="6" height="2.4" rx="1.2" fill="#4ea8de" />
          </g>
        ) : mood === 'spotted-bug' ? (
          <circle cx="28" cy="35.5" r="2.3" stroke="#f2b134" strokeWidth="1.8" fill="none" />
        ) : (
          <path
            d="M24 34.5 Q28 36.8 32 34.5"
            stroke={accent}
            strokeOpacity="0.85"
            strokeWidth="1.8"
            strokeLinecap="round"
            fill="none"
          />
        )}
      </svg>
    </div>
  );
}
