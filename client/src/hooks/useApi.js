import { useEffect, useState } from 'react';
import { request } from '../services/api.js';

// Loads data for one page and keeps it in that page. Redux is only for data that many pages share.
// While a new url or a reload is on its way, `data` still holds the previous answer, so lists
// do not flicker. Answers that arrive after the url has changed are ignored.
export function useApi(url) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState({ key: null, data: null, error: null });
  const key = `${attempt} ${url}`;

  useEffect(() => {
    let isCurrent = true;
    request('get', url).then(
      (data) => isCurrent && setResult({ key, data, error: null }),
      (error) => isCurrent && setResult({ key, data: null, error }),
    );
    return () => { isCurrent = false; };
  }, [key, url]);

  const isLoading = result.key !== key;
  return {
    data: result.data,
    error: isLoading ? null : result.error,
    isLoading,
    reload: () => setAttempt((number) => number + 1),
    // For answers of a save: shows them without loading everything again.
    setData: (update) => setResult((current) => ({ ...current, data: update(current.data) })),
  };
}
