import { configureStore } from '@reduxjs/toolkit';
import { authReducer } from '../features/auth/authSlice.js';
import { healthReducer } from '../features/health/healthSlice.js';

// A function, so every test starts with its own empty store.
export function createStore() {
  return configureStore({
    reducer: { auth: authReducer, health: healthReducer },
  });
}
