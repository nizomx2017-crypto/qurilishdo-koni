/**
 * Mijoz sessiyasi (Telegram orqali kirgan xaridor) — xodim sessiyasidan (AuthContext) butunlay alohida.
 *   customer, isLoading, finishLogin(session), logout(), setCustomer()
 * Mijoz akkaunti ixtiyoriy: akkauntsiz ham buyurtma berish mumkin.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, customerTokens, setCustomerSessionEndHandler } from '../services/api';

const CustomerContext = createContext(null);

export function CustomerProvider({ children }) {
  const [customer, setCustomer] = useState(null);
  const [isLoading, setIsLoading] = useState(() => Boolean(customerTokens.refresh()));

  const loadMe = useCallback(async () => {
    try {
      const me = await api.customer.me();
      setCustomer(me);
      return me;
    } catch (e) {
      if (e.status === 401) {
        customerTokens.clear();
        setCustomer(null);
      }
      throw e;
    }
  }, []);

  useEffect(() => {
    setCustomerSessionEndHandler(() => setCustomer(null));
    if (!customerTokens.refresh()) {
      setIsLoading(false);
      return;
    }
    loadMe().catch(() => {}).finally(() => setIsLoading(false));
  }, [loadMe]);

  // Boshqa tabda kirish/chiqish
  useEffect(() => {
    const onStorage = (e) => {
      if (e.key !== customerTokens.REFRESH_KEY) return;
      if (!e.newValue) setCustomer(null);
      else loadMe().catch(() => {});
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [loadMe]);

  /** /auth/poll dan kelgan { accessToken, refreshToken, customer } */
  const finishLogin = useCallback((session) => {
    customerTokens.set(session);
    setCustomer(session.customer);
  }, []);

  const logout = useCallback(async () => {
    await api.customer.logout();
    setCustomer(null);
  }, []);

  const value = useMemo(
    () => ({ customer, isLoading, finishLogin, logout, setCustomer }),
    [customer, isLoading, finishLogin, logout]
  );
  return <CustomerContext.Provider value={value}>{children}</CustomerContext.Provider>;
}

export function useCustomer() {
  const ctx = useContext(CustomerContext);
  if (!ctx) throw new Error('useCustomer CustomerProvider ichida ishlatilishi kerak');
  return ctx;
}
