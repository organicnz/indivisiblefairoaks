'use client';

import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import {
  Calendar,
  ExternalLink,
  FilePlus2,
  FolderOpen,
  History,
  Layers,
  Link as LinkIcon,
  ListTree,
  Newspaper,
  Plus,
  Settings,
  SlidersHorizontal,
  UsersRound,
} from 'lucide-react';
import type { VisualEditorSidebarProps } from './VisualEditorSidebar';

/**
 * The default sidebar zone's authoring and navigation actions: add block,
 * page tools, publish destinations and CRM entry points. Write actions are
 * gated on the saved document state, the same way the header's save controls
 * are.
 */
export function DefaultContextPageActions(props: VisualEditorSidebarProps) {
  const {
    contentRow,
    documentLoadState = 'idle',
    activeBlockIndex,
    unsaveableReason = null,
    blockTypeOptions,
  } = props;

  const documentReady = documentLoadState === 'ready';
  const documentOpening = documentLoadState === 'idle' || documentLoadState === 'loading';
  const documentUnavailable = documentLoadState === 'degraded';
  const canMutateDocument = documentReady && !unsaveableReason;

  return (
    <>
      {/* ── Add Block ──────────────────────────────────────────────────── */}
      <DropdownMenu.Root>
        <DropdownMenu.Trigger asChild>
          <button
            type="button"
            disabled={!canMutateDocument}
            title={
              documentLoadState === 'loading'
                ? 'Wait for the saved document to open before adding a block'
                : documentLoadState === 'degraded'
                  ? 'Reload the saved document before adding a block'
                  : (unsaveableReason ?? 'Add a block to this document')
            }
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-primary-bright px-3 py-1.5 text-xs font-bold uppercase tracking-wider text-white shadow-xs transition-colors hover:bg-primary-light focus-visible:ring-2 focus-visible:ring-accent-gold disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-primary-bright"
          >
            <Plus size={14} />
            <span>Add Block</span>
          </button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content
            align="start"
            side="left"
            sideOffset={8}
            aria-label="Add block"
            className="z-50 w-48 rounded-xl border border-white/15 bg-secondary p-1.5 shadow-float data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95"
          >
            {blockTypeOptions.map((option) => (
              <DropdownMenu.Item
                key={option.type}
                onSelect={() => props.onAddBlock(option.type)}
                className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-bold text-ink-on-dark hover:bg-white/10 focus-visible:bg-white/10 focus-visible:outline-none"
              >
                {option.label}
              </DropdownMenu.Item>
            ))}
            <div className="my-1 h-px bg-white/10" />
            <DropdownMenu.Item
              onSelect={() => props.onOpenBlockLibrary(null)}
              className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-bold text-accent-gold hover:bg-white/10 focus-visible:bg-white/10 focus-visible:outline-none"
            >
              <Layers size={13} />
              <span>Element Library &amp; Templates…</span>
            </DropdownMenu.Item>
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>

      {/* ── Design & page tools ────────────────────────────────────────── */}
      <div className="flex flex-col gap-2">
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => props.onOpenVisualComposer('block', activeBlockIndex ?? 0)}
            title="Visual Composer: Full Design & Box Model Inspector (⌘E)"
            aria-label="Visual Composer Inspector"
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-accent-gold/30 bg-accent-gold/15 px-2.5 py-1.5 text-xs font-bold text-accent-gold transition-colors hover:bg-accent-gold/25 focus-visible:ring-2 focus-visible:ring-accent-gold"
          >
            <SlidersHorizontal size={14} />
            <span>Composer</span>
          </button>

          <button
            type="button"
            onClick={props.onOpenPageNavigator}
            title="Page Structure Navigator & Tree (⌘7)"
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-sky-400/30 bg-sky-400/15 px-2.5 py-1.5 text-xs font-bold text-sky-300 transition-colors hover:bg-sky-400/25 focus-visible:ring-2 focus-visible:ring-sky-400"
          >
            <ListTree size={14} />
            <span>Tree</span>
          </button>
        </div>

        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => props.onOpenMedia('section')}
            title="Open Supabase S3 Media Library"
            aria-label="Open Supabase S3 Media Library"
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-white/15 bg-white/10 px-2.5 py-1.5 text-xs font-bold text-ink-on-dark transition-colors hover:bg-white/15 focus-visible:ring-2 focus-visible:ring-accent-gold"
          >
            <FolderOpen size={14} className="text-accent-gold" />
            <span>Media</span>
          </button>

          <button
            type="button"
            onClick={props.onOpenSettings}
            disabled={!documentReady}
            title={
              documentOpening
                ? 'Wait for the saved document to open before editing page settings'
                : documentUnavailable
                  ? 'Reload the saved document before editing page settings'
                  : 'Edit page title, slug, and featured image'
            }
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-white/15 bg-white/10 px-2.5 py-1.5 text-xs font-bold text-ink-on-dark transition-colors hover:bg-white/15 focus-visible:ring-2 focus-visible:ring-accent-gold disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-white/10"
          >
            <Settings size={14} />
            <span>Settings</span>
          </button>
        </div>

        {contentRow && (
          <button
            type="button"
            onClick={props.onOpenRevisions}
            disabled={!documentReady}
            title={
              documentOpening
                ? 'Wait for the saved document to open before viewing revisions'
                : documentUnavailable
                  ? 'Reload the saved document before viewing revisions'
                  : 'View page revision history and restore previous snapshots'
            }
            className="inline-flex w-full items-center gap-1.5 rounded-lg border border-white/15 bg-white/10 px-2.5 py-1.5 text-xs font-bold text-ink-on-dark transition-colors hover:bg-white/15 focus-visible:ring-2 focus-visible:ring-accent-gold disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-white/10"
          >
            <History size={14} />
            <span>Revisions</span>
          </button>
        )}
      </div>

      {/* ── Create & CRM ──────────────────────────────────────────────── */}
      <DropdownMenu.Root>
        <DropdownMenu.Trigger asChild>
          <button
            type="button"
            title="Create or manage: Posts, Events, Bulletins, or Links"
            aria-label="Create or manage: Posts, Events, Bulletins, or Links"
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-primary-bright/40 bg-primary/20 px-2.5 py-1.5 text-xs font-bold text-primary-on-dark transition-colors hover:bg-primary/30 focus-visible:ring-2 focus-visible:ring-accent-gold"
          >
            <Plus size={14} className="text-accent-gold" />
            <span>Publish</span>
          </button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content
            side="left"
            align="start"
            sideOffset={8}
            className="z-50 min-w-48 rounded-xl border border-white/15 bg-secondary p-1.5 shadow-float data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95"
          >
            <DropdownMenu.Item
              onSelect={props.onNewPost}
              className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-bold text-ink-on-dark hover:bg-white/10 focus-visible:bg-white/10 focus-visible:outline-none"
            >
              <FilePlus2 size={14} className="text-primary-on-dark" />
              <span>New Post</span>
            </DropdownMenu.Item>
            <DropdownMenu.Item
              onSelect={() => props.onOpenCRM('events')}
              className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-bold text-ink-on-dark hover:bg-white/10 focus-visible:bg-white/10 focus-visible:outline-none"
            >
              <Calendar size={14} className="text-purple-400" />
              <span>Manage Events</span>
            </DropdownMenu.Item>
            <DropdownMenu.Item
              onSelect={() => props.onOpenCRM('news')}
              className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-bold text-ink-on-dark hover:bg-white/10 focus-visible:bg-white/10 focus-visible:outline-none"
            >
              <Newspaper size={14} className="text-accent-gold" />
              <span>Manage Bulletins</span>
            </DropdownMenu.Item>
            <DropdownMenu.Item
              onSelect={() => props.onOpenCRM('links')}
              className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-bold text-ink-on-dark hover:bg-white/10 focus-visible:bg-white/10 focus-visible:outline-none"
            >
              <LinkIcon size={14} className="text-emerald-400" />
              <span>Manage Action Links</span>
            </DropdownMenu.Item>
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>

      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => props.onOpenCRM()}
          title="Open Civic CRM (Constituents, Events, News, Links)"
          aria-label="Open Civic CRM (Constituents, Events, News, Links)"
          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-white/15 bg-white/10 px-2.5 py-1.5 text-xs font-bold text-ink-on-dark transition-colors hover:bg-white/15 focus-visible:ring-2 focus-visible:ring-accent-gold"
        >
          <UsersRound size={14} className="text-emerald-400" />
          <span>CRM</span>
        </button>

        <a
          href="/admin/crm/broadcasts"
          target="_blank"
          rel="noreferrer"
          title="Open CRM Studio (Broadcasts & Constituents)"
          aria-label="Open CRM Studio (Broadcasts & Constituents)"
          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-white/15 bg-white/10 px-2.5 py-1.5 text-xs font-bold text-ink-on-dark transition-colors hover:bg-white/15 focus-visible:ring-2 focus-visible:ring-accent-gold"
        >
          <ExternalLink size={14} className="text-primary-on-dark" />
          <span>Studio</span>
        </a>
      </div>
    </>
  );
}
