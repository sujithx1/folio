import { SuggestionMenu } from "@blocknote/core/extensions";
import {
  FormattingToolbar,
  getFormattingToolbarItems,
  useBlockNoteEditor,
  useComponentsContext,
  useExtension,
  useUIMode,
} from "@blocknote/react";
import { KeyboardOff, Plus, Redo2, Undo2 } from "lucide-react";
import { haptic } from "@/lib/platform";

/*
 * The formatting toolbar. With a mouse it floats over the selected text, as BlockNote ships it.
 * On a phone BlockNote pins it above the keyboard, where it is the only toolbar there is, so it
 * also gets what a keyboard and mouse would otherwise do: insert a block, undo, redo, and put
 * the keyboard away.
 */
export function EditorToolbar() {
  if (useUIMode() !== "mobile") return <FormattingToolbar />;
  return (
    <FormattingToolbar>
      <InsertBlockButton key="insertBlock" />
      {getFormattingToolbarItems()}
      <HistoryButton key="undo" action="undo" />
      <HistoryButton key="redo" action="redo" />
      <HideKeyboardButton key="hideKeyboard" />
    </FormattingToolbar>
  );
}

/** Opens the block menu (the one "/" opens), on a new line unless the current one is empty. */
function InsertBlockButton() {
  const Components = useComponentsContext()!;
  // biome-ignore lint/suspicious/noExplicitAny: works with any editor schema, as BlockNote's own buttons do.
  const editor = useBlockNoteEditor<any, any, any>();
  const menu = useExtension(SuggestionMenu);
  if (!editor.isEditable) return null;
  return (
    <Components.FormattingToolbar.Button
      className="bn-toolbar-button"
      label="Insert a block"
      mainTooltip="Insert a block"
      icon={<Plus size={19} />}
      onClick={() => {
        haptic.tap();
        const block = editor.getTextCursorPosition().block;
        const empty = Array.isArray(block.content) && block.content.length === 0;
        if (!empty) {
          const [added] = editor.insertBlocks([{ type: "paragraph" }], block, "after");
          if (added) editor.setTextCursorPosition(added);
        }
        editor.focus();
        menu.openSuggestionMenu("/");
      }}
    />
  );
}

function HistoryButton({ action }: { action: "undo" | "redo" }) {
  const Components = useComponentsContext()!;
  // biome-ignore lint/suspicious/noExplicitAny: works with any editor schema.
  const editor = useBlockNoteEditor<any, any, any>();
  if (!editor.isEditable) return null;
  const label = action === "undo" ? "Undo" : "Redo";
  return (
    <Components.FormattingToolbar.Button
      className="bn-toolbar-button"
      label={label}
      mainTooltip={label}
      icon={action === "undo" ? <Undo2 size={18} /> : <Redo2 size={18} />}
      onClick={() => {
        editor.focus();
        if (action === "undo") editor.undo();
        else editor.redo();
      }}
    />
  );
}

function HideKeyboardButton() {
  const Components = useComponentsContext()!;
  return (
    <Components.FormattingToolbar.Button
      className="bn-toolbar-button"
      label="Hide keyboard"
      mainTooltip="Hide keyboard"
      icon={<KeyboardOff size={18} />}
      onClick={() => (document.activeElement as HTMLElement | null)?.blur()}
    />
  );
}
