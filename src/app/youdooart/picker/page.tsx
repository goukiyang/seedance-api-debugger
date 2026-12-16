import { getSession } from '@/lib/auth/session';
import { canUseCompanyTemplates } from '@/lib/image-studio/access';
import Picker from './Picker';

export default async function PickerPage({ searchParams }: { searchParams: { limit?: string } }) {
  const user = await getSession();
  const limit = Math.min(10, Math.max(1, Number(searchParams.limit) || 1));
  return <Picker owner={user && canUseCompanyTemplates(user) ? user.id : null} limit={limit} />;
}
