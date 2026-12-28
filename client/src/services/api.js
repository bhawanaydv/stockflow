import axios from 'axios';

// Every API call goes through this instance, so shared settings live in one place.
export const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL ?? '/api',
  timeout: 15_000,
});
