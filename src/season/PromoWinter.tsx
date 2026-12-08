/**
 * Winter dress for the Wrapped banner on the home page: a snow cap with
 * icicles along the top, a garland, baubles, snowflakes falling inside the
 * card, frost in the corners, a drift along the bottom and a shine that runs
 * across now and then. Pure decoration: hidden from screen readers, clicks
 * pass through, still for people who asked for less motion (styles in
 * index.css, `.wp-*`).
 */

/** Icicles under the snow cap: [x %, length px, width px]. */
const ICICLES: [number, number, number][] = [
  [3, 9, 5], [6.5, 15, 6], [9, 7, 4], [14, 12, 5], [18.5, 19, 7], [22, 8, 4], [27, 13, 5],
  [33, 9, 4], [38.5, 17, 6], [42, 7, 4], [47, 11, 5], [52.5, 21, 7], [56, 8, 4], [61, 14, 5],
  [66, 9, 4], [70.5, 18, 6], [74, 7, 4], [79, 12, 5], [84.5, 16, 6], [88, 8, 4], [92.5, 13, 5], [97, 9, 4],
];

/** Garland bulbs: [x %, colour, delay s]. */
const BULBS: [number, string, number][] = [
  [5, '#ff5a5a', 0], [13, '#ffd36b', 0.5], [21, '#5ee08b', 1], [29, '#6fb7ff', 1.5], [37, '#ff5a5a', 0.3],
  [45, '#ffd36b', 0.8], [53, '#5ee08b', 1.3], [61, '#6fb7ff', 1.8], [69, '#ff5a5a', 0.6], [77, '#ffd36b', 1.1],
  [85, '#5ee08b', 1.6], [93, '#6fb7ff', 0.2],
];

/** Falling flakes: [x %, size px, duration s, delay s, drift px]. */
const FLAKES: [number, number, number, number, number][] = [
  [4, 9, 7, -1, 10], [11, 6, 9, -4, -8], [17, 11, 8, -6, 12], [24, 7, 10, -2, -10], [31, 8, 7.5, -5, 8],
  [38, 5, 9.5, -7, -6], [44, 10, 8.5, -3, 10], [50, 6, 7, -0.5, -12], [57, 9, 10, -8, 6], [63, 7, 8, -2.5, -8],
  [69, 12, 9, -5.5, 10], [75, 6, 7.5, -1.5, -6], [81, 8, 10.5, -6.5, 8], [87, 10, 8, -3.5, -10], [94, 7, 9, -0.8, 6],
  [7.5, 5, 6.5, -3, 6], [14.5, 8, 8, -0.2, -6], [20.5, 6, 7, -4.5, 8], [27.5, 9, 9, -7.5, -8], [35, 6, 6.8, -2.2, 6],
  [41, 8, 8.8, -6.2, -10], [47, 5, 7.2, -4, 8], [53.5, 7, 9.2, -1.2, -6], [60, 10, 7.8, -7, 10], [66.5, 6, 8.4, -3.2, -8],
  [72, 8, 6.6, -5, 6], [78, 5, 9.6, -2, -6], [84, 9, 7.4, -0.4, 8], [90.5, 6, 8.6, -6, -8], [97.5, 8, 7.6, -3.8, 6],
];

/** One six-armed snowflake, drawn once and reused. */
function FlakeDefs() {
  return (
    <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true" focusable="false">
      <defs>
        <symbol id="wp-flake" viewBox="-12 -12 24 24">
          <g stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" fill="none">
            {[0, 60, 120].map((a) => (
              <g key={a} transform={`rotate(${a})`}>
                <path d="M0 -10.5V10.5" />
                <path d="M-3 -7.5L0 -5L3 -7.5M-3 7.5L0 5L3 7.5" />
              </g>
            ))}
          </g>
        </symbol>
        <radialGradient id="wp-red" cx=".35" cy=".3" r=".75"><stop offset="0" stopColor="#fff" /><stop offset=".18" stopColor="#ff6b6b" /><stop offset="1" stopColor="#8e1620" /></radialGradient>
        <radialGradient id="wp-gold" cx=".35" cy=".3" r=".75"><stop offset="0" stopColor="#fff" /><stop offset=".18" stopColor="#ffd36b" /><stop offset="1" stopColor="#9a5a0a" /></radialGradient>
        <linearGradient id="wp-ice" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f4fbff" stopOpacity=".95" />
          <stop offset=".55" stopColor="#bfe3ff" stopOpacity=".75" />
          <stop offset="1" stopColor="#9fd2ff" stopOpacity=".15" />
        </linearGradient>
      </defs>
    </svg>
  );
}

export function PromoWinter() {
  return (
    <span className="wp" aria-hidden="true">
      <FlakeDefs />
      <span className="wp-frost" />
      {/* big quiet snowflakes behind the text */}
      <svg className="wp-bigflake a"><use href="#wp-flake" /></svg>
      <svg className="wp-bigflake b"><use href="#wp-flake" /></svg>
      <span className="wp-flakes">
        {FLAKES.map(([x, s, dur, delay, drift], i) => (
          <svg key={i} className="wp-flake" style={{ left: `${x}%`, width: s, height: s, animationDuration: `${dur}s`, animationDelay: `${delay}s`, ['--drift' as string]: `${drift}px` }}>
            <use href="#wp-flake" />
          </svg>
        ))}
      </span>
      <span className="wp-shine" />
      {/* the garland sags between the icicles */}
      <span className="wp-garland">
        <svg viewBox="0 0 100 10" preserveAspectRatio="none"><path d="M0 2 Q 12.5 9 25 3 T 50 3 T 75 3 T 100 2" /></svg>
        {BULBS.map(([x, c, delay], i) => (
          <i key={i} style={{ left: `${x}%`, top: `${garlandY(x)}px`, ['--c' as string]: c, animationDelay: `${delay}s` }} />
        ))}
      </span>
      {/* icicles hang from the snow */}
      <svg className="wp-icicles" viewBox="0 0 1000 24" preserveAspectRatio="none">
        {ICICLES.map(([x, len, w], i) => (
          <path key={i} className={i % 5 === 2 ? 'drip' : undefined} d={`M${x * 10 - w} 0 L${x * 10 + w} 0 L${x * 10 + 0.6} ${len} Q${x * 10} ${len + 1.4} ${x * 10 - 0.6} ${len} Z`} fill="url(#wp-ice)" />
        ))}
      </svg>
      {/* snow piled along the top edge */}
      <svg className="wp-cap" viewBox="0 0 1000 16" preserveAspectRatio="none">
        <path d="M0 0H1000V5C985 9 970 6 955 8C935 11 915 6 895 7C870 9 850 12 825 8C805 5 790 9 770 10C745 11 730 6 705 7C680 8 665 12 640 10C620 8 600 5 575 7C550 9 535 12 510 9C490 7 470 5 445 8C420 11 405 9 380 7C360 5 340 9 315 10C295 11 275 7 250 6C228 5 210 9 188 10C165 11 150 7 125 6C100 5 85 9 62 9C40 9 22 6 0 7Z" />
      </svg>
      {/* a drift along the bottom */}
      <svg className="wp-drift" viewBox="0 0 1000 14" preserveAspectRatio="none">
        <path d="M0 14V9C40 4 80 3 120 6C170 10 210 4 260 5C310 6 340 10 390 9C450 7 480 3 540 5C600 7 630 11 690 9C740 7 780 3 840 5C890 7 940 10 1000 6V14Z" />
      </svg>
      <Branch className="wp-branch left" />
      <Branch className="wp-branch right" />
      {/* two baubles on threads */}
      <span className="wp-bauble red" />
      <span className="wp-bauble gold" />
    </span>
  );
}

/** The garland's height under the cap at x % (follows its curve). */
function garlandY(x: number): number {
  const t = (x % 25) / 25;
  return 13 + Math.round(Math.sin(t * Math.PI) * 4);
}

/** Needles along a curved stem, for a fir branch in a corner. */
function needles(): string {
  const out: string[] = [];
  for (let i = 0; i <= 26; i++) {
    const t = i / 26;
    // stem: a soft curve from the corner down and across
    const x = 4 + t * 92, y = 4 + t * 30 + Math.sin(t * Math.PI) * 6;
    const dx = 92, dy = 30 + Math.cos(t * Math.PI) * 6 * Math.PI;
    const a = Math.atan2(dy, dx);
    const len = 13 - t * 6;
    for (const side of [-1, 1]) {
      const b = a + side * 1.0 + (i % 2 ? 0.12 : -0.08);
      out.push(`M${x.toFixed(1)} ${y.toFixed(1)}l${(Math.cos(b) * len).toFixed(1)} ${(Math.sin(b) * len).toFixed(1)}`);
    }
  }
  return out.join('');
}
const NEEDLES = needles();

/** A fir branch with snow on it and a bauble. */
function Branch({ className }: { className: string }) {
  return (
    <svg className={className} viewBox="0 0 110 60">
      <path d="M4 4C30 12 60 24 96 34" stroke="#4a2f1b" strokeWidth="2.2" fill="none" strokeLinecap="round" />
      <path d={NEEDLES} stroke="#1d6b3a" strokeWidth="2.4" strokeLinecap="round" fill="none" />
      <path d={NEEDLES} stroke="#2f9a55" strokeWidth="1.1" strokeLinecap="round" fill="none" transform="translate(0.6 -0.6)" />
      {/* snow resting on top */}
      <path d="M6 2C20 2 34 9 50 14C62 18 74 22 92 27C80 27 66 24 52 20C36 15 20 9 6 6Z" fill="#f2f8ff" opacity=".9" />
      <g className="hang">
        <line x1="58" y1="22" x2="58" y2="40" stroke="rgba(230,240,255,.6)" strokeWidth=".8" />
        <circle cx="58" cy="45" r="6" fill="url(#wp-red)" />
        <rect x="55.5" y="37.5" width="5" height="3" rx=".8" fill="#d9b25a" />
      </g>
      <circle cx="34" cy="27" r="3.4" fill="url(#wp-gold)" />
    </svg>
  );
}

/** A little tree with a star and presents, beside the button on wide screens. */
export function PromoScene() {
  return (
    <span className="wrapped-promo-scene" aria-hidden="true">
      <svg viewBox="0 0 120 76">
        {/* presents */}
        <rect x="6" y="52" width="24" height="20" rx="2" fill="#d63a3a" />
        <rect x="16" y="52" width="4" height="20" fill="#ffd36b" />
        <rect x="6" y="58" width="24" height="4" fill="#ffd36b" />
        <path d="M18 52c-6-8-12-2-6 0M18 52c6-8 12-2 6 0" stroke="#ffd36b" strokeWidth="2" fill="none" />
        <rect x="88" y="56" width="22" height="16" rx="2" fill="#2f7de1" />
        <rect x="97" y="56" width="4" height="16" fill="#f2f8ff" />
        <path d="M99 56c-5-7-10-2-5 0M99 56c5-7 10-2 5 0" stroke="#f2f8ff" strokeWidth="2" fill="none" />
        {/* the tree */}
        <rect x="56" y="62" width="8" height="10" fill="#5a3a22" />
        <path d="M60 10L80 36H72L86 52H76L92 66H28L44 52H34L48 36H40Z" fill="#1d6b3a" />
        <path d="M60 10L80 36H72L86 52H76L92 66H60Z" fill="#17552f" />
        {/* snow on the tiers */}
        <path d="M40 36Q50 32 60 34Q70 32 80 36Q70 38 60 37Q50 38 40 36Z M34 52Q47 47 60 50Q73 47 86 52Q73 54 60 53Q47 54 34 52Z M28 66Q44 61 60 64Q76 61 92 66Q76 68 60 67Q44 68 28 66Z" fill="#eef6ff" opacity=".9" />
        {/* garland lights */}
        {[[52, 27, '#ff5a5a', 0], [66, 30, '#ffd36b', .6], [46, 44, '#6fb7ff', 1.2], [60, 45, '#5ee08b', .3], [74, 43, '#ff5a5a', .9], [40, 59, '#ffd36b', 1.5], [54, 60, '#ff5a5a', .4], [68, 59, '#6fb7ff', 1.1], [82, 60, '#5ee08b', .7]].map(([x, y, c, d], i) => (
          <circle key={i} className="wp-light" cx={x as number} cy={y as number} r="2.2" fill={c as string} style={{ animationDelay: `${d}s`, color: c as string }} />
        ))}
        {/* the star */}
        <path className="wp-star" d="M60 0l2.9 6 6.6.9-4.8 4.6 1.2 6.5L60 14.9l-5.9 3.1 1.2-6.5-4.8-4.6 6.6-.9Z" fill="#ffd36b" />
        {/* snow on the ground */}
        <path d="M0 76V71Q30 66 60 70Q90 66 120 71V76Z" fill="#eef6ff" />
      </svg>
    </span>
  );
}
