import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';

const mocks = vi.hoisted(() => ({
  onAuthStateChange: vi.fn(),
  getProfileById: vi.fn(),
  signIn: vi.fn(),
  signOut: vi.fn(),
}));

vi.mock('@/config/supabase', () => ({
  supabase: { auth: { onAuthStateChange: (...args: unknown[]) => mocks.onAuthStateChange(...args) } },
}));
vi.mock('@/lib/auth', () => ({
  getProfileById: (...args: unknown[]) => mocks.getProfileById(...args),
  signIn: (...args: unknown[]) => mocks.signIn(...args),
  signOut: (...args: unknown[]) => mocks.signOut(...args),
  isValidRole: (role: string) => ['admin', 'technician', 'supervisor', 'responsible'].includes(role),
  getRoleDashboardPath: (role: string) => '/'+(role === 'technician' ? 'tecnico' : role === 'responsible' ? 'responsable' : role),
}));

type Callback = (event: string, session: unknown) => void;
let notify: Callback = () => {};

const profile = {
  id: 'tech-1', email: 'tech@example.test', full_name: 'Técnico', role: 'technician',
  active: true, created_at: '2026-01-01', updated_at: '2026-01-01',
  must_change_password: false, temporary_password_issued_at: null, password_changed_at: null,
};
const session = { user: { id: 'tech-1', email: 'tech@example.test' } };

async function mountAuth() {
  const { useAuth } = await import('./useAuth');
  return renderHook(() => useAuth());
}

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

async function prepare() {
  vi.resetModules();
  vi.clearAllMocks();
  notify = () => {};
  mocks.onAuthStateChange.mockImplementation((cb: Callback) => {
    notify = cb;
    return { data: { subscription: { unsubscribe: vi.fn() } } };
  });
  mocks.getProfileById.mockResolvedValue(profile);
  mocks.signIn.mockResolvedValue({ data: { user: session.user }, error: null });
  mocks.signOut.mockResolvedValue({ error: null });
}

describe('shared Supabase Auth on mobile', () => {
  it('opens the login form when there is no initial session', async () => {
    await prepare();
    const rendered = await mountAuth();
    act(() => notify('INITIAL_SESSION', null));
    await waitFor(() => expect(rendered.result.current.loading).toBe(false));
    expect(rendered.result.current.isAuthenticated).toBe(false);
  });

  it('creates one callback for multiple consumers of useAuth', async () => {
    await prepare();
    const { useAuth } = await import('./useAuth');
    const first = renderHook(() => useAuth());
    const second = renderHook(() => useAuth());
    expect(mocks.onAuthStateChange).toHaveBeenCalledTimes(1);
    act(() => notify('INITIAL_SESSION', null));
    await waitFor(() => expect(first.result.current.loading).toBe(false));
    expect(second.result.current.loading).toBe(false);
  });

  it('does not make another async Supabase request inside the auth callback', async () => {
    await prepare();
    const rendered = await mountAuth();
    act(() => notify('INITIAL_SESSION', session));
    expect(mocks.getProfileById).not.toHaveBeenCalled();
    await waitFor(() => expect(rendered.result.current.isAuthenticated).toBe(true));
    expect(mocks.getProfileById).toHaveBeenCalledWith('tech-1');
    expect(rendered.result.current.getRedirectPath()).toBe('/tecnico');
  });

  it('rejects late profile responses after a sign-out event', async () => {
    await prepare();
    let resolveProfile!: (p: unknown) => void;
    mocks.getProfileById.mockReturnValue(new Promise(resolve => { resolveProfile = resolve; }));
    const rendered = await mountAuth();
    act(() => notify('INITIAL_SESSION', session));
    await waitFor(() => expect(mocks.getProfileById).toHaveBeenCalledTimes(1));
    act(() => notify('SIGNED_OUT', null));
    await act(async () => { resolveProfile(profile); await Promise.resolve(); });
    expect(rendered.result.current.isAuthenticated).toBe(false);
    expect(rendered.result.current.loading).toBe(false);
  });

  it('allows login on slow mobile sessions without resetting profile', async () => {
    await prepare();
    const rendered = await mountAuth();
    act(() => notify('INITIAL_SESSION', null));
    await waitFor(() => expect(rendered.result.current.loading).toBe(false));
    await act(async () => {
      const answer = await rendered.result.current.login('tech@example.test', 'not-a-real-password');
      expect(answer.error).toBe(null);
    });
    expect(rendered.result.current.isAuthenticated).toBe(true);
    expect(rendered.result.current.getRedirectPath()).toBe('/tecnico');
  });

  it('returns a useful error when login fails', async () => {
    await prepare();
    mocks.signIn.mockResolvedValue({ data: { user: null }, error: { message: 'Credenciales inválidas' } });
    const rendered = await mountAuth();
    act(() => notify('INITIAL_SESSION', null));
    await waitFor(() => expect(rendered.result.current.loading).toBe(false));
    const answer = await rendered.result.current.login('tech@example.test', 'incorrect');
    expect(answer.error).toBe('Credenciales inválidas');
    expect(rendered.result.current.isAuthenticated).toBe(false);
  });
});
