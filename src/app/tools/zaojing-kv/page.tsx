import { redirect } from 'next/navigation';
import { getSession } from '@/lib/auth/session';
import { canUseCompanyTemplates } from '@/lib/image-studio/access';
import ZaojingFrame from './ZaojingFrame';
export const dynamic = 'force-dynamic';
export default async function ZaojingPage() {
  const user = await getSession();
  if (!user) redirect('/login?next=%2Ftools%2Fzaojing-kv');
  if (user.status !== 'active' || user.account_type !== 'internal' || !canUseCompanyTemplates(user)) redirect('/');
  return <ZaojingFrame userId={user.id} />;
}
