import type { ComposerBlock } from './types';

/**
 * Pure block operations for the CRM visual email composer.
 *
 * The canvas owns React state, history and side effects; these helpers own what
 * a block looks like when created, duplicated, moved, converted or edited with
 * a personalization token. Keeping them out of the component lets the canvas
 * render controls and lets tests exercise the block shapes directly.
 */

export function genComposerBlockId(): string {
  return `b_${Math.random().toString(36).slice(2, 9)}`;
}

/** The prose a reader sees, in this block model's own fields. */
export function composerBlockText(block: ComposerBlock): string {
  switch (block.type) {
    case 'header':
      return [block.heading, block.eyebrow].filter(Boolean).join(' ');
    case 'text':
      return block.content;
    case 'quote':
      return block.quote;
    case 'callout':
      return [block.title, block.text].filter(Boolean).join(' ');
    case 'list':
      return block.items.join(' ');
    default:
      return '';
  }
}

export function createComposerBlock(
  type: ComposerBlock['type'],
  initialData?: Partial<ComposerBlock>,
  id: string = genComposerBlockId()
): ComposerBlock {
  let newBlock: ComposerBlock;
  switch (type) {
    case 'header':
      newBlock = {
        id,
        type: 'header',
        eyebrow: 'ACTION ALERT',
        heading: 'New Campaign Headline',
        level: 1,
      };
      break;
    case 'text':
      newBlock = { id, type: 'text', content: '' };
      break;
    case 'image':
      // No stock URL. A new image block starts empty and the editor leads
      // with Browse Storage / Upload New, so every image that reaches a
      // broadcast comes from the chapter's own Supabase bucket or an
      // explicitly pasted URL — never a hardcoded external file that can
      // rot, track, or change under a sent campaign. The send path refuses
      // an unsent empty block by position (see `findEmptyImageBlock` in the
      // composer); drafts may hold one, and the parser round-trips it.
      newBlock = {
        id,
        type: 'image',
        url: '',
        alt: '',
        alignment: 'center',
      };
      break;
    case 'quote':
      newBlock = {
        id,
        type: 'quote',
        quote: 'Democracy is not a spectator sport. It requires all of us.',
        author: 'Fair Oaks Neighbor',
        role: 'Precinct Organizer',
      };
      break;
    case 'stat':
      newBlock = {
        id,
        type: 'stat',
        value: '1,500+',
        label: 'Voters Mobilized',
        description: 'Across Carmichael and Fair Oaks in 2026',
        variant: 'primary',
      };
      break;
    case 'list':
      newBlock = {
        id,
        type: 'list',
        style: 'bullet',
        items: [
          'Arrive at Carmichael Park pavilion by 9:45 AM',
          'Bring a refillable water bottle and comfortable shoes',
          'Pick up your precinct packet and voter guides at the welcome table',
        ],
      };
      break;
    case 'social':
      newBlock = {
        id,
        type: 'social',
        heading: 'Connect & Mobilize',
        channels: [
          {
            platform: 'website',
            url: 'https://indivisiblefairoaks.org',
            label: 'Official Website',
          },
          {
            platform: 'actblue',
            url: 'https://indivisiblefairoaks.org/donate',
            label: 'Support Chapter',
          },
        ],
      };
      break;
    case 'callout':
      newBlock = {
        id,
        type: 'callout',
        variant: 'info',
        title: 'Important Update',
        text: 'Details for your organizers and volunteers.',
      };
      break;
    case 'button':
      newBlock = {
        id,
        type: 'button',
        label: 'RSVP / Take Action',
        url: 'https://indivisiblefairoaks.org',
        variant: 'primary',
      };
      break;
    case 'event':
      newBlock = {
        id,
        type: 'event',
        title: 'Chapter Meeting',
        date: 'Saturday, 10:00 AM',
        location: 'Carmichael Park',
        rsvpUrl: '',
      };
      break;
    case 'divider':
      newBlock = { id, type: 'divider' };
      break;
    case 'signoff':
      newBlock = {
        id,
        type: 'signoff',
        closing: 'In solidarity,',
        sender: 'Indivisible Fair Oaks Organizing Team',
      };
      break;
  }
  if (initialData) {
    newBlock = { ...newBlock, ...initialData } as ComposerBlock;
  }
  return newBlock;
}

/** Copy a block with a fresh id, leaving the source untouched. */
export function duplicateComposerBlock(
  block: ComposerBlock,
  id: string = genComposerBlockId()
): ComposerBlock {
  return {
    ...(JSON.parse(JSON.stringify(block)) as ComposerBlock),
    id,
  };
}

/** Swap two adjacent blocks; returns null when the move is out of range. */
export function moveComposerBlock(
  blocks: readonly ComposerBlock[],
  index: number,
  direction: 'up' | 'down'
): ComposerBlock[] | null {
  const targetIndex = direction === 'up' ? index - 1 : index + 1;
  if (targetIndex < 0 || targetIndex >= blocks.length) return null;
  const next = [...blocks];
  const temp = next[index];
  next[index] = next[targetIndex];
  next[targetIndex] = temp;
  return next;
}

/** Convert a compatible text-like block, or return null when unsupported. */
export function morphComposerBlock(
  block: ComposerBlock,
  newType: ComposerBlock['type']
): ComposerBlock | null {
  if (block.type === newType) return null;
  const baseText =
    'content' in block
      ? block.content
      : 'heading' in block
        ? block.heading
        : 'text' in block
          ? block.text
          : 'quote' in block
            ? block.quote
            : '';

  switch (newType) {
    case 'header':
      return {
        id: block.id,
        type: 'header',
        heading: baseText || 'Headline',
        level: 1,
      };
    case 'text':
      return {
        id: block.id,
        type: 'text',
        content: baseText || '',
      };
    case 'callout':
      return {
        id: block.id,
        type: 'callout',
        variant: 'info',
        title: 'Note',
        text: baseText || 'Callout text',
      };
    case 'quote':
      return {
        id: block.id,
        type: 'quote',
        quote: baseText || 'Inspiring activist quote',
        author: 'Community Organizer',
      };
    default:
      return null;
  }
}

/** Append a merge token to the field the block uses for its copy. */
export function insertTokenIntoComposerBlock(block: ComposerBlock, token: string): ComposerBlock {
  if (block.type === 'text') return { ...block, content: `${block.content} ${token} ` };
  if (block.type === 'header') return { ...block, heading: `${block.heading} ${token} ` };
  if (block.type === 'callout') return { ...block, text: `${block.text} ${token} ` };
  if (block.type === 'quote') return { ...block, quote: `${block.quote} ${token} ` };
  if (block.type === 'button') return { ...block, label: `${block.label} ${token}` };
  if (block.type === 'signoff') return { ...block, sender: `${block.sender} ${token}` };
  if (block.type === 'event') return { ...block, title: `${block.title} ${token}` };
  return block;
}

/** The accessible fallback alt text derived from an uploaded file's name. */
export function mediaAltFromFilename(name: string): string {
  return name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ');
}
