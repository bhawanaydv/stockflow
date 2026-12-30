import { cleanup } from '@testing-library/react';
import { afterEach, vi } from 'vitest';
import { stopApps } from './renderApp.jsx';

afterEach(() => {
  cleanup();
  stopApps();
  vi.useRealTimers();
  vi.restoreAllMocks();
});
