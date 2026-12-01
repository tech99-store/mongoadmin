"use client";
import dynamic from "next/dynamic";
import { useMemo } from "react";
import { json } from "@codemirror/lang-json";
import { javascript } from "@codemirror/lang-javascript";
import { oneDark } from "@codemirror/theme-one-dark";
import { EditorView, keymap } from "@codemirror/view";
import { Prec } from "@codemirror/state";
import { useTheme } from "@/features/shell/theme";

const CodeMirror = dynamic(() => import("@uiw/react-codemirror"), { ssr: false, loading: () => <div className="h-full min-h-8 rounded-md border bg-bg-subtle" /> });

/** Shell-syntax (JS) or JSON editor. Cmd/Ctrl+Enter triggers onRun. */
export function CodeEditor({
  value,
  onChange,
  onRun,
  lang = "js",
  minHeight = "32px",
  maxHeight,
  readOnly,
  placeholder,
  oneLine,
  className,
  onReady,
}: {
  value: string;
  onChange?: (v: string) => void;
  onRun?: () => void;
  lang?: "js" | "json";
  minHeight?: string;
  maxHeight?: string;
  readOnly?: boolean;
  placeholder?: string;
  oneLine?: boolean;
  className?: string;
  onReady?: (view: EditorView) => void;
}) {
  const { dark } = useTheme();
  const extensions = useMemo(
    () => [
      lang === "json" ? json() : javascript(),
      EditorView.lineWrapping,
      // Highest precedence, otherwise the default Enter (new line) wins.
      Prec.highest(
        keymap.of([
          { key: "Mod-Enter", run: () => (onRun?.(), true) },
          ...(oneLine ? [{ key: "Enter", run: () => (onRun?.(), true) }] : []),
        ]),
      ),
    ],
    [lang, onRun, oneLine],
  );
  return (
    <CodeMirror
      className={className}
      value={value}
      onChange={onChange}
      extensions={extensions}
      theme={dark ? oneDark : "light"}
      readOnly={readOnly}
      placeholder={placeholder}
      minHeight={minHeight}
      onCreateEditor={onReady}
      maxHeight={maxHeight}
      basicSetup={{ lineNumbers: !oneLine, foldGutter: !oneLine, highlightActiveLine: !oneLine, autocompletion: true, bracketMatching: true, closeBrackets: true }}
    />
  );
}
