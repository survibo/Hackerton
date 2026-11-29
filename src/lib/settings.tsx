// 회사 프로필과 조회 기간. 비회원은 브라우저에만 두고, 로그인하면 계정에 저장한다.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { DEFAULT_PROFILE, INDUSTRIES, REGIONS, WINDOW_DAYS, WINDOW_OPTIONS } from '../../shared/constants.js';
import type { MeResponse, Profile } from '../../shared/types.js';
import { api } from './api.js';
import { useAuth } from './auth.js';
import { useMe } from './queries.js';

const PROFILE_KEY = 'profile';
const WINDOW_KEY = 'windowDays';

function isProfile(value: unknown): value is Profile {
  const profile = value as Profile | null;
  return Boolean(profile)
    && (REGIONS as readonly string[]).includes(profile!.region)
    && (INDUSTRIES as readonly string[]).includes(profile!.industry)
    && Number.isFinite(profile!.yearsInBusiness)
    && Number.isFinite(profile!.ceoAge);
}

function loadProfile(): Profile {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(PROFILE_KEY) ?? 'null');
    return isProfile(stored) ? stored : DEFAULT_PROFILE;
  } catch {
    return DEFAULT_PROFILE;
  }
}

function loadWindowDays(): number {
  const stored = Number(localStorage.getItem(WINDOW_KEY));
  return (WINDOW_OPTIONS as readonly number[]).includes(stored) ? stored : WINDOW_DAYS;
}

interface SettingsValue {
  profile: Profile;
  setProfile: (profile: Profile) => void;
  windowDays: number;
  setWindowDays: (days: number) => void;
}

const SettingsContext = createContext<SettingsValue | null>(null);

export function SettingsProvider({ children }: { children: ReactNode }) {
  const { userId } = useAuth();
  const queryClient = useQueryClient();
  const me = useMe();
  const [local, setLocal] = useState(loadProfile);
  const [windowDays, setWindowDaysState] = useState(loadWindowDays);

  const saveToAccount = useCallback(async (profile: Profile) => {
    queryClient.setQueryData<MeResponse>(['me', userId], (current) => (current ? { ...current, profile } : current));
    await api('/me', { method: 'PUT', body: { profile } }).catch(() => undefined);
    queryClient.invalidateQueries({ queryKey: ['me'] });
  }, [queryClient, userId]);

  // 처음 로그인한 계정에는 브라우저에 있던 프로필을 올려 준다.
  const uploadedFor = useRef<string | null>(null);
  useEffect(() => {
    if (!userId || !me.data || me.data.profile || uploadedFor.current === userId) return;
    uploadedFor.current = userId;
    saveToAccount(local);
  }, [userId, me.data, local, saveToAccount]);

  const value = useMemo<SettingsValue>(() => ({
    profile: (userId && me.data?.profile) || local,
    setProfile: (profile) => {
      setLocal(profile);
      localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
      if (userId) saveToAccount(profile);
    },
    windowDays,
    setWindowDays: (days) => {
      setWindowDaysState(days);
      localStorage.setItem(WINDOW_KEY, String(days));
    },
  }), [userId, me.data?.profile, local, windowDays, saveToAccount]);

  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

export function useSettings(): SettingsValue {
  const value = useContext(SettingsContext);
  if (!value) throw new Error('SettingsProvider가 없습니다');
  return value;
}
