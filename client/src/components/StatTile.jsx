// Stat card from UI.md 3.5. tone picks the colours: the Down tile is the only
// one with a danger surface; Up and Paused only change the value colour.
const TONES = {
  default: { tile: 'border-border bg-surface', label: 'text-text-muted', value: 'text-text' },
  up: { tile: 'border-border bg-surface', label: 'text-text-muted', value: 'text-accent' },
  // #F3A7A0 is the one label colour UI.md 3.5 gives outside the token list.
  down: { tile: 'border-danger-border bg-danger-surface', label: 'text-[#F3A7A0]', value: 'text-danger' },
  paused: { tile: 'border-border bg-surface', label: 'text-text-muted', value: 'text-text-muted' },
  // "No data yet" is shown in text-muted (UI.md 3.11).
  muted: { tile: 'border-border bg-surface', label: 'text-text-muted', value: 'text-text-muted' },
};

export default function StatTile({ label, value, tone = 'default', mono = false, size = 'lg' }) {
  const colours = TONES[tone] ?? TONES.default;
  const valueSize = size === 'lg' ? 'text-[26px]' : 'text-[24px]';

  return (
    <div className={`rounded-xl border px-5 py-[18px] ${colours.tile}`}>
      <p className={`text-[13px] ${colours.label}`}>{label}</p>
      <p className={`mt-1 font-bold leading-tight ${valueSize} ${colours.value} ${mono ? 'font-mono' : ''}`}>
        {value}
      </p>
    </div>
  );
}
