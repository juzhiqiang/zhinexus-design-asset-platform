import type { CompatibilityRecord, Framework } from '@company/contracts';
import type { CodePlaygroundV1 } from '../playground/playground-contracts';

export type ComponentPropSpec = {
  name: string;
  type: string;
  required: boolean;
  defaultValue?: string;
  description: string;
};

export type ComponentEventSpec = {
  name: string;
  payload: string;
  description: string;
};

export type ComponentVariantMeta = {
  variantReleaseId: string;
  variantId: string;
  framework: Framework;
  frameworkName: string;
  dependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
  localReports?: { id: string; frameworkVersion: string; reactDomVersion?: string; echartsVersion?: string; status?: CompatibilityRecord['status'] }[] | null;
  packageName: string;
  packageVersion: string;
  thumbnail?: { url: string; width: number; height: number };
  exportName: string;
  exportPath: string;
  importCode: string;
  usageExample?: string;
  usageNote?: string;
  apiNotes?: string[];
  installCommand: string;
  availability?: 'Ready' | 'DEPRECATED';
  reportSource?: 'local-automatic' | 'manual-upload' | 'none';
  baselineStatus?: 'unconfirmed' | 'accepted' | 'incompatible';
  indexStatus?: 'pending' | 'indexed' | 'failed';
  codePlayground?: CodePlaygroundV1;
  sourceAvailable?: boolean;
  props: ComponentPropSpec[];
  events: ComponentEventSpec[];
};

export type ComponentCatalogItem = {
  id: string;
  name: string;
  chineseName: string;
  category: string;
  description: string;
  variants: ComponentVariantMeta[];
  defaultVariant: ComponentVariantMeta;
};
