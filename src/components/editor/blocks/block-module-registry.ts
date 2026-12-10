import type { LeafBlockType } from '@/lib/blocks';

/**
 * The presentation-neutral contract every block-module surface fills.
 *
 * The admin inline editor and the visual composer need different components for
 * the same block type, but they must not need different *sets* of block types.
 * A registry is keyed by `LeafBlockType`, so a missing module is a type error
 * rather than a block that silently renders as unsupported on one surface.
 */
export type BlockModuleRegistry<TModule> = Readonly<Record<LeafBlockType, TModule>>;

/**
 * Identity helper that pins a registry to every leaf type.
 *
 * Use it at the registration site. It preserves the concrete module type for
 * callers while rejecting an object that forgot a block.
 */
export function blockModuleRegistry<TModule>(
  modules: BlockModuleRegistry<TModule>
): BlockModuleRegistry<TModule> {
  return modules;
}

/** Read a module by block type. Every key is registered, so this cannot miss. */
export function blockModuleFor<TModule>(
  registry: BlockModuleRegistry<TModule>,
  type: LeafBlockType
): TModule {
  return registry[type];
}
