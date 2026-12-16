import { withBase, BASE_PATH } from './base';

export default function Link({ href, prefetch, ...props }) {
  return <a {...props} href={withBase(href)} />;
}
export const usePathname = () => location.pathname.slice(BASE_PATH.length) || '/';
const router = { push: path => location.assign(withBase(path)) };
export const useRouter = () => router;
