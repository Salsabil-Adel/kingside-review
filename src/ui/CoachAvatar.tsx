import type { Mood } from '../coach/mood';

/**
 * "Coach Gambit": an original cartoon chess coach (round glasses, a knight pin on the lapel).
 * Drawn for this project. Each mood changes the eyebrows, eyes, mouth and a few extras, and the mouth
 * moves while the coach is speaking (unless the person prefers reduced motion).
 */
interface Look {
  browL: string;
  browR: string;
  eyes: 'open' | 'wide' | 'closed' | 'wink' | 'up';
  mouth: 'smile' | 'grin' | 'open' | 'flat' | 'frown' | 'smirk' | 'small';
  extras: Array<'sweat' | 'sparkle' | 'thought' | 'exclaim' | 'confetti' | 'blush'>;
}

const L: Record<Mood, Look> = {
  neutral: { browL: 'M33 44 Q41 41 49 44', browR: 'M71 44 Q79 41 87 44', eyes: 'open', mouth: 'smile', extras: [] },
  happy: { browL: 'M33 42 Q41 38 49 42', browR: 'M71 42 Q79 38 87 42', eyes: 'open', mouth: 'grin', extras: ['blush'] },
  delighted: { browL: 'M32 39 Q41 33 50 39', browR: 'M70 39 Q79 33 88 39', eyes: 'wide', mouth: 'open', extras: ['sparkle', 'blush'] },
  thinking: { browL: 'M33 45 Q41 43 49 46', browR: 'M71 38 Q79 34 87 39', eyes: 'up', mouth: 'flat', extras: ['thought'] },
  concerned: { browL: 'M33 46 Q41 40 49 40', browR: 'M71 40 Q79 40 87 46', eyes: 'open', mouth: 'frown', extras: ['sweat'] },
  shocked: { browL: 'M32 37 Q41 31 50 37', browR: 'M70 37 Q79 31 88 37', eyes: 'wide', mouth: 'open', extras: ['sweat'] },
  cheeky: { browL: 'M33 44 Q41 41 49 44', browR: 'M71 37 Q79 32 87 38', eyes: 'wink', mouth: 'smirk', extras: [] },
  celebrate: { browL: 'M32 40 Q41 35 50 40', browR: 'M70 40 Q79 35 88 40', eyes: 'closed', mouth: 'open', extras: ['confetti', 'blush'] },
  sympathetic: { browL: 'M33 46 Q41 41 49 41', browR: 'M71 41 Q79 41 87 46', eyes: 'open', mouth: 'small', extras: [] },
  alarmed: { browL: 'M32 37 Q41 32 50 36', browR: 'M70 36 Q79 32 88 37', eyes: 'wide', mouth: 'small', extras: ['exclaim', 'sweat'] },
};

const SKIN = '#e8b48a';
const SKIN_SHADE = '#d79d73';
const INK = '#1f2937';

function Eyes({ look }: { look: Look['eyes'] }) {
  const eye = (cx: number, mode: Look['eyes'], side: 'l' | 'r') => {
    if (mode === 'closed' || (mode === 'wink' && side === 'l')) {
      return <path d={`M${cx - 6} 55 Q${cx} ${mode === 'closed' ? 49 : 50} ${cx + 6} 55`} fill="none" stroke={INK} strokeWidth="2.6" strokeLinecap="round" />;
    }
    const wide = mode === 'wide';
    const ry = wide ? 8 : 6;
    const dx = mode === 'up' ? 2 : 0;
    const dy = mode === 'up' ? -2.5 : 0;
    return (
      <g>
        <ellipse cx={cx} cy={55} rx={wide ? 8 : 6.5} ry={ry} fill="#fff" />
        <circle cx={cx + dx} cy={55 + dy} r={wide ? 3 : 3.4} fill={INK} />
        <circle cx={cx + dx + 1.1} cy={54 + dy} r={1} fill="#fff" />
      </g>
    );
  };
  return (
    <g>
      {eye(41, look, 'l')}
      {eye(79, look, 'r')}
    </g>
  );
}

function Mouth({ look }: { look: Look['mouth'] }) {
  switch (look) {
    case 'grin':
      return <path d="M46 71 Q60 85 74 71 Q60 76 46 71Z" fill="#7f1d1d" stroke={INK} strokeWidth="2" strokeLinejoin="round" />;
    case 'open':
      return <ellipse cx="60" cy="76" rx="8" ry="7.5" fill="#7f1d1d" stroke={INK} strokeWidth="2" />;
    case 'flat':
      return <path d="M50 76 L68 75" fill="none" stroke={INK} strokeWidth="2.6" strokeLinecap="round" />;
    case 'frown':
      return <path d="M49 78 Q60 70 71 78" fill="none" stroke={INK} strokeWidth="2.6" strokeLinecap="round" />;
    case 'smirk':
      return <path d="M49 74 Q61 82 73 70" fill="none" stroke={INK} strokeWidth="2.6" strokeLinecap="round" />;
    case 'small':
      return <ellipse cx="60" cy="76" rx="4.5" ry="3.5" fill="#7f1d1d" stroke={INK} strokeWidth="1.8" />;
    default:
      return <path d="M48 72 Q60 82 72 72" fill="none" stroke={INK} strokeWidth="2.6" strokeLinecap="round" />;
  }
}

export function CoachAvatar({ mood, speaking, label }: { mood: Mood; speaking: boolean; label?: string }) {
  const look = L[mood];
  return (
    <svg
      viewBox="0 0 120 120"
      style={{ width: '100%', height: 'auto' }}
      role="img"
      aria-label={label ?? `Coach Gambit looks ${mood}`}
      data-testid="coach-avatar"
      data-mood={mood}
      data-speaking={speaking ? 'true' : 'false'}
      className="shrink-0"
    >
      <style>{`
        @media (prefers-reduced-motion: no-preference) {
          .ksr-talk { animation: ksr-talk 0.34s steps(1, end) infinite; }
          .ksr-bob { animation: ksr-bob 1.6s ease-in-out infinite; transform-origin: 60px 100px; }
        }
        @keyframes ksr-talk { 0%, 100% { opacity: 1; } 50% { opacity: 0; } }
        @keyframes ksr-bob { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-1.5px); } }
      `}</style>
      <defs>
        <clipPath id="ksr-badge">
          <circle cx="60" cy="60" r="58" />
        </clipPath>
      </defs>
      <circle cx="60" cy="60" r="58" fill="#0f766e" />
      <circle cx="60" cy="60" r="58" fill="none" stroke="#134e4a" strokeWidth="3" />
      <g clipPath="url(#ksr-badge)" className={speaking ? 'ksr-bob' : undefined}>
        {/* jacket, shirt and knight pin */}
        <path d="M8 124 Q12 94 40 90 L80 90 Q108 94 112 124Z" fill="#1e293b" />
        <path d="M48 90 L60 106 L72 90Z" fill="#f8fafc" />
        <path d="M52 90 L60 99 L68 90Z" fill="#dc2626" />
        <path d="M90 104 q2 -6 7 -7 l-1 4 q4 0 3 6 l-9 0Z" fill="#fbbf24" />
        {/* neck and head */}
        <rect x="52" y="82" width="16" height="14" rx="5" fill={SKIN_SHADE} />
        <ellipse cx="60" cy="58" rx="33" ry="35" fill={SKIN} />
        <circle cx="27.5" cy="60" r="5" fill={SKIN_SHADE} />
        <circle cx="92.5" cy="60" r="5" fill={SKIN_SHADE} />
        {/* hair */}
        <path d="M27 52 Q24 24 52 22 Q60 14 74 22 Q98 26 93 52 Q86 36 72 34 Q56 40 38 34 Q30 40 27 52Z" fill="#3b2f2f" />
        <path d="M56 22 Q60 10 70 14 Q64 16 66 24Z" fill="#3b2f2f" />
        {/* eyebrows, eyes and glasses */}
        <path d={look.browL} fill="none" stroke="#3b2f2f" strokeWidth="3.2" strokeLinecap="round" />
        <path d={look.browR} fill="none" stroke="#3b2f2f" strokeWidth="3.2" strokeLinecap="round" />
        <Eyes look={look.eyes} />
        <circle cx="41" cy="55" r="12.5" fill="none" stroke={INK} strokeWidth="2.4" />
        <circle cx="79" cy="55" r="12.5" fill="none" stroke={INK} strokeWidth="2.4" />
        <path d="M53.5 54 Q60 50 66.5 54" fill="none" stroke={INK} strokeWidth="2.2" />
        {/* nose, cheeks, mouth */}
        <path d="M60 62 Q57 68 61 69" fill="none" stroke={SKIN_SHADE} strokeWidth="2.2" strokeLinecap="round" />
        {look.extras.includes('blush') && (
          <g fill="#f87171" opacity="0.35">
            <ellipse cx="36" cy="70" rx="6" ry="3.5" />
            <ellipse cx="84" cy="70" rx="6" ry="3.5" />
          </g>
        )}
        <g className={speaking ? 'ksr-talk' : undefined}>
          <Mouth look={look.mouth} />
        </g>
        {speaking && (
          <g className="ksr-talk" style={{ animationDelay: '0.17s' }} opacity="0">
            <ellipse cx="60" cy="76" rx="6" ry="4.5" fill="#7f1d1d" stroke={INK} strokeWidth="1.8" />
          </g>
        )}
      </g>
      {/* extras sit outside the clip so they can pop out of the badge */}
      {look.extras.includes('sweat') && <path d="M96 30 q5 8 0 12 q-5 -4 0 -12Z" fill="#7dd3fc" stroke="#0ea5e9" strokeWidth="1.2" />}
      {look.extras.includes('sparkle') && (
        <g fill="#fde047">
          <path d="M100 22 l2 6 6 2 -6 2 -2 6 -2 -6 -6 -2 6 -2Z" />
          <path d="M16 30 l1.5 4 4 1.5 -4 1.5 -1.5 4 -1.5 -4 -4 -1.5 4 -1.5Z" />
        </g>
      )}
      {look.extras.includes('thought') && (
        <g fill="#e2e8f0" stroke="#94a3b8" strokeWidth="1">
          <circle cx="100" cy="30" r="2.5" />
          <circle cx="106" cy="21" r="3.5" />
          <circle cx="112" cy="9" r="5" />
        </g>
      )}
      {look.extras.includes('exclaim') && (
        <g fill="#ef4444">
          <rect x="8" y="12" width="6" height="16" rx="3" />
          <circle cx="11" cy="35" r="3.4" />
        </g>
      )}
      {look.extras.includes('confetti') && (
        <g>
          <rect x="12" y="18" width="6" height="3" fill="#f472b6" transform="rotate(30 15 19)" />
          <rect x="100" y="16" width="6" height="3" fill="#38bdf8" transform="rotate(-25 103 17)" />
          <rect x="22" y="8" width="5" height="3" fill="#fde047" transform="rotate(60 24 9)" />
          <rect x="92" y="6" width="5" height="3" fill="#4ade80" transform="rotate(15 94 7)" />
          <circle cx="8" cy="40" r="2.2" fill="#fde047" />
          <circle cx="112" cy="38" r="2.2" fill="#f472b6" />
        </g>
      )}
    </svg>
  );
}
