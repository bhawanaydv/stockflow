import { cleanup } from '@testing-library/react';
import { afterEach, vi } from 'vitest';
import { stopApps } from './renderApp.jsx';

// jsdom has no showModal(). This covers opening and closing; focus and Esc need a real browser.
HTMLDialogElement.prototype.showModal = function showModal() { this.setAttribute('open', ''); };
HTMLDialogElement.prototype.close = function close() { this.removeAttribute('open'); };

afterEach(() => {
  cleanup();
  stopApps();
  vi.useRealTimers();
  vi.restoreAllMocks();
});
