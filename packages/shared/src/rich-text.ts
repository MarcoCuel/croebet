import { validLinkUrl } from "./link-url.js";

const inlineFormattingTags = ["strong", "em", "u", "br"];

export const richTextTags = [
  "p",
  "h1",
  "h2",
  "h3",
  "strong",
  "em",
  "u",
  "ul",
  "ol",
  "li",
  "blockquote",
  "br",
  "a",
] as const;
export type RichTextTag = (typeof richTextTags)[number];
export type RichTextNode =
  | string
  | { tag: Exclude<RichTextTag, "a">; children: RichTextNode[] }
  | { tag: "a"; href: string; children: RichTextNode[] };
export type RichTextDocument = RichTextNode[];

export function isRichTextDocument(value: unknown): value is RichTextDocument {
  let count = 0;
  function valid(nodes: unknown, depth: number, insideLink = false): boolean {
    return (
      depth < 30 &&
      Array.isArray(nodes) &&
      nodes.every((node) => {
        if (++count > 10000) return false;
        if (typeof node === "string") return node.length <= 50000;
        if (!node || typeof node !== "object") return false;
        if (node.tag === "a") {
          return !insideLink &&
            Object.keys(node).every(key => key === "tag" || key === "children" || key === "href") &&
            typeof node.href === "string" && validLinkUrl(node.href) &&
            valid(node.children, depth + 1, true);
        }
        return (
          Object.keys(node).every(key => key === "tag" || key === "children") &&
          richTextTags.includes(node.tag) &&
          (!insideLink || inlineFormattingTags.includes(node.tag)) &&
          valid(node.children, depth + 1, insideLink)
        );
      })
    );
  }
  return valid(value, 0);
}

export function richTextPlainText(nodes: RichTextDocument): string {
  return nodes
    .map((node) =>
      typeof node === "string" ? node : richTextPlainText(node.children),
    )
    .join("");
}
