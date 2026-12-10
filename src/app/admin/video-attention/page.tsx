import { redirect } from 'next/navigation';
import { getSession } from '@/lib/auth/session';
import VideoAttentionClient from './VideoAttentionClient';

export default async function VideoAttentionPage() {
  const user = await getSession();
  if (!user) redirect('/login');
  if (user.role !== 'admin') redirect('/generate');
  return <VideoAttentionClient />;
}
