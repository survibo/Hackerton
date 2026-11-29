import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const url = import.meta.env.SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.SUPABASE_ANON_KEY as string | undefined;

/** 설정이 없으면 null. 그때는 비회원 모드로만 동작한다. */
export const supabase: SupabaseClient | null = url && anonKey ? createClient(url, anonKey) : null;
