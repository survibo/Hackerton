// 로그인 상태와 로그인 창 열기.
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from './supabase.js';

interface AuthValue {
  /** Supabase 설정이 있어 로그인을 쓸 수 있는지 */
  enabled: boolean;
  /** 저장된 세션을 확인하는 중 */
  loading: boolean;
  session: Session | null;
  userId: string | null;
  email: string | null;
  dialogOpen: boolean;
  openAuth: () => void;
  closeAuth: () => void;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(Boolean(supabase));
  const [dialogOpen, setDialogOpen] = useState(false);
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setLoading(false);
    });
    const { data } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => data.subscription.unsubscribe();
  }, []);

  const value = useMemo<AuthValue>(() => ({
    enabled: Boolean(supabase),
    loading,
    session,
    userId: session?.user.id ?? null,
    email: session?.user.email ?? null,
    dialogOpen,
    openAuth: () => setDialogOpen(true),
    closeAuth: () => setDialogOpen(false),
    signOut: async () => {
      await supabase?.auth.signOut();
      queryClient.clear();
    },
  }), [loading, session, dialogOpen, queryClient]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error('AuthProvider가 없습니다');
  return value;
}
