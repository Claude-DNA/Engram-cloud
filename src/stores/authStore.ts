import { create } from 'zustand';
import { invoke } from '@tauri-apps/api/core';
import { initDatabase, resetInitialized } from '../lib/initDatabase';
import { useEngramStore } from './engramStore';
import { clearTransformations } from './transformationService';
import { useImportQueue } from '../engine/import/ImportQueue';
import { useImportStore } from './importStore';
import { settingsRepository } from '../repositories';

interface AuthState {
  isLocked: boolean;
  dbReady: boolean;
  lastActivity: number;
  lockTimeoutMinutes: number;
  failedAttempts: number;
  cooldownUntil: number | null;
  isFirstLaunch: boolean;
  biometricAvailable: boolean;
}

interface AuthActions {
  unlock: (passphrase: string) => Promise<void>;
  unlockBiometric: () => Promise<void>;
  lock: () => void;
  resetActivity: () => void;
  checkTimeout: () => void;
  setFirstLaunch: (value: boolean) => void;
  setCooldownUntil: (value: number | null) => void;
  incrementFailedAttempts: () => void;
  resetFailedAttempts: () => void;
  initialize: () => Promise<void>;
}

export const useAuthStore = create<AuthState & AuthActions>((set, get) => {
  // Check idle timeout every 30s
  setInterval(() => {
    get().checkTimeout();
  }, 30_000);

  return {
    isLocked: true,
    dbReady: false,
    lastActivity: Date.now(),
    lockTimeoutMinutes: 5,
    failedAttempts: 0,
    cooldownUntil: null,
    isFirstLaunch: false,
    biometricAvailable: false,

    unlock: async (passphrase?: string) => {
      if (!passphrase) throw new Error('Passphrase required');
      await invoke('unlock_database', { passphrase });
      await initDatabase();
      const minutes=Number(await settingsRepository.get('lock_timeout_minutes').catch(()=>null));
      set({isLocked:false,dbReady:true,lastActivity:Date.now(),failedAttempts:0,cooldownUntil:null,lockTimeoutMinutes:[1,5,15,30].includes(minutes)?minutes:5});
    },

    unlockBiometric: async () => {
      await invoke('unlock_database_biometric');
        await initDatabase();
      set({
        isLocked: false,
        dbReady: true,
        lastActivity: Date.now(),
        failedAttempts: 0,
        cooldownUntil: null,
      });
    },

    lock: () => {
      set({ isLocked: true, dbReady: false });
      resetInitialized();
      useEngramStore.getState().reset();
      clearTransformations();
      useImportQueue.setState({jobs:[],activeJobId:null});
      useImportStore.getState().resetSession();
      invoke('lock_database').catch(console.error);
    },

    resetActivity: () => set({ lastActivity: Date.now() }),

    checkTimeout: () => {
      const { isLocked, lastActivity, lockTimeoutMinutes } = get();
      if (isLocked || !get().dbReady) return;
      const idleMs = Date.now() - lastActivity;
      const timeoutMs = lockTimeoutMinutes * 60 * 1_000;
      if (idleMs >= timeoutMs) {
        get().lock();
      }
    },

    setFirstLaunch: (value) => set({ isFirstLaunch: value }),

    setCooldownUntil: (value) => set({ cooldownUntil: value }),

    incrementFailedAttempts: () =>
      set((s) => ({ failedAttempts: s.failedAttempts + 1 })),

    resetFailedAttempts: () => set({ failedAttempts: 0 }),

    initialize: async () => {
      try {
        const hasPass = await invoke<boolean>('has_passphrase');

        // Check biometric availability
        const biometricAvailable = await invoke<boolean>('check_biometric_availability').catch(() => false);

        if (!hasPass) {
          set({ isFirstLaunch: true, isLocked: false, biometricAvailable });
        } else {
          set({ isFirstLaunch: false, isLocked: true, biometricAvailable });
        }
      } catch (err) {
        console.error('Auth init error:', err);
        // Fail closed if the backend is unavailable or the archive cannot be opened.
        set({ isFirstLaunch: false, isLocked: true, dbReady: false });
      }
    },
  };
});
