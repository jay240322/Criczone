import React, { useEffect, useState } from 'react';
import { getRankings, getImageUrl } from '../api/cricapi';
import { Link } from 'react-router-dom';
import BackButton from '../components/BackButton';
import Loader from '../components/Loader';
import './Css/Rankings.css';

export default function Rankings() {
    const [category, setCategory] = useState('batsmen');
    const [format, setFormat] = useState('test');
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);

    useEffect(() => {
        let active = true;
        const fetchRankings = async () => {
            setLoading(true);
            setError(null);
            try {
                const response = await getRankings(category, format);
                if (!active) return;
                if (response.data && Array.isArray(response.data.rank)) {
                    setData(response.data.rank);
                } else {
                    setData([]);
                }
            } catch (err) {
                console.error("Error fetching rankings:", err);
                if (active) setError("Failed to load rankings.");
            } finally {
                if (active) setLoading(false);
            }
        };

        fetchRankings();
        return () => {
            active = false;
        };
    }, [category, format]);

    return (
        <div className="rankings-page-wrapper">
            <BackButton />
            <div className="rankings-header">
                <h1>ICC Rankings</h1>
                <p>Top international players across Test, ODI, and T20 formats</p>
            </div>

            <div className="rankings-filters" role="group" aria-label="Ranking filters">
                <div className="filter-group" role="tablist" aria-label="Category">
                    {[
                        { key: 'batsmen', label: 'Batsmen' },
                        { key: 'bowlers', label: 'Bowlers' },
                        { key: 'allrounders', label: 'All-rounders' }
                    ].map((c) => (
                        <button
                            type="button"
                            role="tab"
                            aria-selected={category === c.key}
                            key={c.key}
                            className={`filter-btn ${category === c.key ? 'active' : ''}`}
                            onClick={() => setCategory(c.key)}
                        >
                            {c.label}
                        </button>
                    ))}
                </div>

                <div className="filter-group" role="tablist" aria-label="Format">
                    {['test', 'odi', 't20'].map((f) => (
                        <button
                            type="button"
                            role="tab"
                            aria-selected={format === f}
                            key={f}
                            className={`filter-btn ${format === f ? 'active' : ''}`}
                            onClick={() => setFormat(f)}
                        >
                            {f.toUpperCase()}
                        </button>
                    ))}
                </div>
            </div>

            {loading && <Loader message="Loading Rankings..." />}
            {!loading && error && <div className="rankings-error">{error}</div>}

            {!loading && !error && data && (
                <div className="rankings-table-container">
                    {data.length === 0 ? (
                        <p className="rankings-empty">No rankings available for this selection.</p>
                    ) : (
                        <table className="rankings-table">
                            <thead>
                                <tr>
                                    <th>Rank</th>
                                    <th>Player</th>
                                    <th>Country</th>
                                    <th className="rating-col-head">Rating</th>
                                </tr>
                            </thead>
                            <tbody>
                                {data.map((item, index) => {
                                    const initials = (item.name || 'PL')
                                        .split(' ')
                                        .map((w) => w[0])
                                        .join('')
                                        .slice(0, 2)
                                        .toUpperCase();
                                    const hasVerifiedPhoto =
                                        item.faceImageId &&
                                        String(item.faceImageId).trim().startsWith('http');

                                    return (
                                        <tr key={`${item.name}-${index}`} className="table-row">
                                            <td className={`rank-cell ${index < 3 ? 'top-rank' : ''}`}>
                                                #{item.rank}
                                            </td>
                                            <td className="player-cell">
                                                <Link
                                                    to={`/players/${encodeURIComponent(item.id || item.name)}?name=${encodeURIComponent(item.name)}`}
                                                    className="player-cell-link"
                                                >
                                                    {hasVerifiedPhoto ? (
                                                        <img
                                                            src={getImageUrl(item.faceImageId)}
                                                            alt={item.name}
                                                            width="44"
                                                            height="44"
                                                            className="player-img"
                                                            referrerPolicy="no-referrer"
                                                            onError={(e) => {
                                                                e.currentTarget.onerror = null;
                                                                e.currentTarget.src = `https://placehold.co/88x88/0f172a/ffffff?text=${encodeURIComponent(initials)}`;
                                                            }}
                                                        />
                                                    ) : (
                                                        <div className="player-img player-initials" aria-hidden="true">
                                                            {initials}
                                                        </div>
                                                    )}
                                                    <span className="player-name">{item.name}</span>
                                                </Link>
                                            </td>
                                            <td className="country-cell">{item.country}</td>
                                            <td className="rating-col">
                                                <span className="rating-cell">{item.rating}</span>
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    )}
                </div>
            )}
        </div>
    );
}
