import { SyntaxHighlightingExtension } from "@blocknote/core/extensions";

/**
 * Syntax highlighting for code blocks, with Shiki.
 *
 * Nothing loads until a page shows a code block. Then Shiki loads once, and each language's
 * grammar loads the first time a code block uses it (BlockNote asks for it by the block's language).
 * The JavaScript regex engine avoids shipping Shiki's large WebAssembly engine.
 *
 * Two themes are loaded: BlockNote sees one named "light" and one named "dark", and gives every
 * token both colours as --shiki-light and --shiki-dark. index.css picks one for the current theme.
 */
async function createHighlighter() {
  const [{ createHighlighter }, { createJavaScriptRegexEngine }] = await Promise.all([
    import("shiki"),
    import("shiki/engine/javascript"),
  ]);
  return createHighlighter({
    themes: ["vitesse-light", "vitesse-dark"],
    langs: [],
    engine: createJavaScriptRegexEngine(),
  });
}

/** Add to an editor's `extensions` to colour its code blocks. */
export const syntaxHighlighting = () => SyntaxHighlightingExtension({ createHighlighter });
