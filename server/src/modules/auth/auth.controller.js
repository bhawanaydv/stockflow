import { clearAuthCookie, setAuthCookie } from '../../utils/authCookie.js';
import { signToken } from '../../utils/token.js';
import { toPublicUser } from '../users/users.fields.js';
import * as authService from './auth.service.js';

function sendLoggedInUser(res, status, user) {
  setAuthCookie(res, signToken(user));
  res.status(status).json({ success: true, data: { user: toPublicUser(user) } });
}

export async function register(req, res) {
  sendLoggedInUser(res, 201, await authService.registerCustomer(req.valid.body));
}

export function createLoginHandler(throttle) {
  return async function login(req, res) {
    const credentials = req.valid.body;
    const user = await throttle.run(req.ip, credentials.email, () => authService.login(credentials));
    sendLoggedInUser(res, 200, user);
  };
}

export function me(req, res) {
  res.json({ success: true, data: { user: toPublicUser(req.user) } });
}

// Logs out this browser only. It does not revoke the token, see clearAuthCookie().
export function logout(req, res) {
  clearAuthCookie(res);
  res.json({ success: true, data: null });
}

// Revokes every token of the user, copied ones included.
export async function logoutAll(req, res) {
  await authService.revokeAllTokens(req.user.id);
  clearAuthCookie(res);
  res.json({ success: true, data: null });
}
