// Dev-only type declarations for the type check (`npx -p typescript tsc -p .`); never loaded by a page.
// assets/site.js is a classic script (not a module) that every page loads first; these are the globals it sets.

interface SiteTabsApi {
  /** Open the tab the address names; call once the page has drawn its data. */
  start(): void;
  show(key: string): void;
  /** Re-read data-off after changing it. */
  refresh(): void;
  readonly current: string | undefined;
  keyFor(hash: string): string | undefined;
}
interface SiteNavApi {
  /** Mark a primary section ('now' | 'projects' | 'raw') on the root page. */
  here(key: string): void;
  open(): void;
  DEST: [string, string, string, string?][];
}
interface Window {
  SiteTabs?: SiteTabsApi;
  SiteNav?: SiteNavApi;
}
/** site.js's 'tabchange' event. */
interface WindowEventMap {
  tabchange: CustomEvent<{ tab: string; hash: string }>;
}
