import { isStaff } from '../features/auth/roles.js';

export const fullPath = ({ pathname, search, hash }) => `${pathname}${search}${hash}`;

// "//evil.example" and "/\evil.example" look like paths, but browsers open another website.
const isInternalPath = (path) =>
  typeof path === 'string' && path.startsWith('/') && !path.startsWith('//') && !path.includes('\\');

const isAdminPath = (path) => /^\/admin(?![\w-])/.test(path);

// Where to go after login: back to the page the user wanted, or to their role's start page.
export function landingPath(user, from) {
  if (isInternalPath(from) && (isStaff(user) || !isAdminPath(from))) return from;
  return isStaff(user) ? '/admin' : '/';
}
