import React from 'react';

export default function SportScoreAttribution({ className = '' }) {
    return (
        <div
            className={`sportscore-attribution ${className}`}
            style={{
                fontSize: '0.82rem',
                color: '#64748b',
                textAlign: 'center',
                width: '100%',
                margin: '16px auto 8px',
                padding: '6px 0'
            }}
        >
            Live scores &amp; fixtures{' '}
            <a
                href="https://sportscore.com/"
                rel="noopener noreferrer"
                target="_blank"
                title="Sports data by SportScore"
                style={{ color: 'inherit', fontWeight: 600, textDecoration: 'underline' }}
            >
                Powered by SportScore
            </a>
        </div>
    );
}
