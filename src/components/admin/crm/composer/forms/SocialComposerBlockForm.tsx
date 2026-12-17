'use client';

import { Plus } from 'lucide-react';
import type { ComposerBlock, SocialPlatform } from '../types';
import type { ComposerBlockFormProps } from './types';

export function SocialComposerBlockForm({
  block,
  updateBlock,
}: ComposerBlockFormProps<Extract<ComposerBlock, { type: 'social' }>>) {
  return (
    <div className="space-y-3">
      <label className="block text-[10px] font-black uppercase text-muted-foreground">
        <span className="block mb-1">Section Heading</span>
        <input
          type="text"
          value={block.heading || ''}
          onChange={(e) => updateBlock(block.id, { heading: e.target.value })}
          placeholder="e.g. Connect With Our Campaign"
          className="w-full px-3 py-1.5 rounded-lg border border-border text-xs font-bold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary font-normal"
        />
      </label>
      <div className="space-y-2">
        {block.channels.map((ch, chIdx) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: dynamic form inputs without permanent database IDs
          <div key={chIdx} className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <select
              value={ch.platform}
              aria-label={`Social channel ${chIdx + 1} platform`}
              onChange={(e) => {
                const next = [...block.channels];
                next[chIdx] = {
                  ...ch,
                  platform: e.target.value as SocialPlatform,
                };
                updateBlock(block.id, { channels: next });
              }}
              className="px-2.5 py-1.5 rounded-lg border border-border text-xs font-bold text-foreground"
            >
              <option value="website">Website</option>
              <option value="actblue">ActBlue / Donate</option>
              <option value="facebook">Facebook</option>
              <option value="instagram">Instagram</option>
              <option value="twitter">X / Twitter</option>
              <option value="substack">Substack</option>
            </select>
            <input
              type="url"
              value={ch.url}
              aria-label={`Social channel ${chIdx + 1} destination URL`}
              onChange={(e) => {
                const next = [...block.channels];
                next[chIdx] = { ...ch, url: e.target.value };
                updateBlock(block.id, { channels: next });
              }}
              placeholder="https://..."
              className="sm:col-span-2 px-3 py-1.5 rounded-lg border border-border text-xs font-mono text-foreground"
            />
          </div>
        ))}
        <button
          type="button"
          onClick={() =>
            updateBlock(block.id, {
              channels: [
                ...block.channels,
                {
                  platform: 'website',
                  url: 'https://indivisiblefairoaks.org',
                  label: 'Website',
                },
              ],
            })
          }
          className="text-[10px] font-bold text-primary dark:text-primary-on-dark hover:underline flex items-center gap-1 mt-1"
        >
          <Plus size={11} /> Add link channel
        </button>
      </div>
    </div>
  );
}
