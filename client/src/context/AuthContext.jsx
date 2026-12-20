import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { login as apiLogin, signup as apiSignup, getMe } from '../api/auth.js';
import { clearToken, getApiError, getToken, setToken, setUnauthorizedHandler } from '../api/client.js';

const AuthContext = createContext(null);

// status: 'checking' (asking /auth/me), 'authenticated', 'anonymous',
// or 'error' (a saved token could not be checked because the server
// could not be reached; the token is kept so "Try again" can work).
export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [status, setStatus] = useState(() => (getToken() ? 'checking' : 'anonymous'));

  // Every login, logout or new check bumps this, so the answer of an older
  // /auth/me call that arrives late is ignored instead of overwriting state.
  const sessionVersion = useRef(0);

  const becomeAnonymous = useCallback(() => {
    sessionVersion.current += 1;
    setUser(null);
    setStatus('anonymous');
  }, []);

  const checkSession = useCallback(async () => {
    sessionVersion.current += 1;
    const version = sessionVersion.current;
    const token = getToken();
    if (!token) {
      setUser(null);
      setStatus('anonymous');
      return;
    }
    setStatus('checking');
    try {
      const { user: me } = await getMe();
      if (version !== sessionVersion.current) return;
      setUser(me);
      setStatus('authenticated');
    } catch (error) {
      if (version !== sessionVersion.current) return;
      if (getApiError(error).code === 'UNAUTHORIZED') {
        // The interceptor normally clears it already; this covers the case
        // where it did not (for example the header was missing).
        if (getToken() === token) clearToken();
        setUser(null);
        setStatus('anonymous');
        return;
      }
      setStatus('error');
    }
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(becomeAnonymous);
    checkSession();
    return () => {
      setUnauthorizedHandler(null);
      sessionVersion.current += 1;
    };
  }, [becomeAnonymous, checkSession]);

  const startSession = useCallback(({ token, user: newUser }) => {
    sessionVersion.current += 1;
    setToken(token);
    setUser(newUser);
    setStatus('authenticated');
    return newUser;
  }, []);

  // Errors are thrown to the page, which shows them (task 7.1).
  const login = useCallback(
    async (credentials) => startSession(await apiLogin(credentials)),
    [startSession],
  );

  const signup = useCallback(
    async (details) => startSession(await apiSignup(details)),
    [startSession],
  );

  const logout = useCallback(() => {
    clearToken();
    becomeAnonymous();
  }, [becomeAnonymous]);

  const value = useMemo(
    () => ({ user, status, login, signup, logout, retry: checkSession }),
    [user, status, login, signup, logout, checkSession],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used inside <AuthProvider>');
  }
  return context;
}
