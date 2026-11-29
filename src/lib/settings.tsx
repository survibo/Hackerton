// 회사 프로필, 회사 사실, 조회 기간. 비회원은 브라우저에만 두고, 로그인하면 계정에 저장한다.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { COMPANY_FACTS, DEFAULT_PROFILE, INDUSTRIES, REGIONS, WINDOW_DAYS, WINDOW_OPTIONS } from '../../shared/constants.js';
import type { MeResponse, MeUpdateRequest, Profile } from '../../shared/types.js';
import { api } from './api.js';
import { useAuth } from './auth.js';
import { useMe, useReport } from './queries.js';
import { showToast } from './toast.js';

export type Facts = Record<string, boolean>;

const PROFILE_KEY = 'profile';
const FACTS_KEY = 'facts';
const WINDOW_KEY = 'windowDays';

function isProfile(value: unknown): value is Profile {
  const profile = value as Profile | null;
  return Boolean(profile)
    && (REGIONS as readonly string[]).includes(profile!.region)
    && (INDUSTRIES as readonly string[]).includes(profile!.industry)
    && Number.isFinite(profile!.yearsInBusiness)
    && Number.isFinite(profile!.ceoAge);
}

function readStored(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null');
  } catch {
    return null;
  }
}

function loadProfile(): Profile {
  const stored = readStored(PROFILE_KEY);
  return isProfile(stored) ? stored : DEFAULT_PROFILE;
}

function loadFacts(): Facts {
  const stored = (readStored(FACTS_KEY) ?? {}) as Record<string, unknown>;
  return Object.fromEntries(COMPANY_FACTS.filter(({ key }) => typeof stored[key] === 'boolean').map(({ key }) => [key, stored[key] as boolean]));
}

function loadWindowDays(): number {
  const stored = Number(localStorage.getItem(WINDOW_KEY));
  return (WINDOW_OPTIONS as readonly number[]).includes(stored) ? stored : WINDOW_DAYS;
}

interface SettingsValue {
  profile: Profile;
  setProfile: (profile: Profile) => void;
  /** 회사 사실: 예/아니오로 답한 것만 들어 있다 */
  facts: Facts;
  setFacts: (facts: Facts) => void;
  windowDays: number;
  setWindowDays: (days: number) => void;
  /** 회사 정보를 한 번이라도 직접 정했는지. 아니면 첫 화면에서 먼저 묻는다. */
  configured: boolean;
  /** configured를 알 수 있는 상태인지 (로그인 계정 정보를 받는 중이면 false) */
  ready: boolean;
}

const SettingsContext = createContext<SettingsValue | null>(null);

export function SettingsProvider({ children }: { children: ReactNode }) {
  const { userId } = useAuth();
  const queryClient = useQueryClient();
  const me = useMe();
  const [localProfile, setLocalProfile] = useState(loadProfile);
  const [localConfigured, setLocalConfigured] = useState(() => isProfile(readStored(PROFILE_KEY)));
  const [localFacts, setLocalFacts] = useState(loadFacts);
  const [windowDays, setWindowDaysState] = useState(loadWindowDays);

  // 화면은 바로 바꾸고, 저장이 끝나면 계정 값과 판정 결과를 다시 받는다.
  const saveToAccount = useCallback(async (change: MeUpdateRequest) => {
    queryClient.setQueryData<MeResponse>(['me', userId], (current) => (current ? { ...current, ...change } as MeResponse : current));
    await api('/me', { method: 'PUT', body: change }).catch(() => showToast('저장하지 못했습니다. 잠시 뒤 다시 시도해 주세요.'));
    queryClient.invalidateQueries({ queryKey: ['me'] });
    if (change.facts) queryClient.invalidateQueries({ queryKey: ['report'] });
  }, [queryClient, userId]);

  // 처음 로그인한 계정에는 브라우저에 있던 값을 올려 준다.
  const uploadedFor = useRef<string | null>(null);
  useEffect(() => {
    if (!userId || !localConfigured || !me.data || me.data.profile || uploadedFor.current === userId) return;
    uploadedFor.current = userId;
    saveToAccount({ profile: localProfile, facts: localFacts });
  }, [userId, localConfigured, me.data, localProfile, localFacts, saveToAccount]);

  const value = useMemo<SettingsValue>(() => ({
    profile: (userId && me.data?.profile) || localProfile,
    setProfile: (profile) => {
      setLocalProfile(profile);
      setLocalConfigured(true);
      localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
      if (userId) saveToAccount({ profile });
    },
    facts: userId ? me.data?.facts ?? {} : localFacts,
    setFacts: (facts) => {
      if (userId) return void saveToAccount({ facts });
      setLocalFacts(facts);
      localStorage.setItem(FACTS_KEY, JSON.stringify(facts));
    },
    windowDays,
    setWindowDays: (days) => {
      setWindowDaysState(days);
      localStorage.setItem(WINDOW_KEY, String(days));
    },
    configured: localConfigured || Boolean(userId && me.data?.profile),
    ready: localConfigured || !userId || !me.isPending,
  }), [userId, me.data?.profile, me.data?.facts, me.isPending, localProfile, localConfigured, localFacts, windowDays, saveToAccount]);

  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

export function useSettings(): SettingsValue {
  const value = useContext(SettingsContext);
  if (!value) throw new Error('SettingsProvider가 없습니다');
  return value;
}

/** 지금 설정으로 판정한 리포트. 로그인하면 서버가 계정의 회사 사실을 쓰므로 보내지 않는다. */
export function useSettingsReport(view: 'summary' | 'full') {
  const { userId } = useAuth();
  const { profile, facts, windowDays } = useSettings();
  return useReport(profile, windowDays, view, userId ? undefined : facts);
}
