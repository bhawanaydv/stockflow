import { createSlice } from '@reduxjs/toolkit';
import { request } from '../../services/api.js';

const authSlice = createSlice({
  name: 'auth',
  initialState: {
    status: 'idle', // idle → checking → loggedIn, guest, or error (could not find out)
    user: null,
    endedBy: null, // 'logout' or 'expired', when a session ended in this tab
  },
  reducers: {
    checkStarted(state) {
      state.status = 'checking';
    },
    checkFailed(state) {
      state.status = 'error';
    },
    // Also used after a change to the user: a new object marks older requests as outdated.
    userReceived(state, action) {
      return { status: 'loggedIn', user: action.payload, endedBy: null };
    },
    noSession() {
      return { status: 'guest', user: null, endedBy: null };
    },
    loggedOut() {
      return { status: 'guest', user: null, endedBy: 'logout' };
    },
    sessionExpired() {
      return { status: 'guest', user: null, endedBy: 'expired' };
    },
    passwordChangeRequired(state) {
      state.user.mustChangePassword = true;
    },
    passwordChanged(state) {
      state.user = { ...state.user, mustChangePassword: false };
    },
  },
});

export const authReducer = authSlice.reducer;
export const { sessionExpired, passwordChangeRequired } = authSlice.actions;
const { checkStarted, checkFailed, userReceived, noSession, loggedOut, passwordChanged } = authSlice.actions;

// The functions below are plain thunks, not createAsyncThunk, on purpose: createAsyncThunk
// stores its arguments in Redux actions, where a password would be visible in DevTools.

// Asks the server who is logged in. Runs when the app starts.
export function checkSession() {
  return async (dispatch, getState) => {
    if (getState().auth.status === 'checking') return;
    dispatch(checkStarted());
    try {
      const { user } = await request('get', '/auth/me');
      dispatch(userReceived(user));
    } catch (err) {
      // Only a clear "no" means guest. If the server is down, we simply do not know.
      dispatch(err.code === 'UNAUTHENTICATED' ? noSession() : checkFailed());
    }
  };
}

export function login({ email, password }) {
  return async (dispatch) => {
    const { user } = await request('post', '/auth/login', { email, password });
    dispatch(userReceived(user));
  };
}

export function register({ name, email, password, phone }) {
  return async (dispatch) => {
    const body = { name, email, password };
    if (phone.trim()) body.phone = phone; // the API accepts no empty phone
    const { user } = await request('post', '/auth/register', body);
    dispatch(userReceived(user));
  };
}

export function updateProfile({ name, phone }) {
  return async (dispatch) => {
    const { user } = await request('patch', '/users/me', { name, phone: phone.trim() || null });
    dispatch(userReceived(user));
  };
}

export function changePassword({ currentPassword, newPassword }) {
  return async (dispatch) => {
    await request('patch', '/users/me/password', { currentPassword, newPassword });
    dispatch(passwordChanged());
  };
}

// Only the server can remove the HttpOnly cookie, so a failed logout leaves the user logged in.
export function logout({ allDevices = false } = {}) {
  return async (dispatch) => {
    await request('post', allDevices ? '/auth/logout-all' : '/auth/logout');
    dispatch(loggedOut());
  };
}
