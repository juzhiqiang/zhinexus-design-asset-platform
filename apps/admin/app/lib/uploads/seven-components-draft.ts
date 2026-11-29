import type { ArtifactRef, PackageRef, ReleaseManifestV1, VariantRef } from '@company/contracts';
import { sanitizeWebManifest } from '#uploads/manifest-validation';

export const ALL_SEVEN_COMPONENTS = [
  'line',
  'bar',
  'pie',
  'scatter',
  'trend-card',
  'ranking',
  'proportion',
] as const;

export type SevenComponentName = (typeof ALL_SEVEN_COMPONENTS)[number];

const COMPONENT_EXPORTS: Record<SevenComponentName, { exportName: string; chineseName: string }> = {
  line: { exportName: 'LineChart', chineseName: '折线图' },
  bar: { exportName: 'BarChart', chineseName: '柱状图' },
  pie: { exportName: 'PieChart', chineseName: '饼图' },
  scatter: { exportName: 'ScatterChart', chineseName: '散点图' },
  'trend-card': { exportName: 'TrendCard', chineseName: '趋势卡片' },
  ranking: { exportName: 'Ranking', chineseName: '排行榜' },
  proportion: { exportName: 'Proportion', chineseName: '占比' },
};

/**
 * 构造覆盖 7 组件 14 实现的干净空白草稿（不预填任何占位截图与假产物字节）
 * 真实用户必须逐实现提供有效展示截图与真实产物
 */
export function createEmptySevenComponentsDraft(version = '0.0.6'): {
  manifest: ReleaseManifestV1;
  filesMap: Map<string, Uint8Array>;
} {
  const packages: PackageRef[] = [
    {
      name: '@company/charts-core',
      version,
      tarball: { path: `packages/company-charts-core-${version}.tgz`, sha256: '', bytes: 0 },
      sourceDigest: '',
      dependencies: {},
      peerDependencies: { echarts: '6.1.0' },
    },
    {
      name: '@company/charts-vue',
      version,
      tarball: { path: `packages/company-charts-vue-${version}.tgz`, sha256: '', bytes: 0 },
      sourceDigest: '',
      dependencies: { '@company/charts-core': version },
      peerDependencies: { vue: '3.5.45', echarts: '6.1.0' },
    },
    {
      name: '@company/charts-react',
      version,
      tarball: { path: `packages/company-charts-react-${version}.tgz`, sha256: '', bytes: 0 },
      sourceDigest: '',
      dependencies: { '@company/charts-core': version },
      peerDependencies: { react: '19.3.1', 'react-dom': '19.3.1', echarts: '6.1.0' },
    },
  ];

  const variants: VariantRef[] = [];
  for (const comp of ALL_SEVEN_COMPONENTS) {
    const meta = COMPONENT_EXPORTS[comp];
    for (const fw of ['vue', 'react'] as const) {
      const variantId = `${comp}-${fw}`;
      const pkgName = fw === 'vue' ? '@company/charts-vue' : '@company/charts-react';
      variants.push({
        componentId: comp,
        variantId,
        framework: fw,
        packageName: pkgName,
        packageVersion: version,
        exportPath: `./${comp}`,
        exportName: meta.exportName,
        api: { path: `api/${variantId}.json`, sha256: '', bytes: 0 },
        docs: { path: `docs/${variantId}.md`, sha256: '', bytes: 0 },
        examples: [
          {
            id: `example-${variantId}-default`,
            previewEntry: `preview/${variantId}/index.html`,
            previewFiles: [{ path: `preview/${variantId}/index.html`, sha256: '', bytes: 0 }],
            fixtureDigest: '0000000000000000000000000000000000000000000000000000000000000000',
            renderer: 'canvas',
            theme: 'light',
            width: 800,
            height: 400,
            requiredStates: ['default'],
          },
        ],
        screenshots: [], // 真实草稿：必须手动上传有效展示截图，严禁占位假截图
        compatibility: [],
      });
    }
  }

  const manifest = sanitizeWebManifest({
    schemaVersion: 1,
    channel: 'web',
    packages,
    variants,
    reports: [],
    files: [],
  });

  return { manifest, filesMap: new Map<string, Uint8Array>() };
}

/**
 * 构造覆盖 7 组件 14 实现的合规网页 Manifest 与内存文件映射（供自动化测试夹具使用）
 */
export function createSevenComponentsManifest(version = '0.0.5'): {
  manifest: ReleaseManifestV1;
  filesMap: Map<string, Uint8Array>;
} {
  const dummyTarballBytes = new Uint8Array([0x1f, 0x8b, 0x08, 0x00, 0x01, 0x02, 0x03, 0x04]);
  const dummyTextBytes = new TextEncoder().encode('{}');
  // 最小合法 2x2 PNG 字节（具有合法的 IHDR, IDAT, IEND 及正确的 CRC32 校验和）
  const dummyShotBytes = new Uint8Array([
    137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 2, 0,
    0, 0, 2, 8, 6, 0, 0, 0, 114, 182, 13, 36, 0, 0, 0, 17, 73, 68, 65, 84, 120,
    1, 99, 252, 15, 4, 12, 64, 192, 196, 0, 5, 0, 61, 248, 4, 0, 54, 24, 75,
    180, 0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130,
  ]);

  const TARBALL_SHA = '17d4b1537775ca05f5e5e30863e9667891fce6796522ae0989524b6e5e55c655';
  const TEXT_SHA = '44136fa355b3678a1146ad16f7e8649e94fb4fc21fe77e8310c060f61caaff8a';
  const SHOT_SHA = '0abc0b2e70b436996e19700644aa232ce745575c8b44402141b6118f9f33c9f6';

  const filesMap = new Map<string, Uint8Array>();

  function getDigest(bytes: Uint8Array): string {
    if (bytes === dummyTarballBytes) return TARBALL_SHA;
    if (bytes === dummyShotBytes) return SHOT_SHA;
    return TEXT_SHA;
  }

  function addFile(path: string, bytes: Uint8Array): ArtifactRef {
    filesMap.set(path, bytes);
    return { path, sha256: getDigest(bytes), bytes: bytes.byteLength };
  }

  const packages: PackageRef[] = [
    {
      name: '@company/charts-core',
      version,
      tarball: addFile(`packages/charts-core-${version}.tgz`, dummyTarballBytes),
      sourceDigest: TARBALL_SHA,
      dependencies: {},
      peerDependencies: {},
    },
    {
      name: '@company/charts-vue',
      version,
      tarball: addFile(`packages/charts-vue-${version}.tgz`, dummyTarballBytes),
      sourceDigest: TARBALL_SHA,
      dependencies: { '@company/charts-core': version },
      peerDependencies: { vue: '3.5.45', echarts: '6.1.0' },
    },
    {
      name: '@company/charts-react',
      version,
      tarball: addFile(`packages/charts-react-${version}.tgz`, dummyTarballBytes),
      sourceDigest: TARBALL_SHA,
      dependencies: { '@company/charts-core': version },
      peerDependencies: { react: '19.3.1', 'react-dom': '19.3.1', echarts: '6.1.0' },
    },
  ];

  const variants: VariantRef[] = [];
  for (const comp of ALL_SEVEN_COMPONENTS) {
    const meta = COMPONENT_EXPORTS[comp];
    for (const fw of ['vue', 'react'] as const) {
      const variantId = `${comp}-${fw}`;
      const pkgName = fw === 'vue' ? '@company/charts-vue' : '@company/charts-react';
      const apiFile = addFile(`api/${variantId}.json`, dummyTextBytes);
      const docsFile = addFile(`docs/${variantId}.md`, dummyTextBytes);
      const previewHtml = addFile(`preview/${variantId}/index.html`, dummyTextBytes);
      const shotFile = addFile(`screenshots/${variantId}-default.png`, dummyShotBytes);
      const pkgTarball = packages.find((p) => p.name === pkgName)!.tarball;

      variants.push({
        componentId: comp,
        variantId,
        framework: fw,
        packageName: pkgName,
        packageVersion: version,
        exportPath: `./${comp}`,
        exportName: meta.exportName,
        api: apiFile,
        docs: docsFile,
        examples: [
          {
            id: `example-${variantId}-default`,
            previewEntry: previewHtml.path,
            previewFiles: [previewHtml],
            fixtureDigest: '0000000000000000000000000000000000000000000000000000000000000000',
            renderer: 'canvas',
            theme: 'light',
            width: 800,
            height: 400,
            requiredStates: ['default'],
          },
        ],
        screenshots: [
          {
            id: `shot-${variantId}-default`,
            variantId,
            framework: fw,
            packageVersion: version,
            packageSha256: pkgTarball.sha256,
            exampleId: `example-${variantId}-default`,
            state: 'default',
            source: 'manual-upload',
            image: shotFile,
            environmentKey: 'unknown-manual',
          },
        ],
        compatibility: [],
      });
    }
  }

  const manifest = sanitizeWebManifest({
    schemaVersion: 1,
    channel: 'web',
    packages,
    variants,
    reports: [],
    files: [],
  });

  return { manifest, filesMap };
}
