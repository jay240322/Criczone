import React, { useEffect } from 'react';
import { Link } from 'react-router-dom';
import './GuestExpiryModal.css';

export default function GuestExpiryModal({ open }) {
    useEffect(() => {
        if (!open) return;
        const previousOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';

        const preventEscape = (e) => {
            if (e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
            }
        };
        window.addEventListener('keydown', preventEscape, true);

        return () => {
            document.body.style.overflow = previousOverflow;
            window.removeEventListener('keydown', preventEscape, true);
        };
    }, [open]);

    if (!open) return null;

    return (
        <div
            className="guest-expiry-backdrop"
            role="dialog"
            aria-modal="true"
            aria-labelledby="guest-expiry-title"
            aria-describedby="guest-expiry-desc"
        >
            <div className="guest-expiry-card">
                <span className="guest-expiry-label">Preview Ended</span>
                <h2 id="guest-expiry-title">Create an account or sign in to continue</h2>
                <p id="guest-expiry-desc">
                    Your 1-minute guest preview has ended. Sign in or create a free CricZone account
                    to keep watching live scores, browse schedules and archives, and save your favorites.
                </p>
                <div className="guest-expiry-actions">
                    <Link to="/signup" className="guest-expiry-btn-primary">
                        Create Free Account
                    </Link>
                    <Link to="/login" className="guest-expiry-btn-secondary">
                        Sign in
                    </Link>
                </div>
                <p className="guest-expiry-note">
                    Accounts are free and let you sync favorite players, videos, and matches.
                </p>
            </div>
        </div>
    );
}
