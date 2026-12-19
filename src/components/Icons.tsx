/** Small inline SVG icons used by the game UI. */
type P = { size?: string };
const svg = (path: React.ReactNode, vb = '0 0 24 24') => ({ size = '1em' }: P) => (
  <svg viewBox={vb} width={size} height={size} fill="currentColor" aria-hidden="true">
    {path}
  </svg>
);

export const SoundOn = svg(<path d="M3 9v6h4l5 4V5L7 9H3zm13.5 3A4.5 4.5 0 0 0 14 8v8a4.5 4.5 0 0 0 2.5-4zM14 3.2v2.1a7 7 0 0 1 0 13.4v2.1a9 9 0 0 0 0-17.6z" />);
export const SoundOff = svg(<path d="M3 9v6h4l5 4V5L7 9H3zm13.6 3 2.7-2.7-1.4-1.4-2.7 2.7-2.7-2.7-1.4 1.4 2.7 2.7-2.7 2.7 1.4 1.4 2.7-2.7 2.7 2.7 1.4-1.4z" />);
export const Music = svg(<path d="M19 3 9 5v10.6A3.5 3.5 0 1 0 11 18.5V9l6-1.2v5.8A3.5 3.5 0 1 0 19 16.5z" />);
export const MusicOff = svg(<path d="M19 3 9 5v3.2l10 10V3zM3.3 2.9 2 4.2l7 7v4.4A3.5 3.5 0 1 0 11 18.5v-5.3l8.8 8.8 1.3-1.3z" />);
export const Info = svg(<path d="M11 10h2v8h-2zm0-4h2v2h-2z" />);
export const Fullscreen = svg(<path d="M4 4h6v2H6v4H4zm10 0h6v6h-2V6h-4zM4 14h2v4h4v2H4zm14 0h2v6h-6v-2h4z" />);
export const ExitFullscreen = svg(<path d="M8 4h2v6H4V8h4zm6 0h2v4h4v2h-6zM4 14h6v6H8v-4H4zm10 0h6v2h-4v4h-2z" />);
export const History = svg(<path d="M13 3a9 9 0 0 0-9 9H1l4 4 4-4H6a7 7 0 1 1 2.1 5l-1.4 1.4A9 9 0 1 0 13 3zm-1 5v5l4.3 2.5.7-1.2-3.5-2.1V8z" />);
export const Trophy = svg(<path d="M18 4V2H6v2H2v3a4 4 0 0 0 4 4h.4A6 6 0 0 0 11 14.9V18H7v3h10v-3h-4v-3.1a6 6 0 0 0 4.6-3.9h.4a4 4 0 0 0 4-4V4zM4 7V6h2v3a2 2 0 0 1-2-2zm16 0a2 2 0 0 1-2 2V6h2z" />);
export const Gear = svg(<path d="M19.4 13a7.6 7.6 0 0 0 0-2l2.1-1.6-2-3.5-2.5 1a7.4 7.4 0 0 0-1.7-1L15 3h-4l-.4 2.9a7.4 7.4 0 0 0-1.7 1l-2.5-1-2 3.5L6.5 11a7.6 7.6 0 0 0 0 2l-2.1 1.6 2 3.5 2.5-1a7.4 7.4 0 0 0 1.7 1L11 21h4l.4-2.9a7.4 7.4 0 0 0 1.7-1l2.5 1 2-3.5zM13 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7z" />);
export const Close = svg(<path d="m6.4 5 5.6 5.6L17.6 5 19 6.4 13.4 12l5.6 5.6-1.4 1.4-5.6-5.6L6.4 19 5 17.6l5.6-5.6L5 6.4z" />);
export const Chevrons = svg(<path d="M12 3 3 11.5l2.2 2.2L12 7.3l6.8 6.4 2.2-2.2zm0 7L3 18.5l2.2 2.2L12 14.3l6.8 6.4 2.2-2.2z" />);

export function Coin({ size = '1em' }: P) {
  return (
    <svg viewBox="0 0 32 32" width={size} height={size} aria-hidden="true">
      <defs>
        <radialGradient id="cg" cx="40%" cy="35%" r="70%">
          <stop offset="0" stopColor="#fff6b0" />
          <stop offset=".45" stopColor="#ffcf3a" />
          <stop offset="1" stopColor="#c27a08" />
        </radialGradient>
      </defs>
      <circle cx="16" cy="16" r="15" fill="#9a5a05" />
      <circle cx="16" cy="16" r="13" fill="url(#cg)" />
      <circle cx="16" cy="16" r="9.5" fill="none" stroke="#d99412" strokeWidth="1.5" />
      <text x="16" y="21.5" textAnchor="middle" fontSize="14" fontWeight="900" fill="#b06c06" fontFamily="sans-serif">$</text>
    </svg>
  );
}

export function CoinStack({ size = '1em' }: P) {
  const coin = (x: number, y: number, k: number) => (
    <g key={k}>
      <ellipse cx={x} cy={y + 3} rx="11" ry="4.5" fill="#a86207" />
      <rect x={x - 11} y={y} width="22" height="3" fill="#c98010" />
      <ellipse cx={x} cy={y} rx="11" ry="4.5" fill="#ffd043" stroke="#c98010" strokeWidth=".8" />
    </g>
  );
  const coins = [];
  let k = 0;
  for (let i = 0; i < 4; i++) coins.push(coin(14, 40 - i * 5, k++));
  for (let i = 0; i < 6; i++) coins.push(coin(30, 42 - i * 5, k++));
  for (let i = 0; i < 3; i++) coins.push(coin(46, 44 - i * 5, k++));
  return (
    <svg viewBox="0 0 60 50" width={size} height={size} aria-hidden="true">
      {coins}
    </svg>
  );
}
