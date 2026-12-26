import React from 'react';
import { useNavigate } from 'react-router-dom';
import './BackButton.css';

export default function BackButton() {
    const navigate = useNavigate();

    return (
        <div className="back-button-bar">
            <button
                type="button"
                className="back-button"
                onClick={() => navigate(-1)}
                aria-label="Go back"
            >
                <svg
                    className="back-icon"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                >
                    <path d="M19 12H5" />
                    <path d="M12 19l-7-7 7-7" />
                </svg>
                <span>Back</span>
            </button>
        </div>
    );
}
