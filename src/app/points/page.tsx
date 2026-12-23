import CreditRequestDialog from '@/components/CreditRequestDialog';

export default function PointsPage({ searchParams }: { searchParams: { creditRequest?: string; filter?: string } }) {
  const requestId = typeof searchParams.creditRequest === 'string' ? searchParams.creditRequest : '';
  const pending = !requestId && searchParams.filter === 'pending';
  return <CreditRequestDialog key={JSON.stringify([requestId, pending])} page requestId={requestId} pendingOnly={pending} />;
}
