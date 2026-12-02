import { javascript } from '@codemirror/lang-javascript';
import { vue } from '@codemirror/lang-vue';
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import type { Extension } from '@codemirror/state';
import { tags } from '@lezer/highlight';
import type { CodePlaygroundLanguage } from './playground-contracts';

export type EditorLanguageConfig = {
  mode: CodePlaygroundLanguage;
  typescript: boolean;
  jsx: boolean;
  extension: Extension;
};

export function getEditorLanguageConfig(language: CodePlaygroundLanguage): EditorLanguageConfig {
  if (language === 'vue') {
    return {
      mode: 'vue',
      typescript: true,
      jsx: false,
      extension: vue(),
    };
  }
  return {
    mode: 'tsx',
    typescript: true,
    jsx: true,
    extension: javascript({ typescript: true, jsx: true }),
  };
}

export const graphiteHighlightStyle = HighlightStyle.define([
  { tag: [tags.keyword, tags.operatorKeyword, tags.modifier], color: '#b7c5ff' },
  { tag: [tags.string, tags.special(tags.string)], color: '#82d6bb' },
  { tag: [tags.number, tags.bool, tags.null, tags.atom], color: '#f2c078' },
  { tag: [tags.comment, tags.lineComment, tags.blockComment], color: '#6b7580', fontStyle: 'italic' },
  { tag: [tags.variableName, tags.propertyName], color: '#e6ecf2' },
  { tag: [tags.function(tags.variableName), tags.function(tags.propertyName)], color: '#70d7ff' },
  { tag: [tags.typeName, tags.className, tags.tagName], color: '#9ee8d0' },
  { tag: [tags.attributeName], color: '#c4b5ff' },
  { tag: [tags.punctuation, tags.bracket, tags.angleBracket], color: '#8d98a5' },
  { tag: [tags.invalid], color: '#ff8f96', textDecoration: 'underline wavy #ff8f96' },
]);

export const graphiteSyntaxHighlighting = syntaxHighlighting(graphiteHighlightStyle);
