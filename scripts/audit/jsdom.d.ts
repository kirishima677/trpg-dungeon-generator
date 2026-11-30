/** Minimal public surface used by the optional, audit-only Mermaid parser host. */
declare module "jsdom" {
  export class JSDOM {
    constructor(html?: string);
    window: { document: Document; DOMParser: typeof DOMParser; close(): void };
  }
}
