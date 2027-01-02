// The shape of a Dovli workspace. Shared by the web app, the phone app, the editor and sync.

export type PageKind = "doc" | "board";

/**
 * The sizes a sub-page card comes in; a "subpage" block's `layout` prop. "card" is the everyday
 * card and "preview" the large one. "small", "square" and "regular" cards that follow each other
 * sit side by side.
 */
export const SUBPAGE_LAYOUTS = ["row", "card", "small", "square", "regular", "preview"] as const;
export type SubpageLayout = (typeof SUBPAGE_LAYOUTS)[number];

/**
 * What a sub-page card is filled with; a "subpage" block's `fill` prop. A colour name is a soft
 * tint, "cover" is the linked page's own cover, "g:<id>" a built-in gradient and "default" no fill.
 */
export const SUBPAGE_FILLS = ["default", "accent", "sky", "sage", "sand", "rose", "cover", "g:dawn", "g:peach", "g:lagoon", "g:opal", "g:ocean", "g:dusk", "g:forest", "g:ink"] as const;
export type SubpageFill = (typeof SUBPAGE_FILLS)[number];

/** A stored or typed value as a fill; anything unknown is no fill. */
export const subpageFill = (value: unknown): SubpageFill => SUBPAGE_FILLS.find((f) => f === value) ?? "default";

export interface BoardData {
  /** Full Excalidraw elements, once the board has been opened. */
  elements?: any[];
  /** Simple shape outlines from a template, turned into elements on first open. */
  skeleton?: any[];
  files?: Record<string, any>;
  background?: string;
}

/** The page font, for the title and the text. */
export type PageFont = "system" | "serif" | "mono" | "round" | "humanist" | "editorial" | "slab" | "geometric" | "condensed" | "hand";
/** How divider lines (the "/divider" block) are drawn. */
export type DividerStyle = "line" | "dots" | "wave";

export interface PageLook {
  /** Colours as #rrggbb. Any left out come from the page style (or the plain look). */
  backdrop?: string;
  paper?: string;
  ink?: string;
  accent?: string;
  font?: PageFont;
  divider?: DividerStyle;
  /** A wider text column. */
  wide?: boolean;
}

export interface Page {
  id: string;
  parentId: string | null;
  kind: PageKind;
  title: string;
  /** The page icon: a typographic mark or an emoji. */
  mark: string;
  /** Id of a page style from pageStyles.ts; empty means the plain look. */
  style?: string;
  /** Changes on top of the page style, set in the Style panel: colours, font, dividers, width. */
  look?: PageLook;
  /** Cover image: "g:<preset id>" for a built-in gradient, "file:<id>" for an upload, or a web address. */
  cover?: string | null;
  blocks?: any[];
  board?: BoardData;
  favorite?: boolean;
  /** Set when the page is in the trash. Pages are deleted for good 30 days later. */
  deletedAt?: number | null;
  /** When this page was last opened on any device, for "Recent". Does not count as an edit. */
  lastOpenedAt?: number;
  createdAt: number;
  updatedAt: number;
  order: number;
  expanded?: boolean;
}

export type Route =
  | { name: "home" }
  | { name: "templates" }
  | { name: "trash" }
  | { name: "tag"; tag: string }
  | { name: "page"; id: string };

export type SaveStatus = "saved" | "saving" | "error";

/** A file someone added to a page (image, PDF, audio…), kept on the device and, when signed in, in the cloud. */
export interface StoredFile {
  id: string;
  name: string;
  type: string;
  size: number;
  createdAt: number;
}

/** Address used inside pages for an uploaded file, so it works offline and across devices. */
export const FILE_SCHEME = "dovli-file://";
export const fileUrl = (id: string) => `${FILE_SCHEME}${id}`;
export const fileIdFromUrl = (url: string): string | null =>
  url.startsWith(FILE_SCHEME) ? url.slice(FILE_SCHEME.length) : null;
