import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type AuthUser = {
  id: string;
  email: string;
  type: 'CLIENT' | 'STAFF';
  displayName?: string;
  clientId?: string;
  clientNo?: string;
  balance?: string;
  currency?: string;
  kycStatus?: string;
  roles: string[];
  permissions: string[];
  totpEnabled?: boolean;
};

type State = {
  accessToken: string | null;
  refreshToken: string | null;
  user: AuthUser | null;
  setTokens: (a: string, r: string, u: AuthUser) => void;
  logout: () => void;
};

export const useAuth = create<State>()(
  persist(
    (set) => ({
      accessToken: null,
      refreshToken: null,
      user: null,
      setTokens: (accessToken, refreshToken, user) => set({ accessToken, refreshToken, user }),
      logout: () => set({ accessToken: null, refreshToken: null, user: null }),
    }),
    { name: 'cw-auth' },
  ),
);
