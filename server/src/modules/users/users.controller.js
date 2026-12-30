import { setAuthCookie } from '../../utils/authCookie.js';
import { signToken } from '../../utils/token.js';
import * as usersService from './users.service.js';

export async function list(req, res) {
  res.json({ success: true, data: await usersService.listUsers(req.valid.query) });
}

export async function create(req, res) {
  const user = await usersService.createStaff(req.user.id, req.valid.body);
  res.status(201).json({ success: true, data: { user } });
}

export async function update(req, res) {
  const user = await usersService.updateUser(req.user.id, req.valid.params.id, req.valid.body);
  res.json({ success: true, data: { user } });
}

export async function resetPassword(req, res) {
  await usersService.resetStaffPassword(req.user.id, req.valid.params.id, req.valid.body.password);
  res.json({ success: true, data: null });
}

export async function updateMe(req, res) {
  const user = await usersService.updateMe(req.user.id, req.valid.body);
  res.json({ success: true, data: { user } });
}

// Guessing the current password through a stolen session is throttled like a login.
export function createChangePasswordHandler(throttle) {
  return async function changePassword(req, res) {
    const user = await throttle.run(req.ip, `user:${req.user.id}`, () =>
      usersService.changeOwnPassword(req.user, req.valid.body),
    );
    // Other devices are logged out; this browser gets a token with the new version.
    setAuthCookie(res, signToken(user));
    res.json({ success: true, data: null });
  };
}
