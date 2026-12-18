import axios from 'axios';
import { apiBase } from '../lib/runtime';

const API_BASE = apiBase();

const API = axios.create({
  baseURL: API_BASE,
  timeout: 20000,
  headers: {
    Accept: 'application/json; charset=utf-8',
  },
});

API.interceptors.request.use((config) => {
  config.baseURL = apiBase();
  const url = String(config.url || '');
  const publicCall = /\/Groups\/invite\//i.test(url) || /\/Auth\//i.test(url);
  const token = publicCall ? null : localStorage.getItem('token');
  if (token) {
    const bearer = `Bearer ${token}`;
    if (config.headers && typeof config.headers.set === 'function') {
      config.headers.set('Authorization', bearer);
      config.headers.set('X-Access-Token', token);
    } else {
      config.headers = {
        ...(config.headers || {}),
        Authorization: bearer,
        'X-Access-Token': token,
      };
    }
  }
  if (typeof FormData !== 'undefined' && config.data instanceof FormData) {
    delete config.headers['Content-Type'];
    delete config.headers['content-type'];
  }
  return config;
});

API.interceptors.response.use(
  (res) => res,
  (err) => {
    const data = err?.response?.data;
    const code = data instanceof Blob ? undefined : data?.code;
    const url = String(err?.config?.url || '');
    const isLogin = url.includes('/Auth/login');
    if (!isLogin && err?.response?.status === 401 && localStorage.getItem('token')) {
      window.dispatchEvent(new CustomEvent('session-expired'));
    }
    if (!isLogin && err?.response?.status === 403 && code === 'ACCESS_CLOSED') {
      window.dispatchEvent(new CustomEvent('access-closed', {
        detail: { message: typeof data?.message === 'string' ? data.message : '' },
      }));
    }
    return Promise.reject(err);
  },
);

export default API;
