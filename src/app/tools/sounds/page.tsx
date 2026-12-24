import Pilot from './pilot/SoundLibrary';
import { usesSoundWorkbench } from '@/lib/tools/sounds/pilot';
import { redirect } from 'next/navigation';
import { externalFallbackPath, isExternalUser } from '@/lib/access/external-role';
import { getSession } from '@/lib/auth/session';
import SoundLibrary from './SoundLibrary';

export const dynamic = 'force-dynamic';

export default async function SoundsPage() {
  const user = await getSession();
  if (!user) redirect('/login?next=/tools/sounds');
  if (isExternalUser(user)) redirect(externalFallbackPath());
  if (await usesSoundWorkbench(user.id)) return <Pilot key={user.id} actorId={user.id} />;
  return <SoundLibrary key={user.id} actorId={user.id} />;
}
