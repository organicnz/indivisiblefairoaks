'use client';

type StudioPresetCardData = {
  id: string;
  name: string;
  badge: string;
  description: string;
};

type StudioPresetTileData = {
  name: string;
  badge: string;
};

const STUDIO_PRESET_CARD_CLASS =
  'group p-2 rounded-md border border-border/40 bg-card/40 hover:bg-card hover:border-amber-500/40 text-left transition-all';

const STUDIO_PRESET_TILE_CLASS =
  'flex items-center justify-between text-left px-2 py-1.5 rounded-lg border border-white/10 bg-white/5 hover:bg-white/10 hover:border-accent-gold/40 transition-all cursor-pointer group';

type StudioPresetPanelProps<T extends StudioPresetCardData> = {
  heading: string;
  hint: string;
  presets: readonly T[];
  testIdPrefix: string;
  onApply: (preset: T) => void;
  cardClassName?: string;
};

/**
 * The shared one-click preset controls for the visual composer studios.
 *
 * `StudioPresetPanel` owns the rich preset panel used by the motion, section
 * and typography studios: its heading/hint row, two-column grid, card anatomy
 * (name, badge and description), `data-testid` attributes built from
 * `testIdPrefix` and click wiring. `cardClassName` is the only presentation
 * override, for the editorial studio's focus-ring card style.
 *
 * `StudioPresetTile` owns the compact gold-badge preset button used in the
 * dense live panels. The caller keeps its surrounding heading, optional reset
 * action and grid.
 *
 * Does not own:
 * - preset definitions, option data, selection state or reset copy;
 * - style state, immutable style updates, compilation, serialization or
 *   persistence;
 * - toast copy/timing or any other side effects; callers run these inside
 *   `onApply`, so the controls stay presentational and click timing stays the
 *   caller's;
 * - the live preview panels, studio section chrome or composed editor surface.
 */
export function StudioPresetPanel<T extends StudioPresetCardData>({
  heading,
  hint,
  presets,
  testIdPrefix,
  onApply,
  cardClassName,
}: StudioPresetPanelProps<T>) {
  return (
    <div>
      <div className="flex items-center justify-between mb-1.5">
        <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
          {heading}
        </span>
        <span className="text-[10px] text-slate-400">{hint}</span>
      </div>
      <div className="grid grid-cols-2 gap-1.5">
        {presets.map((preset) => (
          <button
            key={preset.id}
            type="button"
            data-testid={`${testIdPrefix}${preset.id}`}
            onClick={() => onApply(preset)}
            className={cardClassName ?? STUDIO_PRESET_CARD_CLASS}
          >
            <div className="flex items-center justify-between mb-0.5">
              <span className="text-[11px] font-medium text-foreground group-hover:text-accent-gold transition-colors">
                {preset.name}
              </span>
              <span className="text-[9px] px-1 py-0.2 rounded bg-white/5 text-slate-400 border border-white/10">
                {preset.badge}
              </span>
            </div>
            <p className="text-[10px] text-slate-400 line-clamp-1">{preset.description}</p>
          </button>
        ))}
      </div>
    </div>
  );
}

type StudioPresetTileProps = {
  preset: StudioPresetTileData;
  onApply: () => void;
};

export function StudioPresetTile({ preset, onApply }: StudioPresetTileProps) {
  return (
    <button type="button" onClick={() => onApply()} className={STUDIO_PRESET_TILE_CLASS}>
      <span className="text-[10px] font-medium text-white group-hover:text-accent-gold truncate">
        {preset.name}
      </span>
      <span className="text-[8px] px-1 py-0.2 rounded font-mono font-bold bg-accent-gold/20 text-accent-gold border border-accent-gold/30 shrink-0 ml-1">
        {preset.badge}
      </span>
    </button>
  );
}
