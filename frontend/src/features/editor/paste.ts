import type { BlockNoteEditorOptions } from "@blocknote/core";
import type { schema } from "./blocks";

type Options = BlockNoteEditorOptions<
  typeof schema.blockSchema,
  typeof schema.inlineContentSchema,
  typeof schema.styleSchema
>;

// "[ ] item", "[] item" and "[x] item" at the start of a line, with or without a "- " bullet.
const CHECKBOX_LINE = /^(\s*)(?:[-*+]\s+)?\[( |x|X)?\]\s+/;

/**
 * Markdown-style checklist lines become real checkboxes when pasted.
 *
 * BlockNote already turns pasted Markdown into blocks, but only the standard "- [ ] item" form
 * counts as a checkbox. People also write "[ ] item" or "[] item", so those lines get the bullet
 * added before the text is read as Markdown. Everything else uses BlockNote's own paste.
 */
export const pasteHandler: NonNullable<Options["pasteHandler"]> = ({
  event,
  editor,
  defaultPasteHandler,
}) => {
  const text = event.clipboardData?.getData("text/plain") ?? "";
  const inCode = editor.transact((tr) => Boolean(tr.selection.$from.parent.type.spec.code));
  const isHtmlFromEditor = event.clipboardData?.types.includes("blocknote/html");
  if (inCode || isHtmlFromEditor || !text.split("\n").some((line) => CHECKBOX_LINE.test(line))) {
    return defaultPasteHandler();
  }
  const markdown = text
    .split(/\r?\n/)
    .map((line) =>
      line.replace(
        CHECKBOX_LINE,
        (_m, indent: string, mark?: string) => `${indent}- [${mark?.trim() ? "x" : " "}] `,
      ),
    )
    .join("\n");
  editor.pasteMarkdown(markdown);
  return true;
};
