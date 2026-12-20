// A card with a title bar (UI.md 2.3: 18px 24px, bottom border). aside is
// optional content on the right of the title, such as a chart legend.
export default function SectionCard({ title, aside, className = '', children }) {
  return (
    <section className={`overflow-hidden rounded-xl border border-border bg-surface ${className}`}>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-6 py-[18px]">
        <h2 className="text-[16px] font-semibold">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}
