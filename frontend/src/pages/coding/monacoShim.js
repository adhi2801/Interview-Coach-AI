// monaco-vim imports parts of the monaco-editor package, but the room's editor
// comes from the CDN. These hand it that same editor instead of a second copy
// (vite.config.js points its imports here). Loaded only after the editor is.
const { KeyCode, Position, Range, Selection, SelectionDirection, editor } = globalThis.monaco;
export { KeyCode, Position, Range, Selection, SelectionDirection, editor };

/** Vim's >> and <<: one line in or out by one indent. */
export class ShiftCommand {
  constructor(selection, options) { this.selection = selection; this.options = options; }
  getEditOperations(model, builder) {
    const { isUnshift, insertSpaces, indentSize } = this.options;
    const line = this.selection.startLineNumber;
    const text = model.getLineContent(line);
    if (isUnshift) {
      const gone = text.startsWith("\t") ? 1 : Math.min(indentSize, text.length - text.trimStart().length);
      if (gone) builder.addEditOperation(new Range(line, 1, line, gone + 1), "");
    } else if (text) builder.addEditOperation(new Range(line, 1, line, 1), insertSpaces ? " ".repeat(indentSize) : "\t");
    this.at = builder.trackSelection(this.selection);
  }
  computeCursorState(_, helper) { return helper.getTrackedSelection(this.at); }
}
