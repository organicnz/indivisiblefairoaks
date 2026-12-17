import type { VisualEditCommand, VisualEditCommandCategory } from './command-palette-catalog';

/**
 * Visual editor command palette query model.
 *
 * Owns the pure search and grouping rules shared by the palette renderer:
 * `filterVisualEditCommands()` returns every command for an empty or
 * whitespace-only query, otherwise matches the case-insensitive raw query
 * against title, subtitle or category (not shortcut or id) and preserves the
 * source order; `groupVisualEditCommands()` preserves the first-seen category
 * order and the order inside each category. It does not own command
 * definitions, icons, selection state, keyboard navigation, rendering or DOM
 * effects.
 */
export function filterVisualEditCommands(
  commands: readonly VisualEditCommand[],
  query: string
): VisualEditCommand[] {
  if (!query.trim()) return [...commands];
  const q = query.toLowerCase();
  return commands.filter(
    (cmd) =>
      cmd.title.toLowerCase().includes(q) ||
      Boolean(cmd.subtitle?.toLowerCase().includes(q)) ||
      cmd.category.toLowerCase().includes(q)
  );
}

export function groupVisualEditCommands(
  commands: readonly VisualEditCommand[]
): Array<[VisualEditCommandCategory, VisualEditCommand[]]> {
  const map = new Map<VisualEditCommandCategory, VisualEditCommand[]>();
  for (const cmd of commands) {
    const list = map.get(cmd.category) ?? [];
    list.push(cmd);
    map.set(cmd.category, list);
  }
  return Array.from(map.entries());
}
