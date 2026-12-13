'use client';

import { createContext, type ReactNode, useContext } from 'react';
import { type BlockSurface, DEFAULT_BLOCK_SURFACE } from '@/lib/blocks/surfaces';

/**
 * The surface the block chrome is running inside.
 *
 * `BlockDocumentEditor` states the surface once for a document, and the insert
 * menu and slash menu read it here. Without this, every menu imported the
 * global insertable list, so no surface could compose a different set and no
 * test could prove which blocks a surface offered.
 *
 * The default is the page surface rather than an empty context: a component
 * rendered alone (a unit test, a preview) keeps the full menu, which is the
 * behaviour before the surface existed. Production always goes through the
 * provider.
 */
const BlockSurfaceContext = createContext<BlockSurface>(DEFAULT_BLOCK_SURFACE);

export function BlockSurfaceProvider({
  surface,
  children,
}: {
  surface: BlockSurface;
  children: ReactNode;
}) {
  return <BlockSurfaceContext.Provider value={surface}>{children}</BlockSurfaceContext.Provider>;
}

/** The surface this editor chrome belongs to. */
export function useBlockSurface(): BlockSurface {
  return useContext(BlockSurfaceContext);
}
