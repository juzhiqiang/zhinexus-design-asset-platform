import { validateApiMessage, type ApiMessages, type Framework } from '@company/contracts';
import {
  isEligibleForCodePlayground,
  parseVariantReleaseWithPlayground,
  type VariantReleaseWithPlayground,
} from '../playground/playground-contracts';
import { releaseUsage } from './release-usage';
import { getServerApiOrigin } from './runtime-config';
import type { ComponentCatalogItem, ComponentVariantMeta } from './types.js';

const DEFAULT_API_ORIGIN = getServerApiOrigin();

type DisplayEnhancement = {
  name: string;
  chineseName: string;
  category: string;
  description: string;
};

/**
 * 静态显示增强元数据：仅用于补充中文名、分类与描述。
 * 严禁包含或伪造 availability / reportSource / baselineStatus / indexStatus / packageVersion 等实时发布状态。
 */
const COMPONENT_DISPLAY_METADATA: Record<string, DisplayEnhancement> = {
  line: {
    name: 'LineChart',
    chineseName: '折线图',
    category: '趋势与对比',
    description: '折线图（Line Chart）核心组件，支持笛卡尔坐标系下多系列连续数值趋势展示、平滑曲线、面积图填充与数据点点击事件。',
  },
  bar: {
    name: 'BarChart',
    chineseName: '柱状图',
    category: '离散对比',
    description: '柱状图（Bar Chart）组件，支持笛卡尔坐标系下多系列分类对比、数值与负值处理、堆叠柱状图与点击交互。',
  },
  pie: {
    name: 'PieChart',
    chineseName: '饼图 / 环形图',
    category: '占比分布',
    description: '饼图（Pie Chart）组件，支持极坐标下多系列占比展示、实心饼图、空心环形图及扇区点击高亮事件。',
  },
  scatter: {
    name: 'ScatterChart',
    chineseName: '散点图',
    category: '相关性分布',
    description: '散点图（Scatter Chart）核心组件，支持笛卡尔坐标系下多系列连续数值散点渲染、负值分布、缺失值处理与点选事件。',
  },
};

export function getDisplayEnhancement(componentId: string): DisplayEnhancement | undefined {
  return COMPONENT_DISPLAY_METADATA[componentId.toLowerCase()];
}

export type CatalogRequestOptions = {
  apiUrl?: string;
  fetcher?: typeof fetch;
  signal?: AbortSignal;
};

export type CatalogResult = {
  status: 'ready' | 'empty' | 'error';
  items: ComponentCatalogItem[];
};

function defaultExportName(componentId: string): string {
  return `${componentId.charAt(0).toUpperCase()}${componentId.slice(1)}Chart`;
}

function buildInstallCommand(framework: Framework, packageName: string, packageVersion: string): string {
  return framework === 'vue'
    ? `pnpm add ${packageName}@${packageVersion}`
    : `pnpm add ${packageName}@${packageVersion}`;
}

/**
 * 从公开目录 API 获取已获准公开的组件列表。失败、超时或契约不合法返回 null，绝不造假。
 */
export async function fetchComponentsFromApi(
  options: CatalogRequestOptions = {},
): Promise<ApiMessages['componentsResponse'] | null> {
  return fetchPublicMessage('/v1/components', 'componentsResponse', options);
}

async function fetchPublicMessage<K extends 'componentsResponse' | 'variantReleaseResponse' | 'variantReportsResponse'>(
  path: string, message: K, options: CatalogRequestOptions,
): Promise<ApiMessages[K] | null> {
  const text = await fetchPublicText(path, options);
  if (!text) return null;
  try {
    const parsed = validateApiMessage(message, JSON.parse(text));
    return parsed.ok ? parsed.value : null;
  } catch { return null; }
}

async function fetchPublicText(path: string, options: CatalogRequestOptions): Promise<string | null> {
  const apiUrl = (options.apiUrl ?? DEFAULT_API_ORIGIN).replace(/\/$/, '');
  const fetcher = options.fetcher ?? fetch;
  try {
    const timeout = AbortSignal.timeout(1500);
    const res = await fetcher(`${apiUrl}${path}`, {
      method: 'GET', headers: { accept: 'application/json' }, credentials: 'omit', cache: 'no-store', redirect: 'error',
      signal: options.signal ? AbortSignal.any([options.signal, timeout]) : timeout,
    });
    return res.ok ? await res.text() : null;
  } catch {
    return null;
  }
}

async function fetchPublicVariantRelease(
  id: string,
  options: CatalogRequestOptions,
): Promise<VariantReleaseWithPlayground | null> {
  const text = await fetchPublicText(`/v1/variant-releases/${encodeURIComponent(id)}`, options);
  if (!text) return null;
  try {
    return parseVariantReleaseWithPlayground(JSON.parse(text));
  } catch {
    return null;
  }
}

export function localReportEnvironments(release: ApiMessages['variantReleaseResponse'], reports: ApiMessages['variantReportsResponse']['reports'] | null): ComponentVariantMeta['localReports'] {
  if (release.reportSource !== 'local-automatic') return [];
  if (!reports || reports.some(report => report.variantId !== release.variant.variantId || report.packageSha256 !== release.package.tarball.sha256)) return null;
  return reports.map(({ id, environment }) => {
    const record = release.variant.compatibility.find(item => item.reportId === id && item.framework === release.variant.framework &&
      item.frameworkVersion === environment.frameworkVersion && item.echartsVersion === environment.echartsVersion);
    return { id, frameworkVersion: environment.frameworkVersion, echartsVersion: environment.echartsVersion, reactDomVersion: record?.reactDomVersion, status: record?.status };
  });
}

function matchesRelease(
  detail: ApiMessages['variantReleaseResponse'],
  summary: ApiMessages['componentsResponse']['items'][number]['variants'][number],
  componentId: string,
): boolean {
  return detail.variantReleaseId === summary.variantReleaseId
    && detail.variant.componentId === componentId
    && detail.variant.variantId === summary.variantId
    && detail.variant.framework === summary.framework
    && detail.variant.packageName === summary.packageName
    && detail.variant.packageVersion === summary.packageVersion
    && detail.package.name === summary.packageName
    && detail.package.version === summary.packageVersion;
}

function releaseThumbnail(
  detail: ApiMessages['variantReleaseResponse'],
  options: CatalogRequestOptions,
): ComponentVariantMeta['thumbnail'] {
  const { variant } = detail;
  const screenshots = variant.screenshots.filter((shot) =>
    shot.variantId === variant.variantId && shot.framework === variant.framework
    && shot.packageVersion === variant.packageVersion && shot.packageSha256 === detail.package.tarball.sha256
    && variant.examples.some((example) => example.id === shot.exampleId && example.requiredStates.includes(shot.state)),
  );
  const shot = screenshots.find((entry) => entry.state === 'default') ?? screenshots[0];
  if (!shot) return undefined;
  const example = variant.examples.find((entry) => entry.id === shot.exampleId)!;
  const apiUrl = (options.apiUrl ?? DEFAULT_API_ORIGIN).replace(/[/]$/, '');
  return {
    url: `${apiUrl}/v1/variant-releases/${encodeURIComponent(detail.variantReleaseId)}/artifacts?path=${encodeURIComponent(shot.image.path)}`,
    width: example.width,
    height: example.height,
  };
}

/**
 * 获取公开目录及加载状态：资产与版本完全由真实公开 API 决定，不造假数据。
 */
export async function getCatalogResult(
  options: CatalogRequestOptions = {},
): Promise<CatalogResult> {
  const apiData = await fetchComponentsFromApi(options);
  if (!apiData) return { status: 'error', items: [] };
  if (apiData.items.length === 0) return { status: 'empty', items: [] };

  const items = await Promise.all(apiData.items.filter((item) => item.variants.length > 0).map(async (item) => {
    const display = getDisplayEnhancement(item.componentId);
    const variants: ComponentVariantMeta[] = await Promise.all(item.variants.map(async (summary) => {
      const exportName = display?.name ?? defaultExportName(item.componentId);
      const exportPath = `./${item.componentId}`;
      const detail = await fetchPublicVariantRelease(summary.variantReleaseId, options);
      const thumbnail = detail && matchesRelease(detail, summary, item.componentId)
        ? releaseThumbnail(detail, options) : undefined;
      return {
        variantReleaseId: summary.variantReleaseId,
        variantId: summary.variantId,
        framework: summary.framework,
        frameworkName: summary.framework === 'react' ? 'React 19' : 'Vue 3',
        packageName: summary.packageName,
        packageVersion: summary.packageVersion,
        ...(thumbnail ? { thumbnail } : {}),
        exportName,
        exportPath,
        importCode: `import { ${exportName} } from '${summary.packageName}/${item.componentId}';`,
        installCommand: buildInstallCommand(summary.framework, summary.packageName, summary.packageVersion),
        props: [],
        events: [],
      };
    }));

    return {
      id: item.componentId,
      name: display?.name ?? defaultExportName(item.componentId),
      chineseName: display?.chineseName ?? item.componentId,
      category: display?.category ?? '组件资产',
      description: display?.description ?? `公开组件资产 ${item.componentId}。`,
      defaultVariant: variants[0]!,
      variants,
    };
  }));
  return { status: items.length > 0 ? 'ready' : 'empty', items };
}

export async function getCatalogComponents(
  options: CatalogRequestOptions = {},
): Promise<ComponentCatalogItem[]> {
  return (await getCatalogResult(options)).items;
}

/**
 * 获取公开组件详情：必须经真实公开 API 确认存在并拉取每个变体的真实发布状态；
 * 未公开、不存在或 API 不可达时返回 null（页面返回 404），严禁静态详情绕过 API。
 */
export async function getComponentDetail(
  slug: string,
  options: CatalogRequestOptions = {},
): Promise<ComponentCatalogItem | null> {
  const apiData = await fetchComponentsFromApi(options);
  if (!apiData || apiData.items.length === 0) {
    return null;
  }

  const item = apiData.items.find((entry) => entry.componentId.toLowerCase() === slug.toLowerCase());
  if (!item || item.variants.length === 0) {
    return null;
  }

  const display = getDisplayEnhancement(item.componentId);
  const details = await Promise.all(
    item.variants.map(async (summary) => {
      const detail = await fetchPublicVariantRelease(summary.variantReleaseId, options);
      if (!detail || !matchesRelease(detail, summary, item.componentId)) return null;
      const path = `/v1/variant-releases/${encodeURIComponent(detail.variantReleaseId)}`;
      const [response, apiText] = await Promise.all([
        detail.reportSource === 'local-automatic' ? fetchPublicMessage(`${path}/reports`, 'variantReportsResponse', options) : null,
        fetchPublicText(`${path}/artifacts?${new URLSearchParams({ path: detail.variant.api.path })}`, options),
      ]);
      return { detail, usage: releaseUsage(detail, apiText), localReports: localReportEnvironments(detail, response?.variantReleaseId === detail.variantReleaseId ? response.reports : null) };
    }),
  );

  const variants: ComponentVariantMeta[] = [];
  for (const result of details) {
    if (!result) continue;
    const { detail, localReports } = result;
    const cleanSubpath = detail.variant.exportPath.replace(/^\.\//, '');
    const importSpecifier = cleanSubpath && cleanSubpath !== '.'
      ? `${detail.package.name}/${cleanSubpath}`
      : detail.package.name;

    const rawVariant = detail.variant as Record<string, unknown>;
    const rawDetail = detail as Record<string, unknown>;
    const channel: 'cli' | 'web' | undefined = rawDetail.channel === 'cli' || rawDetail.channel === 'web'
      ? rawDetail.channel
      : rawVariant.channel === 'cli' || rawVariant.channel === 'web'
        ? rawVariant.channel
        : undefined;
    const playgroundCheck = {
      availability: detail.availability,
      reportSource: detail.reportSource,
      channel,
      framework: detail.variant.framework,
      packageName: detail.package.name,
      packageVersion: detail.package.version,
      packageSha256: detail.package.tarball.sha256,
      exportPath: detail.variant.exportPath,
      exportName: detail.variant.exportName,
      codePlayground: rawVariant.codePlayground,
    };
    const codePlayground = isEligibleForCodePlayground(playgroundCheck) ? playgroundCheck.codePlayground : undefined;

    variants.push({
      variantReleaseId: detail.variantReleaseId,
      variantId: detail.variant.variantId,
      framework: detail.variant.framework,
      frameworkName: detail.variant.framework === 'react' ? 'React 19' : 'Vue 3',
      dependencies: detail.package.dependencies,
      peerDependencies: detail.package.peerDependencies,
      localReports,
      packageName: detail.package.name,
      packageVersion: detail.package.version,
      exportName: detail.variant.exportName,
      exportPath: detail.variant.exportPath,
      importCode: `import { ${detail.variant.exportName} } from '${importSpecifier}';`,
      installCommand: buildInstallCommand(detail.variant.framework, detail.package.name, detail.package.version),
      availability: detail.availability,
      reportSource: detail.reportSource,
      baselineStatus: detail.baselineStatus,
      indexStatus: detail.indexStatus,
      ...(codePlayground ? { codePlayground } : {}),
      ...(detail.availability === 'Ready' && detail.channel === 'cli' && detail.variant.sourceBundle ? { sourceAvailable: true } : {}),
      ...result.usage,
    });
  }

  if (variants.length === 0) {
    return null;
  }

  return {
    id: item.componentId,
    name: display?.name ?? variants[0]!.exportName,
    chineseName: display?.chineseName ?? item.componentId,
    category: display?.category ?? '组件资产',
    description: display?.description ?? `公开组件资产 ${item.componentId}。`,
    defaultVariant: variants[0]!,
    variants,
  };
}
