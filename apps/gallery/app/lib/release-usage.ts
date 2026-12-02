import { validateComponentApi, type ApiMessages, type ComponentApiV1 } from '@company/contracts';
import type { ComponentVariantMeta } from './types.js';

type Release = ApiMessages['variantReleaseResponse'];
type Usage = Pick<ComponentVariantMeta, 'props' | 'events' | 'usageExample' | 'usageNote' | 'apiNotes'>;

function literal(value: unknown): string {
  // Keep JSON literals inside the script block even when an authored string contains markup.
  return JSON.stringify(value).replaceAll('<', '\\u003c');
}

function buildExample(api: ComponentApiV1, packageName: string) {
  const name = /^[A-Z]/.test(api.exportName) && api.exportName !== 'Example' ? api.exportName : 'AssetComponent';
  const binding = name === api.exportName ? name : `${api.exportName} as ${name}`;
  const specifier = packageName + api.exportPath.slice(1);
  const imports = [`import { ${binding} } from '${specifier}';`];
  if (api.styleExport) imports.push(`import '${packageName}${api.styleExport.slice(1)}';`);
  const optionalDefaults = api.props.filter(prop => !prop.required && prop.schema?.default !== undefined).slice(0, 2);
  const chosen = api.props.filter(prop => prop.required || optionalDefaults.includes(prop));
  const inputs = chosen.filter(prop => prop.schema?.default === undefined).map(prop => prop.name);
  const usageNote = inputs.length ? `请从父组件传入必填参数 ${inputs.join('、')}。` : undefined;
  const event = api.events[0]?.name;

  if (api.framework === 'react') {
    const attrs = chosen.map(prop => {
      const value = prop.schema?.default;
      const expression = value === undefined ? `props[${literal(prop.name)}]` : literal(value);
      return `${prop.name}={${expression}}`;
    });
    if (event) {
      const callback = /^on[A-Z]/.test(event) ? event : 'on' + event.split(/[-_]/).filter(Boolean).map(word => word.charAt(0).toUpperCase() + word.slice(1)).join('');
      attrs.push(`${callback}={(payload) => console.log(payload)}`);
    }
    const element = attrs.length ? `<${name}\n      ${attrs.join('\n      ')}\n    />` : `<${name} />`;
    return { usageNote, usageExample: `'use client';\n\n${imports.join('\n')}\n\nexport default function Example(${inputs.length ? 'props' : ''}) {\n  return (\n    ${element}\n  );\n}` };
  }

  const setup = [...imports];
  const attrs: string[] = [];
  if (inputs.length) setup.push(`const input = defineProps(${literal(inputs)});`);
  const defaults = chosen.filter(prop => prop.schema?.default !== undefined);
  if (defaults.length) {
    const entries = defaults.map(prop => `  ${literal(prop.name)}: ${literal(prop.schema!.default)}`);
    setup.push(`const exampleProps = {\n${entries.join(',\n')}\n};`);
  }
  if (inputs.length || defaults.length) {
    const expression = inputs.length && defaults.length ? '{ ...input, ...exampleProps }' : inputs.length ? 'input' : 'exampleProps';
    attrs.push(`v-bind="${expression}"`);
  }
  if (event) attrs.push(`@${event}="payload => console.log(payload)"`);
  const attributes = attrs.length ? ' ' + attrs.join(' ') : '';
  return { usageNote, usageExample: `<script setup>\n${setup.join('\n')}\n</script>\n\n<template>\n  <${name}${attributes} />\n</template>` };
}

export function releaseUsage(release: Release, apiText: string | null): Usage {
  const unavailable = { props: [], events: [], usageNote: '当前版本的 API 说明暂不可用。' };
  if (!apiText) return unavailable;
  let input: unknown;
  try { input = JSON.parse(apiText); } catch { return unavailable; }
  const checked = validateComponentApi(input);
  if (!checked.ok) return unavailable;
  const api = checked.value;
  const variant = release.variant;
  if (api.componentId !== variant.componentId || api.framework !== variant.framework ||
      api.exportName !== variant.exportName || api.exportPath !== variant.exportPath) return unavailable;
  return {
    props: api.props.map(({ name, type, required, schema }) => ({
      name, type, required, defaultValue: JSON.stringify(schema?.default), description: schema?.description ?? schema?.title ?? '',
    })),
    events: api.events.map(({ name, payload, schema }) => ({ name, payload, description: schema?.description ?? schema?.title ?? '' })),
    apiNotes: api.notes,
    ...buildExample(api, release.package.name),
  };
}
