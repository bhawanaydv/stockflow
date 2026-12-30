import { passwordChangeRequired, sessionExpired } from '../features/auth/authSlice.js';
import { api } from './api.js';

// Watches all API answers for a login that has ended. Returns a function that stops watching.
//
// The decision uses the error code, not status 401: a wrong password on the login page is
// also a 401 (INVALID_CREDENTIALS), but says nothing about the current session.
export function watchSession(store) {
  const currentUser = () => store.getState().auth.user;

  const requestId = api.interceptors.request.use((config) => {
    config.sentAs = currentUser();
    return config;
  });
  const responseId = api.interceptors.response.use(undefined, (err) => {
    // Ignore late answers to requests sent before the latest login or password change.
    const isCurrent = err.config?.sentAs && err.config.sentAs === currentUser();
    const code = err.response?.data?.error?.code;
    if (isCurrent && code === 'UNAUTHENTICATED') store.dispatch(sessionExpired());
    if (isCurrent && code === 'PASSWORD_CHANGE_REQUIRED') store.dispatch(passwordChangeRequired());
    return Promise.reject(err);
  });

  return () => {
    api.interceptors.request.eject(requestId);
    api.interceptors.response.eject(responseId);
  };
}
