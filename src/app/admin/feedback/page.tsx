import { redirect } from 'next/navigation';
import { getSession } from '@/lib/auth/session';
import AdminFeedbackClient from './AdminFeedbackClient';

export default async function AdminFeedbackPage({ searchParams }: {
  searchParams: { feedbackId?: string | string[]; workBatch?: string | string[]; batchPage?: string | string[] };
}) {
  const feedbackId = typeof searchParams.feedbackId === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(searchParams.feedbackId) ? searchParams.feedbackId : undefined;
  const user = await getSession();
  if (!user) {
    const target = new URLSearchParams();
    if (feedbackId) target.set('feedbackId', feedbackId);
    if (typeof searchParams.workBatch === 'string' && /^[a-f0-9]{32}$/.test(searchParams.workBatch)) {
      target.set('workBatch', searchParams.workBatch);
      if (typeof searchParams.batchPage === 'string' && /^\d{1,5}$/.test(searchParams.batchPage)) {
        target.set('batchPage', searchParams.batchPage);
      }
    }
    redirect('/login?' + new URLSearchParams({ next: '/admin/feedback' + (target.size ? '?' + target : '') }));
  }
  if (user.role !== 'admin') redirect('/generate');

  return <AdminFeedbackClient key={user.id} currentUser={user} feedbackId={feedbackId} />;
}
