import { ChevronRight, FileText, FolderOpen, Music, PhoneCall, Printer, Users } from 'lucide-react';
import {
  ARCHIVE_HREF,
  PRINTABLE_HANDOUTS,
  type PrintableHandout,
} from '@/components/ui/meeting-materials-data';

function renderHandoutIcon(name: PrintableHandout['iconName']) {
  switch (name) {
    case 'phone':
      return <PhoneCall className="text-secondary-ink dark:text-accent-gold" size={20} />;
    case 'users':
      return <Users className="text-primary-ink dark:text-primary-on-dark-muted" size={20} />;
    case 'music':
      return <Music className="text-accent-gold" size={20} />;
    default:
      return <FileText className="text-secondary-ink dark:text-accent-gold" size={20} />;
  }
}

/** The printable-handouts tab: print notice, handout cards and archive card. */
export function PrintableHandoutsPanel() {
  return (
    <div className="space-y-5">
      <div className="flex items-start gap-3 border border-primary/20 bg-primary/5 p-4 text-xs text-foreground dark:text-ink-on-dark">
        <Printer className="text-accent-gold shrink-0 mt-0.5" size={18} />
        <p className="site-measure leading-relaxed">
          These materials are formatted for standard 8.5&quot; × 11&quot; letter printing. Use them
          for monthly meetings, community canvassing tables, or door-to-door neighbor conversations.
          Need physical copies pre-printed? Ask Christiana or chapter leadership at the sign-in
          desk.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        {PRINTABLE_HANDOUTS.map((handout) => (
          <div
            key={handout.id}
            className="civic-panel civic-card-lift flex flex-col justify-between p-5 hover:border-primary/40"
          >
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <div className="border border-border bg-surface-muted p-2">
                    {renderHandoutIcon(handout.iconName)}
                  </div>
                  <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground dark:text-ink-on-dark">
                    {handout.category}
                  </span>
                </div>
                <span className="border border-border bg-surface-muted px-2 py-0.5 font-mono text-[10px] text-muted-foreground dark:text-ink-on-dark">
                  {handout.pages} • {handout.format}
                </span>
              </div>

              <h3 className="font-display text-xl font-semibold tracking-[-0.02em]">
                {handout.title}
              </h3>
              <p className="site-measure text-xs sm:text-sm text-muted-foreground dark:text-ink-on-dark leading-relaxed">
                {handout.description}
              </p>
            </div>

            <div className="pt-4 mt-4 border-t border-border flex items-center justify-between gap-4">
              <span className="text-[11px] text-muted-foreground dark:text-ink-muted-on-dark">
                Ready for Print &amp; Distribution
              </span>
              <a
                href={ARCHIVE_HREF}
                className="inline-flex min-h-11 items-center gap-1.5 border border-primary bg-primary px-4 py-2.5 text-[11px] font-bold uppercase tracking-[0.12em] text-white transition-colors hover:bg-primary-dark"
              >
                <FolderOpen size={14} />
                <span>Browse Archive</span>
              </a>
            </div>
          </div>
        ))}
      </div>

      {/* Archive repository card */}
      <div className="flex flex-col items-center justify-between gap-4 border border-border bg-surface-muted p-5 sm:flex-row">
        <div className="flex items-center gap-3">
          <FolderOpen size={24} className="text-accent-gold shrink-0" />
          <div>
            <h4 className="font-bold text-sm text-foreground dark:text-white">
              Looking for past meeting slide decks, signs, or flyers?
            </h4>
            <p className="text-xs text-muted-foreground dark:text-ink-on-dark mt-0.5">
              The chapter archive preserves public collateral from the old site.
            </p>
          </div>
        </div>
        <a
          href={ARCHIVE_HREF}
          className="inline-flex min-h-11 shrink-0 items-center gap-1.5 border border-border bg-surface-card px-4 py-2.5 text-[11px] font-bold uppercase tracking-[0.12em] text-foreground transition-colors hover:border-primary/40"
        >
          <span>Browse Archive</span>
          <ChevronRight size={14} />
        </a>
      </div>
    </div>
  );
}
