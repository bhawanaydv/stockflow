import axios from 'axios';
import { ApiError, toApiError } from './apiError.js';

// Every API call goes through this instance, so shared settings live in one place.
// The login cookie is HttpOnly: the browser sends it, and JavaScript never sees it.
export const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL ?? '/api',
  timeout: 15_000,
});

// Calls the API and returns the `data` part of the answer. Throws only ApiError.
export async function request(method, url, body) {
  try {
    const { data } = await api.request({ method, url, data: body });
    // A wrong proxy setup can answer 200 with an HTML page.
    if (data?.success !== true) throw new ApiError('UNKNOWN', 'Something went wrong. Please try again.');
    return data.data;
  } catch (err) {
    throw toApiError(err);
  }
}
