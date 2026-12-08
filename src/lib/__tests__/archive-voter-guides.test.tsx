// @vitest-environment jsdom-same-realm
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { VoterGuidesSection } from '@/components/voter-info/VoterGuidesSection';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type ArchiveCard = {
  driveId: string;
  title: string;
  /** A phrase the linked document actually supports, not a generic promise. */
  description: string;
  /** Copy that would claim something the destination does not contain. */
  forbidden?: RegExp;
};

const ARCHIVE_CARDS: readonly ArchiveCard[] = [
  {
    driveId: '10XEUyMoyGUI_UktPVwB0RJo-6w3lN0Uy',
    title: 'Sacramento Voter Guide',
    description: 'recommendations on local candidates and county initiatives',
  },
  {
    driveId: '1JW2rg5dVBZBqezG3hd9QBu0znt3XsMaN',
    title: 'Ballot Recommendations',
    description: 'state propositions and regional ballot measures',
  },
  {
    driveId: '11Cv8yyuI_jtNet_IFSYHDN5xFr1axfg2',
    title: 'Hands Off Our Vote 2026 Toolkit',
    description: 'National election protection and ballot measure toolkit',
    forbidden: /candidate brief/i,
  },
  {
    driveId: '1XyqCKsSKaQqrrzX7CSl3G3v0ChUtH98U',
    title: 'Key Dates for the Election',
    description: 'Official election deadline schedule',
    forbidden: /polling|voter rights/i,
  },
];

function archiveHref(driveId: string) {
  return `https://archive.example/${driveId}`;
}

describe('VoterGuidesSection archive mode', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
  });

  async function renderArchive() {
    await act(async () => {
      root.render(<VoterGuidesSection dataPoints={{}} legacyHref={archiveHref} mode="2026" />);
    });
  }

  it('renders the 2026 section anchor, historical note, and four archive documents', async () => {
    await renderArchive();

    const section = container.querySelector('#voter-guides-2026');
    expect(section).not.toBeNull();
    expect(section?.getAttribute('aria-labelledby')).toBe('voter-guides-2026-heading');
    expect(container.querySelector('#voter-guides-2026-heading')?.textContent).toContain(
      '2026 Voter Guide & Ballot Recommendations'
    );

    expect(container.textContent).toContain('2026 election archive');
    expect(container.textContent).toContain('Historical reference from the 2026 election');
    expect(container.textContent).toContain('These are not live election');
    expect(container.textContent).toContain('recommendations.');

    // The label and the copy are a pair, not two independent edits. The archive
    // once described the fourth card as covering polling places and voter
    // rights while linking a document that only lists key dates. Pin what each
    // destination actually contains so a relabel cannot silently overpromise.
    const links = Array.from(container.querySelectorAll<HTMLAnchorElement>('a'));
    for (const card of ARCHIVE_CARDS) {
      const link = links.find((a) => a.getAttribute('href') === archiveHref(card.driveId));
      expect(link, card.title).toBeDefined();
      expect(link?.target, card.title).toBe('_blank');
      expect(link?.rel, card.title).toContain('noopener');

      const text = link?.textContent ?? '';
      expect(text, card.title).toContain(card.title);
      expect(text, card.title).toContain(card.description);
      if (card.forbidden) expect(text, card.title).not.toMatch(card.forbidden);
    }
  });

  it('does not render the 2026 block in the default rights mode', async () => {
    await act(async () => {
      root.render(<VoterGuidesSection dataPoints={{}} legacyHref={archiveHref} />);
    });

    expect(container.querySelector('#voter-guides-2026')).toBeNull();
    expect(container.textContent).toContain('Voter Rights & Educational Guides');
    expect(container.textContent).not.toContain('Understanding the SAVE America Act');
  });

  it('renders the SAVE America Act spotlight as a click-to-load video', async () => {
    await renderArchive();

    expect(container.textContent).toContain('Understanding the SAVE America Act');
    expect(container.textContent).toContain('Analysis by Lawyer Oyer');

    const playButton = container.querySelector<HTMLButtonElement>(
      'button[aria-label*="Play film"][aria-label*="SAVE America Act"]'
    );
    expect(playButton).not.toBeNull();
    expect(container.querySelector('iframe')).toBeNull();

    await act(async () => {
      playButton?.click();
    });

    const iframe = container.querySelector<HTMLIFrameElement>('iframe[src*="0a9zLvWVqgQ"]');
    expect(iframe).not.toBeNull();
    expect(iframe?.title).toContain('The SAVE America Act');
    expect(iframe?.allowFullscreen).toBe(true);
  });
});
