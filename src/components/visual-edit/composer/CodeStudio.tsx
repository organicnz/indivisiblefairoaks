'use client';

import type { Block } from '@/lib/blocks';
import type { VisualComposerCodeTab, VisualComposerStyles } from '@/types/unified';
import { CodeCustomStylesStudio, CodeHtmlStudio, CodeJsonExchangeStudio } from './code';
import { StudioSubTabs, useStudioSubTabs } from './ui';

export { CodeCustomStylesStudio, CodeHtmlStudio, CodeJsonExchangeStudio };

export type CodeStudioTab = VisualComposerCodeTab;

export const CODE_STUDIO_TABS: readonly {
  id: VisualComposerCodeTab;
  label: string;
}[] = [
  { id: 'all', label: 'All Code Controls' },
  { id: 'html', label: 'HTML Markup' },
  { id: 'styles', label: 'Custom Styles & Inlines' },
  { id: 'json', label: 'JSON Config Exchange' },
] as const;

export interface CodeStudioProps {
  currentBlock: Block;
  setCurrentBlock: (block: Block) => void;
  styles: VisualComposerStyles;
  setStyles: React.Dispatch<React.SetStateAction<VisualComposerStyles>>;
  activeCodeTab?: VisualComposerCodeTab;
  onCodeTabChange?: (tab: VisualComposerCodeTab) => void;
  rawHtmlInputId?: string;
  blockAnchorIdInputId?: string;
  customClassesInputId?: string;
  customStyleInputId?: string;
  designJsonInputId?: string;
  jsonConfigDraft: string;
  setJsonConfigDraft: (draft: string) => void;
  onExportJson: () => void;
  onImportJson: () => void;
}

export function CodeStudio({
  currentBlock,
  setCurrentBlock,
  styles,
  setStyles,
  activeCodeTab,
  onCodeTabChange,
  rawHtmlInputId = 'raw-html-editor-input',
  blockAnchorIdInputId = 'block-anchor-id-input',
  customClassesInputId = 'block-custom-classes-input',
  customStyleInputId = 'code-custom-style-input',
  designJsonInputId = 'design-json-config-input',
  jsonConfigDraft,
  setJsonConfigDraft,
  onExportJson,
  onImportJson,
}: CodeStudioProps) {
  const { currentTab, selectTab } = useStudioSubTabs({
    initialTab: 'all',
    activeTab: activeCodeTab,
    onTabChange: onCodeTabChange,
  });

  return (
    <div className="space-y-4">
      {/* Sub-tab Navigation Bar for Code Studio */}
      <StudioSubTabs tabs={CODE_STUDIO_TABS} activeTab={currentTab} onTabChange={selectTab} />

      {/* ── 1. Raw Block HTML Markup ── */}
      {(currentTab === 'all' || currentTab === 'html') && (
        <CodeHtmlStudio
          currentBlock={currentBlock}
          setCurrentBlock={setCurrentBlock}
          rawHtmlInputId={rawHtmlInputId}
        />
      )}

      {/* ── 2. Custom CSS Utilities & Inline Styles ── */}
      {(currentTab === 'all' || currentTab === 'styles') && (
        <CodeCustomStylesStudio
          styles={styles}
          setStyles={setStyles}
          blockAnchorIdInputId={blockAnchorIdInputId}
          customClassesInputId={customClassesInputId}
          customStyleInputId={customStyleInputId}
        />
      )}

      {/* ── 3. 1-Click Design Config JSON Exchange Studio ── */}
      {(currentTab === 'all' || currentTab === 'json') && (
        <CodeJsonExchangeStudio
          designJsonInputId={designJsonInputId}
          jsonConfigDraft={jsonConfigDraft}
          setJsonConfigDraft={setJsonConfigDraft}
          onExportJson={onExportJson}
          onImportJson={onImportJson}
        />
      )}
    </div>
  );
}
