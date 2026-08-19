import axios, { AxiosError } from 'axios';
import { useAuth } from '../stores/auth';

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '/api/v1',
  timeout: 30000,
});

api.interceptors.request.use((config) => {
  const token = useAuth.getState().accessToken;
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use(
  (r) => r,
  async (error: AxiosError) => {
    const original = error.config as typeof error.config & { _retry?: boolean };
    if (error.response?.status === 401 && original && !original._retry) {
      original._retry = true;
      const refresh = useAuth.getState().refreshToken;
      if (refresh) {
        try {
          const { data } = await axios.post(`${api.defaults.baseURL}/auth/refresh`, { refreshToken: refresh });
          useAuth.getState().setTokens(data.accessToken, data.refreshToken, data.user);
          if (original.headers) {
            (original.headers as { Authorization?: string }).Authorization = `Bearer ${data.accessToken}`;
          }
          return api(original);
        } catch {
          useAuth.getState().logout();
        }
      } else {
        useAuth.getState().logout();
      }
    }
    return Promise.reject(error);
  },
);

export function errMsg(e: unknown) {
  const ax = e as AxiosError<{ error?: string; message?: string }>;
  return ax.response?.data?.error || ax.response?.data?.message || ax.message || 'Error';
}
