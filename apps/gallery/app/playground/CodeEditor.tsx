'use client';

import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { bracketMatching, indentOnInput } from '@codemirror/language';
import { lintGutter, setDiagnostics, type Diagnostic as CmDiagnostic } from '@codemirror/lint';
import { EditorState } from '@codemirror/state';
import {
  drawSelection,
  EditorView,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers,
} from '@codemirror/view';
import { getEditorLanguageConfig, graphiteSyntaxHighlighting } from './editor-config';
import type { CodePlaygroundLanguage, DiagnosticV1 } from './playground-contracts';

export type CodeEditorHandle = {
  focusLocation(line: number, column: number): void;
  focus(): void;
};

type CodeEditorProps = {
  value: string;
  language: CodePlaygroundLanguage;
  fileName: string;
  diagnostics: DiagnosticV1[];
  onChange: (nextValue: string) => void;
  onRunShortcut?: () => void;
};

const graphiteEditorTheme = EditorView.theme(
  {
    '&': {
      backgroundColor: '#0e1114',
      color: '#e6ecf2',
      height: '100%',
    },
    '.cm-content': {
      caretColor: '#82d6bb',
      padding: '12px 0',
    },
    '.cm-cursor, .cm-dropCursor': {
      borderLeftColor: '#82d6bb',
    },
    '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection': {
      backgroundColor: 'rgba(130, 214, 187, 0.22)',
    },
    '.cm-gutters': {
      backgroundColor: '#111519',
      color: '#6b7580',
      borderRight: '1px solid #22272c',
    },
    '.cm-activeLine': {
      backgroundColor: 'rgba(255, 255, 255, 0.03)',
    },
    '.cm-activeLineGutter': {
      backgroundColor: 'rgba(130, 214, 187, 0.08)',
      color: '#c6ccd1',
    },
    '.cm-diagnostic-error': {
      borderLeft: '3px solid #ff6b74',
    },
    '.cm-lintRange-error': {
      textDecoration: 'underline wavy #ff6b74',
      backgroundColor: 'rgba(255, 107, 116, 0.14)',
    },
    '.cm-lintRange-warning': {
      textDecoration: 'underline wavy #f2c078',
      backgroundColor: 'rgba(242, 192, 120, 0.12)',
    },
    '.cm-tooltip': {
      backgroundColor: '#181d22',
      border: '1px solid #323940',
      color: '#f2f4f3',
    },
  },
  { dark: true },
);

function lineColToOffset(state: EditorState, line: number, column: number): number {
  const clampedLine = Math.max(1, Math.min(line, state.doc.lines));
  const lineInfo = state.doc.line(clampedLine);
  const colOffset = Math.max(0, Math.min(column - 1, lineInfo.length));
  return lineInfo.from + colOffset;
}

function toCodeMirrorDiagnostics(state: EditorState, diagnostics: DiagnosticV1[]): CmDiagnostic[] {
  return diagnostics.map((diag) => {
    const from = lineColToOffset(state, diag.start.line, diag.start.column);
    const rawTo = lineColToOffset(state, diag.end.line, diag.end.column);
    const to = Math.min(state.doc.length, Math.max(rawTo, Math.min(from + 1, state.doc.length)));
    return {
      from,
      to,
      severity: diag.severity,
      message: `${diag.message} (${diag.code})`,
      source: diag.source,
    };
  });
}

export const CodeEditor = forwardRef<CodeEditorHandle, CodeEditorProps>(function CodeEditor(
  { value, language, fileName, diagnostics, onChange, onRunShortcut },
  ref,
) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);
  const onChangeRef = useRef(onChange);
  const onRunRef = useRef(onRunShortcut);
  onChangeRef.current = onChange;
  onRunRef.current = onRunShortcut;

  useImperativeHandle(ref, () => ({
    focusLocation(line: number, column: number) {
      const view = viewRef.current;
      if (!view) return;
      const pos = lineColToOffset(view.state, line, column);
      view.dispatch({
        selection: { anchor: pos },
        scrollIntoView: true,
      });
      view.focus();
    },
    focus() {
      viewRef.current?.focus();
    },
  }));

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const langCfg = getEditorLanguageConfig(language);

    const state = EditorState.create({
      doc: value,
      extensions: [
        lineNumbers(),
        highlightActiveLineGutter(),
        history(),
        drawSelection(),
        indentOnInput(),
        bracketMatching(),
        highlightActiveLine(),
        lintGutter(),
        langCfg.extension,
        graphiteSyntaxHighlighting,
        graphiteEditorTheme,
        EditorView.contentAttributes.of({
          'aria-label': `代码编辑器 ${fileName}`,
          'data-language': language,
        }),
        keymap.of([
          {
            key: 'Mod-Enter',
            run: () => {
              onRunRef.current?.();
              return true;
            },
          },
          ...defaultKeymap,
          ...historyKeymap,
        ]),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) {
            onChangeRef.current(update.state.doc.toString());
          }
        }),
      ],
    });

    const view = new EditorView({ state, parent: host });
    viewRef.current = view;
    return () => {
      view.destroy();
      viewRef.current = null;
    };
    // Recreate editor only when language or fileName changes; doc value updates are synced incrementally below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [language, fileName]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const current = view.state.doc.toString();
    if (current !== value) {
      view.dispatch({
        changes: { from: 0, to: current.length, insert: value },
      });
    }
  }, [value]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const cmDiags = toCodeMirrorDiagnostics(view.state, diagnostics);
    view.dispatch(setDiagnostics(view.state, cmDiags));
  }, [diagnostics]);

  return (
    <div
      ref={hostRef}
      className="pg-editor-host"
      data-testid="playground-editor-host"
      data-language={language}
    />
  );
});
