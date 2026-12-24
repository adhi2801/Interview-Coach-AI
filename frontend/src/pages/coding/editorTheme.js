// The coding room's editor theme: dark, with comments bright enough for
// WCAG contrast. Registered in Monaco's beforeMount.
export function defineEditorTheme(monaco) {
  monaco.editor.defineTheme("oled-dark", {
    base: "vs-dark", inherit: true,
    rules: [
      { token: "comment", foreground: "a9a3d6", fontStyle: "italic" }, // 7.7:1 on the editor background
      { token: "keyword", foreground: "c084fc" },
      { token: "string", foreground: "86efac" },
      { token: "number", foreground: "fb923c" }
    ],
    colors: {
      "editor.background": "#120d31",
      "editor.lineHighlightBackground": "#1c1547",
      "editorGutter.background": "#120d31",
      "editor.selectionBackground": "#7c5cff66",
      "editorLineNumber.foreground": "#8b84bf",
      "editorLineNumber.activeForeground": "#ffffff",
    },
  });
  monaco.editor.setTheme("oled-dark");
}
