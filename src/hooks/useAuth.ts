import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { supabase } from '@/config/supabase';
import type { Session, User } from '@supabase/supabase-js';
import type { Profile } from '@/types/roles';
import { getProfileById, signIn, signOut, isValidRole, getRoleDashboardPath } from '@/lib/auth';
import { withRequestTimeout } from '@/lib/requestTimeout';

const REQUIRED_PASSWORD_CHANGE_PATH = '/cambiar-contrasena-obligatoria';
const SESSION_TIMEOUT_MS = 12000;
const LOGIN_TIMEOUT_MS = 18000;

interface AuthState {
  user: User | null;
  profile: Profile | null;
  loading: boolean;
  error: string | null;
}

/**
 * One shared auth subscription for the entire application. Previously each
 * useAuth() created a separate async onAuthStateChange callback which called
 * auth.getUser() while Supabase Auth still held its internal lock.
 */
let snapshot: AuthState = { user: null, profile: null, loading: true, error: null };
const listeners = new Set<() => void>();
let started = false;
let sessionVersion = 0;
let loginInFlight = false;

function emit(next: AuthState) {
  snapshot = next;
  for (const listener of listeners) listener();
}

function getSnapshot() {
  return snapshot;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  startAuth();
  return () => { listeners.delete(listener); };
}

async function applySession(session: Session | null, version: number) {
  if (version !== sessionVersion) return;
  if (!session?.user) {
    emit({ user: null, profile: null, loading: false, error: null });
    return;
  }
  if (snapshot.user?.id === session.user.id && snapshot.profile?.id === session.user.id && !snapshot.loading) {
    emit({ ...snapshot, user: session.user });
    return;
  }

  try {
    // Look up the known user id rather than calling auth.getUser inside Auth's callback.
    const profile = await withRequestTimeout(
      getProfileById(session.user.id),
      SESSION_TIMEOUT_MS,
      'La conexión es lenta y no pudimos cargar tu perfil. Reintentá ingresar.',
    );
    if (version !== sessionVersion) return;
    if (!profile) {
      emit({ user: null, profile: null, loading: false, error: 'No se pudo cargar el perfil. Revisá la conexión.' });
    } else if (!isValidRole(profile.role)) {
      emit({ user: null, profile: null, loading: false, error: 'El perfil tiene un rol no válido.' });
    } else if (!profile.active) {
      emit({ user: null, profile: null, loading: false, error: 'Tu usuario está inactivo. Contactá al administrador.' });
    } else {
      emit({ user: session.user, profile, loading: false, error: null });
    }
  } catch (error) {
    if (version !== sessionVersion) return;
    emit({ user: null, profile: null, loading: false, error: error instanceof Error ? error.message : 'No se pudo recuperar la sesión.' });
  }
}

function startAuth() {
  if (started) return;
  started = true;
  // A stuck INITIAL_SESSION must not leave every view blocked indefinitely.
  const initTimer = setTimeout(() => {
    if (snapshot.loading) {
      emit({ user: null, profile: null, loading: false, error: 'No se pudo recuperar la sesión. Probá ingresar nuevamente.' });
    }
  }, SESSION_TIMEOUT_MS + 1000);

  try {
    supabase.auth.onAuthStateChange((event, session) => {
      // IMPORTANT: do not await ANY Supabase API from this callback.
      // Schedule follow-up work in a new macrotask to release the Auth lock.
      const version = ++sessionVersion;
      if (event === 'SIGNED_OUT') {
        clearTimeout(initTimer);
        emit({ user: null, profile: null, loading: false, error: null });
        return;
      }
      if (session?.user && ['SIGNED_IN', 'INITIAL_SESSION', 'TOKEN_REFRESHED', 'USER_UPDATED'].includes(event)) {
        clearTimeout(initTimer);
        setTimeout(() => { void applySession(session, version); }, 0);
      } else if (event === 'INITIAL_SESSION' && !session) {
        clearTimeout(initTimer);
        emit({ user: null, profile: null, loading: false, error: null });
      }
    });
  } catch {
    clearTimeout(initTimer);
    emit({ user: null, profile: null, loading: false, error: 'No se pudo iniciar la autenticación.' });
  }
}

async function login(email: string, password: string): Promise<{ error: string | null; profile?: Profile }> {
  if (loginInFlight) return { error: 'Ya se está iniciando sesión.' };
  loginInFlight = true;
  try {
    const { data, error } = await withRequestTimeout(
      signIn(email.trim(), password),
      LOGIN_TIMEOUT_MS,
      'La conexión tardó demasiado. Comprobá tu señal y volvé a intentar.',
    );
    if (error) return { error: error.message };
    if (!data.user) return { error: 'No se pudo iniciar sesión. Volvé a intentar.' };

    const profile = await withRequestTimeout(
      getProfileById(data.user.id),
      SESSION_TIMEOUT_MS,
      'Se inició sesión, pero no se pudo cargar el perfil. Comprobá la conexión.',
    );
    if (!profile) return { error: 'No se encontró el perfil del usuario.' };
    if (!isValidRole(profile.role)) return { error: 'Rol de usuario no válido.' };
    if (!profile.active) {
      // Defer sign-out to normal app flow and stop rendering protected content.
      emit({ user: null, profile: null, loading: false, error: 'Tu usuario está inactivo. Contactá al administrador.' });
      void withRequestTimeout(signOut(), SESSION_TIMEOUT_MS, 'No se pudo cerrar la sesión.').catch(() => {});
      return { error: 'Tu usuario está inactivo. Contactá al administrador.' };
    }
    ++sessionVersion; // invalidate an older overlapping INITIAL_SESSION / SIGNED_IN resolution
    emit({ user: data.user, profile, loading: false, error: null });
    return { error: null, profile };
  } catch (error) {
    return { error: error instanceof Error ? error.message : 'No se pudo conectar. Volvé a intentar.' };
  } finally {
    loginInFlight = false;
  }
}

async function logout() {
  try {
    await withRequestTimeout(signOut(), SESSION_TIMEOUT_MS, 'No se pudo cerrar sesión.');
  } finally {
    ++sessionVersion;
    emit({ user: null, profile: null, loading: false, error: null });
  }
}

function getRedirectPath() {
  // Read current shared state: a hook closure from before login would be stale.
  const profile = snapshot.profile;
  if (profile && isValidRole(profile.role)) {
    return profile.must_change_password ? REQUIRED_PASSWORD_CHANGE_PATH : getRoleDashboardPath(profile.role);
  }
  return '/login';
}

export function useAuth() {
  const state = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  useEffect(() => { startAuth(); }, []);

  const hasRole = useCallback((role: string) => snapshot.profile?.role === role, []);
  return {
    ...state,
    login,
    logout,
    getRedirectPath,
    hasRole,
    isAdmin: state.profile?.role === 'admin',
    isTechnician: state.profile?.role === 'technician',
    isSupervisor: state.profile?.role === 'supervisor',
    isResponsible: state.profile?.role === 'responsible',
    isAuthenticated: !!state.user && !!state.profile,
  };
}
