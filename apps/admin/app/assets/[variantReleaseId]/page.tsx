import AssetDetail from '../asset-detail';
import { safeAssetReturnPath } from '../asset-navigation';

export default async function AssetDetailPage({ params, searchParams }: {
  params: Promise<{ variantReleaseId: string }>;
  searchParams: Promise<{ returnTo?: string | string[] }>;
}) {
  const { variantReleaseId } = await params;
  const query = await searchParams;
  const returnTo = safeAssetReturnPath(typeof query.returnTo === 'string' ? query.returnTo : undefined);
  return <AssetDetail key={variantReleaseId} releaseId={variantReleaseId} returnTo={returnTo} />;
}
