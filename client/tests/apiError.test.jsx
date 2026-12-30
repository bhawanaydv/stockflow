import { AxiosError } from 'axios';
import { describe, expect, it } from 'vitest';
import { toApiError } from '../src/services/apiError.js';
import { landingPath } from '../src/routes/paths.js';

const answer = (data, headers = {}) => new AxiosError('x', 'x', {}, null, { status: 400, data, headers });

describe('toApiError', () => {
  it('puts messages next to the right inputs', () => {
    const details = [{ field: 'email', message: 'first' }, { field: 'email', message: 'second' }, { field: 'name', message: 'n' }];
    const err = toApiError(answer({ error: { code: 'VALIDATION_ERROR', message: 'm', details } }));
    expect(err).toMatchObject({ code: 'VALIDATION_ERROR', message: 'm', fields: { email: 'first', name: 'n' }, retryAfter: 0 });
  });

  it('reads how long to wait', () => {
    expect(toApiError(answer({ error: { code: 'X', message: 'm' } }, { 'retry-after': '40' })).retryAfter).toBe(40);
  });

  it.each([['an HTML page', '<html>'], ['nothing', undefined], ['other JSON', { error: 'text' }]])(
    'does not show %s from a proxy', (_name, data) => {
      expect(toApiError(answer(data))).toMatchObject({ code: 'UNKNOWN', message: 'Something went wrong. Please try again.' });
    },
  );

  it('says that a request may have worked after a timeout, but not after a network error', () => {
    expect(toApiError(new AxiosError('x', 'ECONNABORTED')).message).toContain('may still have worked');
    expect(toApiError(new AxiosError('x', 'ERR_NETWORK')).message).toContain('Could not reach');
  });
});

describe('landingPath', () => {
  const customer = { role: 'CUSTOMER' };
  const staff = { role: 'WAREHOUSE_STAFF' };

  it('uses the start page of the role', () => {
    expect(landingPath(customer)).toBe('/');
    for (const role of ['ADMIN', 'INVENTORY_MANAGER', 'WAREHOUSE_STAFF']) expect(landingPath({ role })).toBe('/admin');
  });

  it('returns to the wanted page, but customers never to the admin area', () => {
    expect(landingPath(customer, '/account?x=1')).toBe('/account?x=1');
    expect(landingPath(staff, '/admin/orders')).toBe('/admin/orders');
    for (const path of ['/admin', '/admin/orders', '/admin?x', '/admin#x']) expect(landingPath(customer, path)).toBe('/');
    expect(landingPath(customer, '/administration')).toBe('/administration');
  });

  it.each(['https://evil.example', '//evil.example', '/\\evil.example', '\\\\evil.example', 'javascript:alert(1)', '', null, {}])(
    'never leaves the website: %j', (from) => {
      expect(landingPath(customer, from)).toBe('/');
    },
  );
});
