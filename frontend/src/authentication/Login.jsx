import React, { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { auth, googleProvider } from '../firebase';
import {
    signInWithEmailAndPassword,
    signInWithPopup,
    signInWithRedirect,
    getRedirectResult,
    sendPasswordResetEmail,
    onAuthStateChanged,
    signOut
} from 'firebase/auth';
import cricapi from '../api/cricapi';
import { useGuestAccess } from '../context/GuestAccessContext';
import './login.css';

function getAuthErrorMessage(err, fallback) {
    const code = err?.code || '';
    if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
        return 'Incorrect email or password.';
    }
    if (code === 'auth/invalid-email') return 'Please enter a valid email address.';
    if (code === 'auth/too-many-requests') return 'Too many attempts. Please wait a moment and try again.';
    if (code === 'auth/popup-closed-by-user') return 'Google sign-in was cancelled.';
    if (code === 'auth/network-request-failed') return 'Network error. Check your internet connection and try again.';
    return err?.message || fallback;
}

export default function Login() {
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [error, setError] = useState('');
    const [infoMsg, setInfoMsg] = useState('');
    const [loading, setLoading] = useState(false);
    const [googleLoading, setGoogleLoading] = useState(false);
    const [currentUser, setCurrentUser] = useState(null);
    const { guestExpired, startGuestSession, clearGuestSession } = useGuestAccess();
    const navigate = useNavigate();

    useEffect(() => {
        let active = true;

        getRedirectResult(auth)
            .then(async (result) => {
                if (result?.user && active) {
                    const username = result.user.displayName || result.user.email?.split('@')[0] || 'User';
                    localStorage.setItem('criczone_username', username);
                    await cricapi.syncUserToDB(result.user);
                    navigate('/home');
                }
            })
            .catch((err) => {
                if (active) setError(err.message);
            });

        const unsubscribe = onAuthStateChanged(auth, (user) => {
            if (active) setCurrentUser(user || null);
        });

        return () => {
            active = false;
            unsubscribe();
        };
    }, [navigate]);

    const handleLogin = async (e) => {
        e.preventDefault();
        setError('');
        setInfoMsg('');
        setLoading(true);
        try {
            const userCredential = await signInWithEmailAndPassword(auth, email.trim(), password);
            clearGuestSession();
            const username = userCredential.user.displayName || email.split('@')[0];
            localStorage.setItem('criczone_username', username);
            await cricapi.syncUserToDB(userCredential.user);
            navigate('/home');
        } catch (err) {
            console.error("Login Error:", err);
            setError(getAuthErrorMessage(err, 'Unable to sign in. Please check your email and password.'));
        } finally {
            setLoading(false);
        }
    };

    const handleGoogleLogin = async () => {
        setError('');
        setInfoMsg('');
        setGoogleLoading(true);
        try {
            const result = await signInWithPopup(auth, googleProvider);
            clearGuestSession();
            const user = result.user;
            const username = user.displayName || user.email?.split('@')[0] || 'User';
            localStorage.setItem('criczone_username', username);
            await cricapi.syncUserToDB(user);
            navigate('/home');
        } catch (err) {
            if (err.code === 'auth/popup-blocked' || err.code === 'auth/cancelled-popup-request') {
                try {
                    await signInWithRedirect(auth, googleProvider);
                    return;
                } catch (redirErr) {
                    setError(getAuthErrorMessage(redirErr, 'Google sign-in failed.'));
                }
            } else {
                console.error("Google Login Error:", err);
                setError(getAuthErrorMessage(err, 'Google sign-in failed.'));
            }
        } finally {
            setGoogleLoading(false);
        }
    };

    const handleForgotPassword = async () => {
        setError('');
        setInfoMsg('');
        if (!email.trim()) {
            setError('Enter your email address above first to receive a password reset link.');
            return;
        }
        try {
            await sendPasswordResetEmail(auth, email.trim());
            setInfoMsg('Password reset link sent to your email.');
        } catch (err) {
            setError(err.message || 'Could not send password reset email.');
        }
    };

    return (
        <div className="auth-container">
            <div className="auth-card">
                <div className="auth-top-link">
                    <Link to="/home">Back to CricZone</Link>
                </div>

                <div className="auth-header">
                    <h2>Sign in to CricZone</h2>
                    <p>Use your Google account or email to track live matches and favorites</p>
                </div>

                {currentUser && (
                    <div className="auth-info-message" style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                        <span>Signed in as <strong>{currentUser.email || currentUser.displayName}</strong></span>
                        <div style={{ display: 'flex', justifyContent: 'center', gap: '10px', flexWrap: 'wrap' }}>
                            <button type="button" className="forgot-password-btn" onClick={() => navigate('/home')}>
                                Continue to Live Scores
                            </button>
                            <button
                                type="button"
                                className="forgot-password-btn"
                                style={{ color: '#b91c1c' }}
                                onClick={() => signOut(auth)}
                            >
                                Sign out / Switch account
                            </button>
                        </div>
                    </div>
                )}

                {error && <div className="auth-error-message" role="alert">{error}</div>}
                {infoMsg && <div className="auth-info-message" role="status">{infoMsg}</div>}

                <button
                    type="button"
                    className="google-auth-btn"
                    onClick={handleGoogleLogin}
                    disabled={googleLoading || loading}
                >
                    <svg className="google-icon" viewBox="0 0 24 24" aria-hidden="true">
                        <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"/>
                        <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"/>
                        <path fill="#FBBC05" d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"/>
                        <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"/>
                    </svg>
                    {googleLoading ? 'Connecting to Google...' : 'Continue with Google'}
                </button>

                <div className="auth-divider">
                    <span>OR</span>
                </div>

                <form className="auth-form" onSubmit={handleLogin}>
                    <div className="input-group">
                        <label htmlFor="login-email">Email Address</label>
                        <input
                            id="login-email"
                            name="email"
                            type="email"
                            autoComplete="email"
                            placeholder="email@example.com"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            required
                        />
                    </div>

                    <div className="input-group">
                        <label htmlFor="login-password">Password</label>
                        <input
                            id="login-password"
                            name="password"
                            type="password"
                            autoComplete="current-password"
                            placeholder="Enter your password"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            required
                        />
                        <div className="forgot-password">
                            <button type="button" className="forgot-password-btn" onClick={handleForgotPassword}>
                                Forgot Password?
                            </button>
                        </div>
                    </div>

                    <button type="submit" className="auth-submit-btn" disabled={loading || googleLoading}>
                        {loading ? 'Signing In...' : 'Sign In'}
                    </button>
                </form>

                {!currentUser && (
                    <div className="guest-access-box">
                        <button
                            type="button"
                            className="guest-access-btn"
                            disabled={guestExpired}
                            onClick={() => {
                                setError('');
                                const allowed = startGuestSession();
                                if (allowed) {
                                    navigate('/home');
                                } else {
                                    setError('Your 1-minute guest preview has already ended. Please sign in or create an account.');
                                }
                            }}
                        >
                            {guestExpired ? 'Guest preview ended' : 'Continue as Guest (1-min preview)'}
                        </button>
                        <p className="guest-access-hint">
                            Guests can view live scores, schedules, and news. Favorites require an account.
                        </p>
                    </div>
                )}

                <div className="auth-footer">
                    <p>New to CricZone? <Link to="/signup">Create new account</Link></p>
                </div>
            </div>
        </div>
    );
}
