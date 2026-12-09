/** The router surface the content editor's write and row actions need. */
export interface ContentEditorRouter {
  replace(href: string): void;
  push(href: string): void;
  refresh(): void;
}
