import { useEffect, useRef } from "react";
import * as monaco from "monaco-editor";
import { ensureMonacoConfigured, useResolvedMonacoTheme } from "./monacoSetup";

interface MonacoDiffViewProps {
  original: string;
  modified: string;
  renderSideBySide: boolean;
  editable?: boolean;
  onModifiedChange?: (value: string) => void;
  onDiffCountChange?: (count: number) => void;
  diffNavigatorRef?: React.MutableRefObject<{
    next: () => void;
    prev: () => void;
  } | null>;
}

export function MonacoDiffView({
  original,
  modified,
  renderSideBySide,
  editable = false,
  onModifiedChange,
  onDiffCountChange,
  diffNavigatorRef,
}: MonacoDiffViewProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const editorRef = useRef<monaco.editor.IStandaloneDiffEditor | null>(null);
  const onChangeRef = useRef(onModifiedChange);
  const onDiffCountRef = useRef(onDiffCountChange);
  const isUpdatingFromPropRef = useRef(false);
  const monacoTheme = useResolvedMonacoTheme();

  onChangeRef.current = onModifiedChange;
  onDiffCountRef.current = onDiffCountChange;

  useEffect(() => {
    ensureMonacoConfigured();
    if (!containerRef.current) return;

    const diffEditor = monaco.editor.createDiffEditor(containerRef.current, {
      theme: monacoTheme,
      automaticLayout: true,
      renderSideBySide,
      useInlineViewWhenSpaceIsLimited: false,
      readOnly: !editable,
      originalEditable: false,
      wordWrap: "on",
      minimap: { enabled: false },
      fontSize: 13,
      lineHeight: 21,
      scrollBeyondLastLine: false,
      diffWordWrap: "on",
      renderOverviewRuler: false,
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

    const originalModel = monaco.editor.createModel(original, "markdown");
    const modifiedModel = monaco.editor.createModel(modified, "markdown");
    diffEditor.setModel({ original: originalModel, modified: modifiedModel });

    const sub = modifiedModel.onDidChangeContent(() => {
      if (isUpdatingFromPropRef.current) return;
      onChangeRef.current?.(modifiedModel.getValue());
    });

    const diffSub = diffEditor.onDidUpdateDiff(() => {
      const changes = diffEditor.getLineChanges();
      onDiffCountRef.current?.(changes ? changes.length : 0);
    });

    editorRef.current = diffEditor;

    if (diffNavigatorRef) {
      diffNavigatorRef.current = {
        next: () => diffEditor.goToDiff("next"),
        prev: () => diffEditor.goToDiff("previous"),
      };
    }

    return () => {
      if (diffNavigatorRef) {
        diffNavigatorRef.current = null;
      }
      diffSub.dispose();
      sub.dispose();
      diffEditor.setModel(null);
      originalModel.dispose();
      modifiedModel.dispose();
      diffEditor.dispose();
      editorRef.current = null;
    };
    // Only mount/unmount once per component lifecycle; dynamic updates handled below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Update theme and options dynamically
  useEffect(() => {
    monaco.editor.setTheme(monacoTheme);
  }, [monacoTheme]);

  useEffect(() => {
    editorRef.current?.updateOptions({
      renderSideBySide,
      useInlineViewWhenSpaceIsLimited: false,
      readOnly: !editable,
    });
  }, [renderSideBySide, editable]);

  // Sync original and modified values when switching active file/change
  useEffect(() => {
    const model = editorRef.current?.getModel();
    if (!model) return;

    if (model.original.getValue() !== original) {
      model.original.setValue(original);
    }
    if (model.modified.getValue() !== modified) {
      isUpdatingFromPropRef.current = true;
      model.modified.setValue(modified);
      isUpdatingFromPropRef.current = false;
    }
  }, [original, modified]);

  return <div ref={containerRef} className="h-full w-full" />;
}
