import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { getPlayerStats, getImageUrl } from '../api/cricapi';
import BackButton from '../components/BackButton';
import Loader from '../components/Loader';
import FavoriteButton from '../components/FavoriteButton';
import { sanitizeHtml } from '../utils/sanitize';
import './Css/teams.css';

export default function PlayerDetail() {
    const { id } = useParams();
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);

    useEffect(() => {
        const fetchPlayer = async () => {
            try {
                setLoading(true);
                setError(null);
                const queryParams = new URLSearchParams(window.location.search);
                const passedName = queryParams.get('name') || '';
                const resp = await getPlayerStats(id, passedName);
                setData(resp.data);
            } catch (err) {
                console.error("Error fetching player:", err);
                setError(`Failed to load player details: ${err.message}`);
            } finally {
                setLoading(false);
            }
        };

        if (id) fetchPlayer();
    }, [id]);

    if (loading) return <Loader message="Loading Player Info..." />;
    if (error) {
        return (
            <div className="teams-page-wrapper">
                <div className="teams-container">
                    <BackButton />
                    <div className="no-data">{error}</div>
                </div>
            </div>
        );
    }
    if (!data) {
        return (
            <div className="teams-page-wrapper">
                <div className="teams-container">
                    <BackButton />
                    <div className="no-data">Player not found.</div>
                </div>
            </div>
        );
    }

    const pData = data.stats ? { ...data, ...data.stats } : data;

    let name = "Unknown Player";
    if (pData.appIndex && pData.appIndex.seoTitle) {
        name = pData.appIndex.seoTitle.split(" Profile")[0];
    }
    if (pData.name) name = pData.name;

    const imageId = pData.faceImageId || pData.imageId;
    const dob = pData.DoBFormat;
    const birthPlace = pData.birthPlace || '';
    const teams = pData.teamNameIds ? pData.teamNameIds.map(t => t.teamName).join(', ') : (pData.intlTeam || '');
    const role = pData.role || '';
    const batStyle = pData.bat || pData.battingStyle || '';
    const bowlStyle = pData.bowl || pData.bowlingStyle || '';

    const initials = name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase();

    return (
        <div className="teams-page-wrapper">
            <div className="teams-container">
                <BackButton />

                <div className="player-hero-card">
                    <div className="player-hero-actions">
                        <FavoriteButton
                            type="player"
                            itemId={id}
                            title={name}
                            imageUrl={imageId ? imageId.toString() : ""}
                        />
                    </div>

                    <div className="player-hero-main">
                        {imageId ? (
                            <img
                                src={getImageUrl(imageId)}
                                alt={name}
                                className="player-avatar-large"
                                referrerPolicy="no-referrer"
                                onError={(e) => {
                                    e.target.onerror = null;
                                    e.target.style.display = 'none';
                                }}
                            />
                        ) : (
                            <div className="player-avatar-fallback">{initials}</div>
                        )}

                        <div className="player-hero-meta">
                            {teams && <span className="player-team-pill">{teams}</span>}
                            <h1>{name}</h1>
                            <div className="player-facts-row">
                                {role && <span><strong>Role:</strong> {role}</span>}
                                {dob && <span><strong>Born:</strong> {dob}</span>}
                                {birthPlace && <span><strong>Birthplace:</strong> {birthPlace}</span>}
                                {batStyle && <span><strong>Batting:</strong> {batStyle}</span>}
                                {bowlStyle && <span><strong>Bowling:</strong> {bowlStyle}</span>}
                            </div>
                        </div>
                    </div>
                </div>

                <div className="player-info-card">
                    {pData.bio && (
                        <section className="player-section">
                            <h2>Biography</h2>
                            <div
                                className="player-bio-content"
                                dangerouslySetInnerHTML={{ __html: sanitizeHtml(pData.bio) }}
                            />
                        </section>
                    )}

                    {pData.rankings && (
                        <section className="player-section">
                            <h2>ICC Rankings</h2>
                            <div className="player-rankings-grid">
                                {Object.entries(pData.rankings).map(([format, ranks]) => (
                                    <div key={format} className="player-ranking-box">
                                        <strong style={{ textTransform: 'uppercase' }}>{format}</strong>
                                        <div className="player-ranking-values">
                                            {Object.entries(ranks).map(([k, v]) => (
                                                <span key={k}>
                                                    {k.replace('BestRank', '').replace('Rank', '')}: #{v}
                                                </span>
                                            ))}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </section>
                    )}

                    {pData.recentBatting && pData.recentBatting.rows?.length > 0 && (
                        <section className="player-section">
                            <h2>Batting Record</h2>
                            <div className="player-table-wrap">
                                <table className="player-table">
                                    <thead>
                                        <tr>
                                            {pData.recentBatting.headers.map(h => <th key={h}>{h}</th>)}
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {pData.recentBatting.rows.map((row, idx) => (
                                            <tr key={idx}>
                                                {row.values.map((v, i) => <td key={i}>{v}</td>)}
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </section>
                    )}

                    {pData.recentBowling && pData.recentBowling.rows?.length > 0 && (
                        <section className="player-section">
                            <h2>Bowling Record</h2>
                            <div className="player-table-wrap">
                                <table className="player-table">
                                    <thead>
                                        <tr>
                                            {pData.recentBowling.headers.map(h => <th key={h}>{h}</th>)}
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {pData.recentBowling.rows.map((row, idx) => (
                                            <tr key={idx}>
                                                {row.values.map((v, i) => <td key={i}>{v}</td>)}
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </section>
                    )}

                    {!pData.bio && !pData.recentBatting?.rows?.length && !pData.recentBowling?.rows?.length && (
                        <div className="no-data">Detailed career statistics are not available for this player yet.</div>
                    )}
                </div>
            </div>
        </div>
    );
}
