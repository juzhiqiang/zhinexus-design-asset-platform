import * as fs from 'node:fs';
import * as path from 'node:path';

export type ConsumerVersions = { frameworkVersion: string; reactDomVersion?: string; echartsVersion: string };

const EXACT = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;

function installedVersion(consumerDir: string, name: string): string {
  let version: unknown;
  try {
    version = JSON.parse(fs.readFileSync(path.join(consumerDir, 'node_modules', name, 'package.json'), 'utf8')).version;
  } catch {
    // handled below
  }
  if (typeof version !== 'string' || !EXACT.test(version)) {
    throw new Error(`CONSUMER_VERSION_UNKNOWN: ${name} 未能从干净消费者 node_modules 读取精确安装版本`);
  }
  return version;
}

/** 读取干净消费者实际安装的框架与 ECharts 版本，供报告与兼容记录使用，不使用写死的基线版本。 */
export function readConsumerVersions(consumerDir: string, framework: 'vue' | 'react'): ConsumerVersions {
  const frameworkVersion = installedVersion(consumerDir, framework);
  const reactDomVersion = framework === 'react' ? installedVersion(consumerDir, 'react-dom') : undefined;
  const echartsVersion = installedVersion(consumerDir, 'echarts');
  return { frameworkVersion, ...(reactDomVersion ? { reactDomVersion } : {}), echartsVersion };
}
