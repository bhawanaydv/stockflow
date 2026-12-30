import { env } from '../config/env.js';
import { TOKEN_LIFETIME_SECONDS } from './token.js';

export function authCookieSettings(nodeEnv) {
  const isProduction = nodeEnv === 'production';
  return {
    // Browsers accept a __Host- cookie only if it is Secure, has Path=/ and has no Domain.
    name: isProduction ? '__Host-stockflow_token' : 'stockflow_token',
    options: {
      httpOnly: true, // JavaScript in the page cannot read it
      secure: isProduction, // localhost uses plain http
      sameSite: 'strict', // never sent with requests started by other sites
      path: '/',
    },
  };
}

const { name, options } = authCookieSettings(env.NODE_ENV);

export function setAuthCookie(res, token) {
  res.cookie(name, token, { ...options, maxAge: TOKEN_LIFETIME_SECONDS * 1000 });
}

// Removes the cookie from this browser only. A copied token keeps working until it
// expires; increase the user's tokenVersion to really revoke tokens.
export function clearAuthCookie(res) {
  res.clearCookie(name, options);
}

export function readAuthCookie(req) {
  return req.cookies[name];
}
