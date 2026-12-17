'use client';

import {
  Activity,
  Database,
  Eye,
  Layers,
  Monitor,
  Moon,
  RotateCw,
  Search,
  ShieldCheck,
  Smartphone,
  Sun,
  Tablet,
} from 'lucide-react';
import { themeModeLabel } from '@/lib/theme';
import type { VisualEditorSidebarProps } from './VisualEditorSidebar';

/**
 * The default sidebar zone's command, display, theme, viewport and jump
 * controls. Everything here reads the current page state and calls the
 * overlay's existing handlers; it does not own any of that state.
 */
export function DefaultContextQuickActions(props: VisualEditorSidebarProps) {
  const {
    sections,
    modifiedBlocks,
    modifiedDataPoints,
    showSectionBadges,
    showAllSectionBorders,
    showInspector,
    viewportMode,
    deviceOrientation,
    themeMode,
    effectiveTheme,
  } = props;

  const changeCount = modifiedBlocks.length + modifiedDataPoints.length;
  const showChangeCount = props.dirty || modifiedDataPoints.length > 0;
  const themePreviewLabel = `${themeModeLabel(themeMode)}${themeMode === 'system' ? ` (${effectiveTheme})` : ''}`;

  return (
    <>
      {/* ── Command palette & tools ────────────────────────────────────── */}
      <div className="flex flex-col gap-2">
        <button
          type="button"
          onClick={props.onOpenCommandPalette}
          title="Open Command Palette & Jump to Block/DataPoint (⌘K)"
          className="inline-flex w-full items-center gap-1.5 rounded-lg border border-accent-gold/40 bg-accent-gold/10 px-2.5 py-1.5 text-xs font-bold text-accent-gold transition-colors hover:bg-accent-gold/20 cursor-pointer"
        >
          <Search size={13} className="text-accent-gold" />
          <span className="flex-1 text-left">Command</span>
          <kbd className="rounded bg-black/30 px-1 py-0.5 text-[9px] font-mono">⌘K</kbd>
        </button>

        <div className="flex gap-2">
          <button
            type="button"
            onClick={props.onOpenDataPointDrawer}
            title="Open Page DataPoints Matrix (⌘K -> DataPoints)"
            aria-label="Open DataPoints Matrix"
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-sky-400/30 bg-sky-500/10 px-2.5 py-1.5 text-xs font-bold text-sky-300 transition-colors hover:bg-sky-500/20 cursor-pointer"
          >
            <Database size={13} className="text-sky-400" />
            <span>DataPoints</span>
          </button>

          <button
            type="button"
            onClick={props.onOpenA11yAuditor}
            title="Run in-page Accessibility, SEO, and DataPoint audit (⌘⇧A)"
            aria-label="Run Civic A11y and Health Audit"
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs font-bold text-ink-on-dark transition-colors hover:bg-white/10 cursor-pointer"
          >
            <ShieldCheck size={13} className="text-emerald-400" />
            <span>Audit</span>
          </button>
        </div>

        <button
          type="button"
          onClick={props.onOpenDiffModal}
          title="Review visual changes and draft diff against published version (⌘⇧V)"
          className={`inline-flex w-full items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
            props.dirty || modifiedDataPoints.length > 0
              ? 'border-accent-gold/40 bg-accent-gold/15 text-accent-gold hover:bg-accent-gold/25'
              : 'border-white/10 bg-white/5 text-ink-on-dark hover:bg-white/10'
          }`}
        >
          <Activity size={13} className="text-accent-gold" />
          <span className="flex-1 text-left">Diff</span>
          {showChangeCount && (
            <span className="rounded-full bg-accent-gold/20 px-1.5 py-0.2 text-[9px] font-mono font-bold text-accent-gold">
              {changeCount}
            </span>
          )}
        </button>
      </div>

      {/* ── Display toggles ────────────────────────────────────────────── */}
      <div className="flex flex-col gap-2">
        <button
          type="button"
          onClick={props.onToggleInspector}
          title={
            showInspector
              ? 'Disable live element hover inspector HUD'
              : 'Enable live element hover inspector HUD'
          }
          aria-pressed={showInspector}
          className={`inline-flex w-full items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
            showInspector
              ? 'border-emerald-500/50 bg-emerald-500/20 text-emerald-300'
              : 'border-white/10 bg-white/5 text-ink-muted-on-dark hover:bg-white/10'
          }`}
        >
          <Eye size={13} />
          <span className="flex-1 text-left">Element HUD: {showInspector ? 'ON' : 'OFF'}</span>
        </button>

        <div className="flex gap-2">
          <button
            type="button"
            onClick={props.onToggleBadges}
            title={
              showSectionBadges ? 'Hide in-page section badges' : 'Show in-page section badges'
            }
            aria-pressed={showSectionBadges}
            className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-bold transition-colors ${
              showSectionBadges
                ? 'border-accent-gold/50 bg-accent-gold/20 text-accent-gold'
                : 'border-white/10 bg-white/5 text-ink-muted-on-dark hover:bg-white/10'
            }`}
          >
            <Layers size={13} />
            <span>Badges: {showSectionBadges ? 'ON' : 'OFF'}</span>
          </button>

          <button
            type="button"
            onClick={props.onToggleFrames}
            title={showAllSectionBorders ? 'Hide section frames' : 'Show section frames'}
            aria-pressed={showAllSectionBorders}
            className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-bold transition-colors ${
              showAllSectionBorders
                ? 'border-accent-gold/50 bg-accent-gold/20 text-accent-gold'
                : 'border-white/10 bg-white/5 text-ink-muted-on-dark hover:bg-white/10'
            }`}
          >
            <Eye size={13} />
            <span>Frames: {showAllSectionBorders ? 'ON' : 'OFF'}</span>
          </button>
        </div>
      </div>

      {/* ── Theme preview ──────────────────────────────────────────────── */}
      <button
        type="button"
        onClick={props.onCycleTheme}
        title={`Preview theme: ${themePreviewLabel} (click to cycle)`}
        className="inline-flex w-full items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs font-bold text-ink-on-dark transition-colors duration-200 hover:bg-white/10 hover:text-white active:scale-95 cursor-pointer touch-manipulation focus-visible:ring-1 focus-visible:ring-accent-gold"
      >
        {themeMode === 'light' ? (
          <Sun size={13} className="animate-in fade-in zoom-in-75 text-amber-300 duration-200" />
        ) : themeMode === 'dark' ? (
          <Moon size={13} className="animate-in fade-in zoom-in-75 text-blue-300 duration-200" />
        ) : (
          <span className="relative flex items-center justify-center">
            <Monitor
              size={13}
              className="animate-in fade-in zoom-in-75 text-emerald-300 duration-200"
            />
            <span
              aria-hidden="true"
              className={`absolute -right-0.5 -top-0.5 size-1.5 rounded-full ring-1 ring-secondary ${
                effectiveTheme === 'dark' ? 'bg-sky-400' : 'bg-amber-400'
              }`}
            />
          </span>
        )}
        <span className="flex-1 text-left capitalize">
          {themeModeLabel(themeMode)}
          {themeMode === 'system' ? (
            <span className="ml-1 text-[10px] font-medium lowercase text-ink-muted-on-dark">
              ({effectiveTheme})
            </span>
          ) : null}
        </span>
      </button>

      {/* ── Viewport switcher ──────────────────────────────────────────── */}
      <fieldset
        aria-label="Responsive viewport preview"
        className="inline-flex w-full items-center rounded-lg border border-white/10 bg-white/5 p-0.5"
      >
        <legend className="sr-only">Responsive viewport preview</legend>
        <button
          type="button"
          onClick={() => props.onSetViewportMode('desktop')}
          title="Desktop full viewport (100% width)"
          aria-label="Desktop viewport"
          aria-pressed={viewportMode === 'desktop'}
          className={`flex-1 rounded-md p-1.5 text-xs font-bold transition-colors ${
            viewportMode === 'desktop'
              ? 'bg-accent-gold/20 text-accent-gold'
              : 'text-ink-muted-on-dark hover:text-white'
          }`}
        >
          <Monitor size={13} />
        </button>
        <button
          type="button"
          onClick={() => props.onSetViewportMode('tablet')}
          title="Tablet viewport preview (768px width)"
          aria-label="Tablet viewport"
          aria-pressed={viewportMode === 'tablet'}
          className={`flex-1 rounded-md p-1.5 text-xs font-bold transition-colors ${
            viewportMode === 'tablet'
              ? 'bg-accent-gold/20 text-accent-gold'
              : 'text-ink-muted-on-dark hover:text-white'
          }`}
        >
          <Tablet size={13} />
        </button>
        <button
          type="button"
          onClick={() => props.onSetViewportMode('mobile')}
          title="Mobile viewport preview (390px iPhone width)"
          aria-label="Mobile viewport"
          aria-pressed={viewportMode === 'mobile'}
          className={`flex-1 rounded-md p-1.5 text-xs font-bold transition-colors ${
            viewportMode === 'mobile'
              ? 'bg-accent-gold/20 text-accent-gold'
              : 'text-ink-muted-on-dark hover:text-white'
          }`}
        >
          <Smartphone size={13} />
        </button>
        {viewportMode !== 'desktop' && (
          <>
            <button
              type="button"
              onClick={props.onRotateOrientation}
              title={`Rotate device orientation (${deviceOrientation === 'portrait' ? 'Landscape' : 'Portrait'})`}
              aria-label="Rotate device orientation"
              className="rounded-md p-1.5 text-xs font-bold text-accent-gold transition-colors hover:bg-white/10"
            >
              <RotateCw size={13} />
            </button>
            <span className="px-1.5 text-[10px] font-mono font-bold text-accent-gold">
              {viewportMode === 'mobile'
                ? deviceOrientation === 'portrait'
                  ? '390px'
                  : '844px'
                : deviceOrientation === 'portrait'
                  ? '768px'
                  : '1024px'}
            </span>
          </>
        )}
      </fieldset>

      {/* ── Jump to block ──────────────────────────────────────────────── */}
      {sections.length > 0 && (
        <select
          aria-label="Jump to block"
          onChange={(e) => {
            const blockIndex = Number.parseInt(e.target.value, 10);
            if (Number.isInteger(blockIndex)) props.onJumpToBlock(blockIndex);
          }}
          className="w-full rounded-lg border border-white/15 bg-white/10 px-2.5 py-1.5 text-xs font-bold text-ink-on-dark hover:bg-white/15 focus:outline-none focus:ring-2 focus:ring-accent-gold"
          value=""
        >
          <option value="" disabled className="bg-secondary text-ink-on-dark">
            Jump to block…
          </option>
          {sections.map((sec) => (
            <option key={sec.key} value={sec.blockIndex} className="bg-secondary text-ink-on-dark">
              {sec.ordinal}. {sec.label}
            </option>
          ))}
        </select>
      )}
    </>
  );
}
