'use client';

import { AlertTriangle } from 'lucide-react';
import type { Dispatch, ReactNode, SetStateAction } from 'react';
import type { Block } from '@/lib/blocks';
import type { VisualComposerMode, VisualComposerStyles, VisualComposerTab } from '@/types/unified';
import {
  AdvancedMotionStudio,
  BlockContentStudio,
  BoxModelStudio,
  CodeStudio,
  inspectorTabId,
  inspectorTabPanelId,
  PresetStudio,
  SectionStudio,
  type StylePreset,
  TypographyStudio,
} from './composer';
import type { SetComposerBlock } from './composer/content/leaf-module-props';

/** The tab strip's identity: which tab is showing, and the id prefix it shares. */
export interface ComposerInspectorTabsSlice {
  activeTab: VisualComposerTab;
  /** The prefix the tab strip and its panels share, so `aria-controls` resolves. */
  tabIdBase: string;
}

/** The Content tab: the block's own draft copy. */
export interface ComposerInspectorContentSlice {
  currentBlock: Block;
  setCurrentBlock: SetComposerBlock;
}

/** The design controls: section mode, the block tabs, and the batch rules. */
export interface ComposerInspectorDesignSlice {
  inspectorMode: VisualComposerMode;
  styles: VisualComposerStyles;
  setStyles: Dispatch<SetStateAction<VisualComposerStyles>>;
  compiledClassNames: string;
  onApplyPreset: (preset: StylePreset) => void;
  isSidesLinked: boolean;
  setIsSidesLinked: Dispatch<SetStateAction<boolean>>;
  cycleMarginValue: (current: string, axis?: 'vertical' | 'horizontal') => string;
  cyclePaddingValue: (current: string, axis?: 'vertical' | 'horizontal') => string;
  isBatchMode: boolean;
  /** The anchor id being typed. */
  anchorIdValue: string;
  /** The anchor id is one another block already owns. */
  anchorConflict: boolean;
}

/** The Code tab: raw HTML, inline CSS and the JSON design round-trip. */
export interface ComposerInspectorCodeSlice {
  currentBlock: Block;
  setCurrentBlock: SetComposerBlock;
  styles: VisualComposerStyles;
  setStyles: Dispatch<SetStateAction<VisualComposerStyles>>;
  jsonConfigDraft: string;
  setJsonConfigDraft: (value: string) => void;
  onExportJson: () => void;
  onImportJson: (rawJson?: unknown) => void;
}

/**
 * The panels take slices, not a flat prop list.
 *
 * Every studio control used to widen one record-like prop list, so a new
 * control touched the shell, the panels and nothing else in particular. The
 * slice names are the tabs' concerns: the strip's identity, the copy, the
 * design controls and the code escape hatch. A control widens the concern it
 * belongs to. The four design tabs share one design slice on purpose — they
 * edit one style object — so a new design control widens one contract instead
 * of being copied into four near-identical ones.
 */
export interface ComposerInspectorPanelsProps {
  tabs: ComposerInspectorTabsSlice;
  content: ComposerInspectorContentSlice;
  design: ComposerInspectorDesignSlice;
  code: ComposerInspectorCodeSlice;
}

/**
 * One tab's panel.
 *
 * Only the active panel renders, which is what keeps the strip cheap; the
 * wrapper exists so that panel carries the role, id and label its tab points
 * at. Without it the strip is six buttons pretending to be tabs — announced as
 * a row of toggles, with nothing telling a screen reader that choosing one
 * changed the content below it.
 */
function ComposerTabPanel({
  idBase,
  tab,
  activeTab,
  children,
}: {
  idBase: string;
  tab: VisualComposerTab;
  activeTab: VisualComposerTab;
  children: ReactNode;
}) {
  if (activeTab !== tab) return null;
  return (
    <div
      role="tabpanel"
      id={inspectorTabPanelId(idBase, tab)}
      aria-labelledby={inspectorTabId(idBase, tab)}
    >
      {children}
    </div>
  );
}

/**
 * The composer's tab panels.
 *
 * Section mode is one studio; block mode is six tab panels. The shell keeps
 * the tab strip, the mini preview and the footer, so this module only decides
 * which studio a chosen tab shows — the studios themselves stay the modules
 * that own their controls.
 */
export function ComposerInspectorPanels({
  tabs,
  content,
  design,
  code,
}: ComposerInspectorPanelsProps) {
  const { activeTab, tabIdBase } = tabs;

  return (
    <>
      {/* ── Section / Row Mode Settings ───────────────────────────────── */}
      {design.inspectorMode === 'section' && (
        <SectionStudio
          styles={design.styles}
          setStyles={design.setStyles}
          compiledClassNames={design.compiledClassNames}
        />
      )}

      {/* ── Block Mode Tabs ─────────────────────────────────────────── */}
      {design.inspectorMode === 'block' && (
        <>
          <ComposerTabPanel idBase={tabIdBase} tab="content" activeTab={activeTab}>
            <BlockContentStudio
              currentBlock={content.currentBlock}
              setCurrentBlock={content.setCurrentBlock}
            />
          </ComposerTabPanel>

          <ComposerTabPanel idBase={tabIdBase} tab="presets" activeTab={activeTab}>
            <PresetStudio
              onApplyPreset={design.onApplyPreset}
              styles={design.styles}
              setStyles={design.setStyles}
            />
          </ComposerTabPanel>

          <ComposerTabPanel idBase={tabIdBase} tab="design" activeTab={activeTab}>
            <BoxModelStudio
              styles={design.styles}
              setStyles={design.setStyles}
              currentBlock={content.currentBlock}
              isSidesLinked={design.isSidesLinked}
              setIsSidesLinked={design.setIsSidesLinked}
              cycleMarginValue={design.cycleMarginValue}
              cyclePaddingValue={design.cyclePaddingValue}
            />
          </ComposerTabPanel>

          <ComposerTabPanel idBase={tabIdBase} tab="typography" activeTab={activeTab}>
            <TypographyStudio styles={design.styles} setStyles={design.setStyles} />
          </ComposerTabPanel>

          <ComposerTabPanel idBase={tabIdBase} tab="code" activeTab={activeTab}>
            <CodeStudio
              currentBlock={code.currentBlock}
              setCurrentBlock={code.setCurrentBlock}
              styles={code.styles}
              setStyles={code.setStyles}
              customStyleInputId="block-custom-style-input"
              jsonConfigDraft={code.jsonConfigDraft}
              setJsonConfigDraft={code.setJsonConfigDraft}
              onExportJson={code.onExportJson}
              onImportJson={code.onImportJson}
            />
          </ComposerTabPanel>

          <ComposerTabPanel idBase={tabIdBase} tab="advanced" activeTab={activeTab}>
            {/*
              Say it while the id is being typed. The save guard still refuses
              the write; this is the warning that makes the refusal a surprise
              avoided rather than a click that did nothing.
            */}
            {design.anchorConflict ? (
              <p
                role="alert"
                className="flex items-start gap-1.5 rounded-xl border border-rose-400/40 bg-rose-500/10 px-3 py-2 text-[11px] leading-relaxed text-rose-200"
              >
                <AlertTriangle size={12} className="mt-0.5 shrink-0" />
                <span>
                  <strong>#{design.anchorIdValue}</strong> is already used by another block on this
                  page. Duplicate ids break in-page links — pick a different anchor id.
                </span>
              </p>
            ) : null}

            {/*
              An anchor id identifies one element, so a batch never writes one.
              Offering the field anyway would invite a change that is silently
              dropped on apply; the field is absent and the reason is stated.
            */}
            {design.isBatchMode ? (
              <p className="rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-[10px] leading-relaxed text-slate-300">
                Anchor ids identify one block, so they stay per block and are not part of a batch.
              </p>
            ) : null}

            <AdvancedMotionStudio
              styles={design.styles}
              setStyles={design.setStyles}
              anchorIdInputId={design.isBatchMode ? undefined : 'block-anchor-id-input'}
              compiledClassNames={design.compiledClassNames}
            />
          </ComposerTabPanel>
        </>
      )}
    </>
  );
}
