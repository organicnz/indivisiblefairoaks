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

export interface ComposerInspectorPanelsProps {
  activeTab: VisualComposerTab;
  inspectorMode: VisualComposerMode;
  /** The prefix the tab strip and its panels share, so `aria-controls` resolves. */
  tabIdBase: string;
  styles: VisualComposerStyles;
  setStyles: Dispatch<SetStateAction<VisualComposerStyles>>;
  onApplyPreset: (preset: StylePreset) => void;
  currentBlock: Block;
  setCurrentBlock: (block: Block) => void;
  compiledClassNames: string;
  isSidesLinked: boolean;
  setIsSidesLinked: Dispatch<SetStateAction<boolean>>;
  cycleMarginValue: (current: string, axis?: 'vertical' | 'horizontal') => string;
  cyclePaddingValue: (current: string, axis?: 'vertical' | 'horizontal') => string;
  jsonConfigDraft: string;
  setJsonConfigDraft: (value: string) => void;
  onExportJson: () => void;
  onImportJson: (rawJson?: unknown) => void;
  isBatchMode: boolean;
  /** The anchor id being typed. */
  anchorIdValue: string;
  /** The anchor id is one another block already owns. */
  anchorConflict: boolean;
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
  activeTab,
  inspectorMode,
  tabIdBase,
  styles,
  setStyles,
  onApplyPreset,
  currentBlock,
  setCurrentBlock,
  compiledClassNames,
  isSidesLinked,
  setIsSidesLinked,
  cycleMarginValue,
  cyclePaddingValue,
  jsonConfigDraft,
  setJsonConfigDraft,
  onExportJson,
  onImportJson,
  isBatchMode,
  anchorIdValue,
  anchorConflict,
}: ComposerInspectorPanelsProps) {
  return (
    <>
      {/* ── Section / Row Mode Settings ───────────────────────────────── */}
      {inspectorMode === 'section' && (
        <SectionStudio
          styles={styles}
          setStyles={setStyles}
          compiledClassNames={compiledClassNames}
        />
      )}

      {/* ── Block Mode Tabs ─────────────────────────────────────────── */}
      {inspectorMode === 'block' && (
        <>
          <ComposerTabPanel idBase={tabIdBase} tab="content" activeTab={activeTab}>
            <BlockContentStudio currentBlock={currentBlock} setCurrentBlock={setCurrentBlock} />
          </ComposerTabPanel>

          <ComposerTabPanel idBase={tabIdBase} tab="presets" activeTab={activeTab}>
            <PresetStudio onApplyPreset={onApplyPreset} styles={styles} setStyles={setStyles} />
          </ComposerTabPanel>

          <ComposerTabPanel idBase={tabIdBase} tab="design" activeTab={activeTab}>
            <BoxModelStudio
              styles={styles}
              setStyles={setStyles}
              currentBlock={currentBlock}
              isSidesLinked={isSidesLinked}
              setIsSidesLinked={setIsSidesLinked}
              cycleMarginValue={cycleMarginValue}
              cyclePaddingValue={cyclePaddingValue}
            />
          </ComposerTabPanel>

          <ComposerTabPanel idBase={tabIdBase} tab="typography" activeTab={activeTab}>
            <TypographyStudio styles={styles} setStyles={setStyles} />
          </ComposerTabPanel>

          <ComposerTabPanel idBase={tabIdBase} tab="code" activeTab={activeTab}>
            <CodeStudio
              currentBlock={currentBlock}
              setCurrentBlock={setCurrentBlock}
              styles={styles}
              setStyles={setStyles}
              customStyleInputId="block-custom-style-input"
              jsonConfigDraft={jsonConfigDraft}
              setJsonConfigDraft={setJsonConfigDraft}
              onExportJson={onExportJson}
              onImportJson={onImportJson}
            />
          </ComposerTabPanel>

          <ComposerTabPanel idBase={tabIdBase} tab="advanced" activeTab={activeTab}>
            {/*
              Say it while the id is being typed. The save guard still refuses
              the write; this is the warning that makes the refusal a surprise
              avoided rather than a click that did nothing.
            */}
            {anchorConflict ? (
              <p
                role="alert"
                className="flex items-start gap-1.5 rounded-xl border border-rose-400/40 bg-rose-500/10 px-3 py-2 text-[11px] leading-relaxed text-rose-200"
              >
                <AlertTriangle size={12} className="mt-0.5 shrink-0" />
                <span>
                  <strong>#{anchorIdValue}</strong> is already used by another block on this page.
                  Duplicate ids break in-page links — pick a different anchor id.
                </span>
              </p>
            ) : null}

            {/*
              An anchor id identifies one element, so a batch never writes one.
              Offering the field anyway would invite a change that is silently
              dropped on apply; the field is absent and the reason is stated.
            */}
            {isBatchMode ? (
              <p className="rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-[10px] leading-relaxed text-slate-300">
                Anchor ids identify one block, so they stay per block and are not part of a batch.
              </p>
            ) : null}

            <AdvancedMotionStudio
              styles={styles}
              setStyles={setStyles}
              anchorIdInputId={isBatchMode ? undefined : 'block-anchor-id-input'}
              compiledClassNames={compiledClassNames}
            />
          </ComposerTabPanel>
        </>
      )}
    </>
  );
}
