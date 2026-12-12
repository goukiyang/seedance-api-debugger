import { redirect } from 'next/navigation';
import { externalFallbackPath, isExternalUser } from '@/lib/access/external-role';
import { getSession } from '@/lib/auth/session';
import FormLabFrame from './FormLabFrame';

export const dynamic = 'force-dynamic';

export default async function FormLabPage() {
  const user = await getSession();
  if (!user) redirect(`/login?next=${encodeURIComponent('/tools/formlab')}`);
  if (isExternalUser(user)) redirect(externalFallbackPath());
  return (
    <main className="ultimate-canvas-page">
      <section className="ultimate-canvas-frame-shell" aria-label="形场 3D 拆件">
        <FormLabFrame ownerId={user.id} />
      </section>
    </main>
  );
}
