/* From Uiverse.io by rushik0507 - https://uiverse.io/rushik0507/cuddly-shrimp-58 */
/* MIT License, Copyright (c) barisdogansutcu (Barış Doğan Sütçü), rushik0507 (RUSHIK PATEL) */

import React from 'react';
import './Loader.css';

export default function Loader({ message = 'Loading...' }) {
    return (
        <div className="cz-uiverse-loader-wrap" role="status" aria-live="polite" aria-label={message}>
            <svg viewBox="25 25 50 50" className="cz-uiverse-loader-svg" aria-hidden="true">
                <circle cx="50" cy="50" r="20" className="cz-uiverse-loader-circle"></circle>
            </svg>
            {message && <p className="cz-uiverse-loader-text">{message}</p>}
        </div>
    );
}
