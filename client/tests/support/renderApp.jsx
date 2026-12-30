import { StrictMode } from 'react';
import { combineReducers } from '@reduxjs/toolkit';
import { render, screen } from '@testing-library/react';
import { AxiosError, AxiosHeaders } from 'axios';
import { Provider } from 'react-redux';
import { MemoryRouter, useLocation } from 'react-router';
import { App } from '../../src/App.jsx';
import { createStore } from '../../src/app/store.js';
import { authReducer } from '../../src/features/auth/authSlice.js';
import { healthReducer } from '../../src/features/health/healthSlice.js';
import { api } from '../../src/services/api.js';
import { watchSession } from '../../src/services/session.js';

export const ok = (data, status = 200) => ({ status, body: { success: true, data } });
export const fail = (status, code, { message = code, details, headers } = {}) => ({
  status, headers, body: { success: false, error: { code, message, details } },
});
export const NETWORK_ERROR = 'network';
export const TIMEOUT = 'timeout';
export const SESSION_ENDED = fail(401, 'UNAUTHENTICATED');

export const makeUser = (values) => ({
  id: 1, name: 'Asha', email: 'asha@example.com', phone: null, role: 'CUSTOMER', warehouseId: null,
  isActive: true, mustChangePassword: false, createdAt: '2026-12-30T00:00:00.000Z', ...values,
});

let stops = [];
export function stopApps() {
  stops.forEach((stop) => stop());
  stops = [];
}

function ShowPath() {
  const { pathname, search } = useLocation();
  return <span data-testid="path">{pathname + search}</span>;
}
export const currentPath = () => screen.getByTestId('path').textContent;

// Starts the real app: only the network is fake.
//   user:    who is logged in when the app starts, or null
//   answers: { 'post /auth/login': answer }, an answer can also be a function or a promise
// Requests without an answer fail the test, because the app should not send them.
export function renderApp({ path = '/', user = null, answers = {}, routes } = {}) {
  const requests = [];
  const actions = [];
  const allAnswers = {
    'get /auth/me': user ? ok({ user }) : SESSION_ENDED,
    'get /health': ok({}),
    'get /health/db': ok({}),
    ...answers,
  };

  api.defaults.adapter = async (config) => {
    const key = `${config.method} ${config.url}`;
    const body = config.data && JSON.parse(config.data);
    requests.push({ key, body });
    if (!(key in allAnswers)) throw new Error(`Unexpected request: ${key}`);
    const answer = await (typeof allAnswers[key] === 'function' ? allAnswers[key](body) : allAnswers[key]);
    if (answer === NETWORK_ERROR) throw new AxiosError('Network Error', 'ERR_NETWORK', config);
    if (answer === TIMEOUT) throw new AxiosError('timeout', 'ECONNABORTED', config);
    const response = {
      status: answer.status, data: answer.body, headers: new AxiosHeaders(answer.headers), config,
    };
    if (answer.status < 400) return response;
    throw new AxiosError('failed', 'ERR_BAD_REQUEST', config, null, response);
  };

  const store = createStore();
  // Records every action that reaches the store, which is what Redux DevTools would show.
  const reducer = combineReducers({ auth: authReducer, health: healthReducer });
  store.replaceReducer((state, action) => {
    actions.push(action);
    return reducer(state, action);
  });
  stops.push(watchSession(store));

  render(
    <StrictMode>
      <Provider store={store}>
        <MemoryRouter initialEntries={[path]}>
          {routes ?? <App />}
          <ShowPath />
        </MemoryRouter>
      </Provider>
    </StrictMode>,
  );

  return {
    store,
    actions,
    answers: allAnswers, // can be changed during a test
    sent: (key) => requests.filter((request) => request.key === key).map((request) => request.body),
  };
}
