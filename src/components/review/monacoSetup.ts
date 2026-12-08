import { useEffect, useState } from "react";
import * as monaco from "monaco-editor";
import EditorWorker from "monaco-editor/esm/vs/editor/editor.worker?worker";
import { useSettingsStore } from "../../store/useSettingsStore";

let configured = false;

export function ensureMonacoConfigured() {
  if (configured) return;
  configured = true;
  (self as unknown as { MonacoEnvironment: monaco.Environment }).MonacoEnvironment = {
    getWorker() {
      return new EditorWorker();
    },
  };

  // Custom dark theme matching Crysto.pen exact tokens
  monaco.editor.defineTheme("crysto-dark", {
    base: "vs-dark",
    inherit: true,
    rules: [],
    colors: {
      "editor.background": "#0C0D10",
      "editor.foreground": "#E8E9ED",
      "editorLineNumber.foreground": "#6A6F7B",
      "editorLineNumber.activeForeground": "#9BA0AB",
      "editor.lineHighlightBackground": "#16171C",
      "editorGutter.background": "#0C0D10",
      "diffEditor.insertedTextBackground": "#12261A99",
      "diffEditor.insertedLineBackground": "#12261ACC",
      "diffEditor.removedTextBackground": "#2A141999",
      "diffEditor.removedLineBackground": "#2A1419CC",
      "diffEditor.diagonalFill": "#1E2027",
      "editorWidget.background": "#16171C",
      "editorWidget.border": "#292C35",
      "scrollbar.shadow": "#00000000",
      "scrollbarSlider.background": "#464C5899",
      "scrollbarSlider.hoverBackground": "#5A616ECC",
      "scrollbarSlider.activeBackground": "#5A616EEE",
    },
  });

  // Custom light theme matching Crysto light tokens & refined overlay scrollbar
  monaco.editor.defineTheme("crysto-light", {
    base: "vs",
    inherit: true,
    rules: [],
    colors: {
      "editor.background": "#F6F7FA",
      "editor.foreground": "#151821",
      "editorLineNumber.foreground": "#8B93A4",
      "editorLineNumber.activeForeground": "#4B5263",
      "editor.lineHighlightBackground": "#ECEFF5",
      "editorGutter.background": "#F6F7FA",
      "diffEditor.insertedTextBackground": "#16A34A22",
      "diffEditor.insertedLineBackground": "#16A34A16",
      "diffEditor.removedTextBackground": "#DC262622",
      "diffEditor.removedLineBackground": "#DC262616",
      "diffEditor.diagonalFill": "#E4E7F0",
      "editorWidget.background": "#FFFFFF",
      "editorWidget.border": "#D7DCE6",
      "scrollbar.shadow": "#00000000",
      "scrollbarSlider.background": "#B4BCCB99",
      "scrollbarSlider.hoverBackground": "#8E97AAcc",
      "scrollbarSlider.activeBackground": "#8E97AAee",
    },
  });
}

export function useResolvedMonacoTheme(): "crysto-light" | "crysto-dark" {
  const themePref = useSettingsStore((s) => s.settings.theme);
  const [systemDark, setSystemDark] = useState(() =>
    typeof window !== "undefined"
      ? window.matchMedia("(prefers-color-scheme: dark)").matches
      : true
  );

  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const listener = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener("change", listener);
    return () => mq.removeEventListener("change", listener);
  }, []);

  if (themePref === "light") return "crysto-light";
  if (themePref === "dark") return "crysto-dark";
  return systemDark ? "crysto-dark" : "crysto-light";
}
