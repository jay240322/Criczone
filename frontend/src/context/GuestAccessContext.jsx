import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from '../firebase';

const GUEST_MODE_KEY = 'criczone_guest_mode';
const GUEST_START_KEY = 'criczone_guest_started_at';
const GUEST_EXPIRED_KEY = 'criczone_guest_expired';
const GUEST_DURATION_MS = 2 * 60 * 1000; // 2 minutes

const GuestAccessContext = createContext(null);

function computeRemainingSeconds() {
    try {
        if (localStorage.getItem(GUEST_EXPIRED_KEY) === 'true') {
            return 0;
        }
        const rawStart = localStorage.getItem(GUEST_START_KEY);
        if (!rawStart) {
            return Math.ceil(GUEST_DURATION_MS / 1000);
        }
        const startedAt = Number(rawStart);
        if (!Number.isFinite(startedAt) || startedAt <= 0) {
            return 0;
        }
        const elapsed = Date.now() - startedAt;
        if (elapsed < 0 || elapsed >= GUEST_DURATION_MS) {
            return 0;
        }
        return Math.ceil((GUEST_DURATION_MS - elapsed) / 1000);
    } catch {
        return 0;
    }
}

export function GuestAccessProvider({ children }) {
    const [currentUser, setCurrentUser] = useState(null);
    const [authReady, setAuthReady] = useState(false);
    const [isGuest, setIsGuest] = useState(false);
    const [guestExpired, setGuestExpired] = useState(false);
    const [remainingSeconds, setRemainingSeconds] = useState(Math.ceil(GUEST_DURATION_MS / 1000));

    const clearGuestSession = useCallback(() => {
        try {
            localStorage.removeItem(GUEST_MODE_KEY);
            localStorage.removeItem(GUEST_START_KEY);
            localStorage.removeItem(GUEST_EXPIRED_KEY);
        } catch {
            // Ignore storage errors in restricted contexts
        }
        setIsGuest(false);
        setGuestExpired(false);
        setRemainingSeconds(Math.ceil(GUEST_DURATION_MS / 1000));
    }, []);

    const startGuestSession = useCallback(() => {
        try {
            if (localStorage.getItem(GUEST_EXPIRED_KEY) === 'true') {
                setIsGuest(true);
                setGuestExpired(true);
                setRemainingSeconds(0);
                return false;
            }
            const existingStart = localStorage.getItem(GUEST_START_KEY);
            if (!existingStart) {
                localStorage.setItem(GUEST_START_KEY, String(Date.now()));
            }
            localStorage.setItem(GUEST_MODE_KEY, 'true');
            const left = computeRemainingSeconds();
            if (left <= 0) {
                localStorage.setItem(GUEST_EXPIRED_KEY, 'true');
                setIsGuest(true);
                setGuestExpired(true);
                setRemainingSeconds(0);
                return false;
            }
            setIsGuest(true);
            setGuestExpired(false);
            setRemainingSeconds(left);
            return true;
        } catch {
            return false;
        }
    }, []);

    // Track real Firebase auth state
    useEffect(() => {
        const unsubscribe = onAuthStateChanged(auth, (user) => {
            setCurrentUser(user || null);
            if (user) {
                clearGuestSession();
            } else {
                try {
                    const guestFlag = localStorage.getItem(GUEST_MODE_KEY) === 'true';
                    const expiredFlag = localStorage.getItem(GUEST_EXPIRED_KEY) === 'true';
                    const hasStarted = Boolean(localStorage.getItem(GUEST_START_KEY));
                    if (expiredFlag) {
                        setIsGuest(true);
                        setGuestExpired(true);
                        setRemainingSeconds(0);
                    } else if (guestFlag || hasStarted) {
                        const left = computeRemainingSeconds();
                        setIsGuest(true);
                        if (left <= 0) {
                            localStorage.setItem(GUEST_EXPIRED_KEY, 'true');
                            setGuestExpired(true);
                            setRemainingSeconds(0);
                        } else {
                            setGuestExpired(false);
                            setRemainingSeconds(left);
                        }
                    }
                } catch {
                    // Ignore storage errors
                }
            }
            setAuthReady(true);
        });
        return () => unsubscribe();
    }, [clearGuestSession]);

    // Tick down every second for active guests
    useEffect(() => {
        if (!authReady || currentUser || guestExpired || !isGuest) return;

        const interval = setInterval(() => {
            const left = computeRemainingSeconds();
            if (left <= 0) {
                try {
                    localStorage.setItem(GUEST_EXPIRED_KEY, 'true');
                } catch {
                    // Ignore storage errors
                }
                setRemainingSeconds(0);
                setGuestExpired(true);
                clearInterval(interval);
            } else {
                setRemainingSeconds(left);
            }
        }, 1000);

        return () => clearInterval(interval);
    }, [authReady, currentUser, guestExpired, isGuest]);

    // Sync guest state across browser tabs
    useEffect(() => {
        const handleStorage = (event) => {
            if (currentUser) return;
            if (
                event.key === GUEST_EXPIRED_KEY ||
                event.key === GUEST_START_KEY ||
                event.key === GUEST_MODE_KEY
            ) {
                const left = computeRemainingSeconds();
                const expired = localStorage.getItem(GUEST_EXPIRED_KEY) === 'true' || left <= 0;
                if (expired && localStorage.getItem(GUEST_START_KEY)) {
                    setIsGuest(true);
                    setGuestExpired(true);
                    setRemainingSeconds(0);
                }
            }
        };
        window.addEventListener('storage', handleStorage);
        return () => window.removeEventListener('storage', handleStorage);
    }, [currentUser]);

    return (
        <GuestAccessContext.Provider
            value={{
                currentUser,
                authReady,
                isGuest: !currentUser && isGuest,
                guestExpired: !currentUser && guestExpired,
                remainingSeconds,
                startGuestSession,
                clearGuestSession
            }}
        >
            {children}
        </GuestAccessContext.Provider>
    );
}

export function useGuestAccess() {
    const ctx = useContext(GuestAccessContext);
    if (!ctx) {
        throw new Error('useGuestAccess must be used inside GuestAccessProvider');
    }
    return ctx;
}
