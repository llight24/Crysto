import { useEffect, useRef } from "react";
import * as monaco from "monaco-editor";
import { ensureMonacoConfigured, useResolvedMonacoTheme } from "./monacoSetup";

interface MonacoEditorViewProps {
  value: string;
  onChange?: (val: string) => void;
  readOnly?: boolean;
}

export function MonacoEditorView({
  value,
  onChange,
  readOnly = false,
}: MonacoEditorViewProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const editorRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);
  const onChangeRef = useRef(onChange);
  const syncingRef = useRef(false);
  const monacoTheme = useResolvedMonacoTheme();

  onChangeRef.current = onChange;

  useEffect(() => {
    ensureMonacoConfigured();
    if (!containerRef.current) return;

    const editor = monaco.editor.create(containerRef.current, {
      value,
      language: "markdown",
      theme: monacoTheme,
      automaticLayout: true,
      readOnly,
      wordWrap: "on",
      minimap: { enabled: false },
      fontSize: 13.5,
      lineHeight: 22,
      scrollBeyondLastLine: false,
      padding: { top: 12, bottom: 12 },
      overviewRulerLanes: 0,
      overviewRulerBorder: false,
      scrollbar: {
        vertical: "auto",
        horizontal: "auto",
        verticalScrollbarSize: 8,
        horizontalScrollbarSize: 8,
        verticalSliderSize: 4,
        horizontalSliderSize: 4,
        useShadows: false,
      },
    });

    const sub = editor.onDidChangeModelContent(() => {
      if (syncingRef.current) return;
      onChangeRef.current?.(editor.getValue());
    });

    editorRef.current = editor;
    return () => {
      sub.dispose();
      editor.dispose();
      editorRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    monaco.editor.setTheme(monacoTheme);
  }, [monacoTheme]);

  useEffect(() => {
    editorRef.current?.updateOptions({ readOnly });
  }, [readOnly]);

  useEffect(() => {
    const editor = editorRef.current;
    if (!editor) return;
    if (editor.getValue() !== value) {
      syncingRef.current = true;
      editor.setValue(value);
      syncingRef.current = false;
    }
  }, [value]);

  return <div ref={containerRef} className="h-full w-full" />;
}
