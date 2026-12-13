import { useCallback, useEffect, useRef, useState } from 'react';
import client from '../api/client';

function extractErrorMessage(err) {
  if (!err) return 'Request failed.';
  if (err.response?.data?.details?.length) {
    return err.response.data.details[0].message;
  }
  if (err.response?.data?.message) {
    return err.response.data.message;
  }
  if (err.message) {
    return err.message;
  }
  return 'Unable to load data. Please try again.';
}

/**
 * Lightweight data-fetching hook wrapping the shared Axios client.
 * Accepts either a URL string (e.g. '/analytics/dashboard') or an async function `(signal) => data`.
 */
export function useFetch(target, options = {}) {
  const {
    params = null,
    enabled = true,
    initialData = null,
    deps = [],
  } = options;

  const [data, setData] = useState(initialData);
  const [loading, setLoading] = useState(Boolean(enabled));
  const [error, setError] = useState('');
  const requestIdRef = useRef(0);
  const paramsKey = params ? JSON.stringify(params) : '';

  const execute = useCallback(async () => {
    if (!enabled || !target) {
      setLoading(false);
      return null;
    }

    const requestId = ++requestIdRef.current;
    const controller = new AbortController();

    setLoading(true);
    setError('');

    try {
      let result;
      if (typeof target === 'function') {
        result = await target(controller.signal);
      } else {
        const parsedParams = paramsKey ? JSON.parse(paramsKey) : undefined;
        const response = await client.get(target, {
          params: parsedParams,
          signal: controller.signal,
        });
        result = response.data;
      }

      if (requestId === requestIdRef.current) {
        setData(result);
      }
      return result;
    } catch (err) {
      if (err?.name === 'CanceledError' || err?.code === 'ERR_CANCELED') {
        return null;
      }
      if (requestId === requestIdRef.current) {
        setError(extractErrorMessage(err));
      }
      return null;
    } finally {
      if (requestId === requestIdRef.current) {
        setLoading(false);
      }
    }
  }, [target, enabled, paramsKey, ...deps]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const controller = new AbortController();
    execute();
    return () => {
      controller.abort();
      requestIdRef.current += 1;
    };
  }, [execute]);

  return {
    data,
    loading,
    error,
    refetch: execute,
    setData,
  };
}

export default useFetch;
