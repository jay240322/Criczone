import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { getHybridMatches, getAllLocalMatches, searchSportScore } from '../api/cricapi';
import { isMajorMatch, getTeamFlagUrl, getTeamInitials } from '../utils/teamFlags';
import BackButton from '../components/BackButton';
import Loader from '../components/Loader';
import SportScoreAttribution from '../components/SportScoreAttribution';
import './Css/LiveScore.css';
import './Css/home.css'; // Inherit styling from Home

export default function LiveScore() {
    const [searchTerm, setSearchTerm] = useState('');
    const [activeTab, setActiveTab] = useState('all'); // 'all' | 'live' | 'upcoming' | 'results'
    const [formatFilter, setFormatFilter] = useState('all'); // 'all' | 'odi' | 't20' | 'test' | 'other'
    const [matches, setMatches] = useState([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);
    const [lastUpdated, setLastUpdated] = useState(null);
    const [headerText, setHeaderText] = useState('Live & Recent Matches');
    const navigate = useNavigate();

    const fetchMatches = useCallback(async (isBackground = false) => {
        if (!isBackground) {
            setLoading(true);
            setError(null);
        }
        try {
            const [matchResp, localResp] = await Promise.all([
                getHybridMatches(activeTab),
                activeTab === 'results'
                    ? getAllLocalMatches('historical')
                    : (activeTab === 'all' || activeTab === 'live' ? getAllLocalMatches() : Promise.resolve([]))
            ]);

            let liveMatches = [];
            const localMatches = Array.isArray(localResp) ? localResp : [];

            if (matchResp.source === 'external' && matchResp.data && matchResp.data.typeMatches) {
                matchResp.data.typeMatches.forEach(series => {
                    if (series.seriesMatches) {
                        series.seriesMatches.forEach(seriesMatch => {
                            if (seriesMatch.seriesAdWrapper) {
                                liveMatches.push(...(seriesMatch.seriesAdWrapper.matches || []));
                            } else if (seriesMatch.matches) {
                                liveMatches.push(...seriesMatch.matches);
                            }
                        });
                    }
                });
            } else if (Array.isArray(matchResp.data)) {
                liveMatches = matchResp.data;
            }

            if (matchResp.error && liveMatches.length === 0 && localMatches.length === 0) {
                setError('Unable to fetch scores right now. Please try again.');
            }

            const matchMap = new Map();
            liveMatches.forEach(m => {
                const id = m.matchInfo?.matchId || m.id || m.matchId;
                if (id) matchMap.set(String(id), m);
            });

            localMatches.forEach(m => {
                const id = m.matchId || m.id;
                if (id && !matchMap.has(String(id))) {
                    if (activeTab === 'results') {
                        const stateLower = (m.state || m.status || '').toLowerCase();
                        if (stateLower.includes('complete') || stateLower.includes('won') || stateLower.includes('finished') || m.source === 'historical') {
                            matchMap.set(String(id), m);
                        }
                    } else if (activeTab === 'live') {
                        const stateLower = (m.state || m.status || '').toLowerCase();
                        if (m.sportscoreStatus === 'live' || stateLower.includes('progress')) {
                            matchMap.set(String(id), m);
                        }
                    } else {
                        matchMap.set(String(id), m);
                    }
                }
            });

            const mergedListAll = Array.from(matchMap.values()).sort((a, b) => {
                const statusA = (a.matchInfo?.status || a.status || '').toLowerCase();
                const statusB = (b.matchInfo?.status || b.status || '').toLowerCase();
                const stateA = (a.state || '').toLowerCase();
                const stateB = (b.state || '').toLowerCase();

                const isLiveA = stateA.includes('progress') || statusA.includes('live') || statusA.includes('innings');
                const isLiveB = stateB.includes('progress') || statusB.includes('live') || statusB.includes('innings');

                if (isLiveA && !isLiveB) return -1;
                if (!isLiveA && isLiveB) return 1;

                const dateA = new Date(a.matchInfo?.startDate || a.startDate || 0);
                const dateB = new Date(b.matchInfo?.startDate || b.startDate || 0);
                return activeTab === 'upcoming' ? dateA - dateB : dateB - dateA;
            });

            // Filter to major leagues & major international fixtures when available
            const majorFiltered = mergedListAll.filter(isMajorMatch);
            const mergedList = majorFiltered.length > 0 ? majorFiltered : mergedListAll;

            setMatches(mergedList);
            setLastUpdated(new Date());
            const tabTitles = {
                all: 'Live & Recent Matches',
                live: 'Live Matches',
                upcoming: 'Upcoming Fixtures',
                results: 'Historical Results'
            };
            setHeaderText(mergedList.length > 0 ? (tabTitles[activeTab] || 'Live & Recent Matches') : 'No Matches Found');
        } catch (err) {
            console.error('Error syncing:', err);
            if (!isBackground) {
                setError('Failed to load matches. Please check your connection and try again.');
            }
        } finally {
            if (!isBackground) setLoading(false);
        }
    }, [activeTab]);

    // 1. Initial Load + Automatic 30s Score Refresh
    useEffect(() => {
        if (searchTerm.length > 0) return;

        fetchMatches(false);

        const intervalId = setInterval(() => {
            fetchMatches(true);
        }, 30000);

        return () => clearInterval(intervalId);
    }, [searchTerm, fetchMatches]);

    const [searchMeta, setSearchMeta] = useState({ teams: [], tournaments: [], players: [] });

    // 2. Search Logic (searches matches, teams, tournaments, and players via backend)
    useEffect(() => {
        if (searchTerm.length === 0) {
            setSearchMeta({ teams: [], tournaments: [], players: [] });
            return;
        }

        setMatches([]);
        setHeaderText("Search Results");

        if (searchTerm.length <= 1) return;

        const timer = setTimeout(async () => {
            setLoading(true);
            setError(null);
            try {
                const baseUrl = process.env.REACT_APP_BACKEND_URL || 'http://localhost:5000/api';
                const [dbRes, ssSearch] = await Promise.all([
                    fetch(`${baseUrl}/scores/search?query=${encodeURIComponent(searchTerm)}`).then(r => r.ok ? r.json() : []).catch(() => []),
                    searchSportScore(searchTerm).catch(() => ({ matches: [], teams: [], tournaments: [], players: [] }))
                ]);

                const combinedMap = new Map();
                (ssSearch.matches || []).forEach(m => {
                    if (m.matchId) combinedMap.set(String(m.matchId), m);
                });
                (Array.isArray(dbRes) ? dbRes : []).forEach(m => {
                    if (m.matchId && !combinedMap.has(String(m.matchId))) {
                        combinedMap.set(String(m.matchId), m);
                    }
                });

                setMatches(Array.from(combinedMap.values()));
                setSearchMeta({
                    teams: ssSearch.teams || [],
                    tournaments: ssSearch.tournaments || [],
                    players: ssSearch.players || []
                });
                setHeaderText(`Results for "${searchTerm}"`);
            } catch (err) {
                console.error("Search error:", err);
                setError("Search failed. Please try again.");
            } finally {
                setLoading(false);
            }
        }, 300);

        return () => clearTimeout(timer);
    }, [searchTerm]);

    const handleCardClick = (matchId) => {
        navigate(`/scorecard/${matchId}`);
    };

    return (
        <div className="live-score-page">
            <BackButton />
            <div className="live-score-header">
                <h1>{headerText}</h1>
                <p className="live-score-subtitle">
                    Catch real-time scores from around the globe. Can't find it? Search our archive of 21,000+ matches.
                </p>
                <div className="search-container" style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                    <input
                        id="livescore-search"
                        name="search"
                        type="text"
                        aria-label="Search matches by team, series, or venue"
                        placeholder="Search team (e.g. 'India'), series or venue..."
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        className="live-search-input"
                    />
                    {searchTerm && (
                        <button
                            type="button"
                            onClick={() => setSearchTerm('')}
                            className="filter-pill"
                            style={{ flexShrink: 0 }}
                        >
                            Clear
                        </button>
                    )}
                </div>
                {!searchTerm && (
                    <div className="livescore-filters">
                        {[
                            { key: 'all', label: 'All' },
                            { key: 'live', label: 'Live' },
                            { key: 'upcoming', label: 'Upcoming' },
                            { key: 'results', label: 'Results' }
                        ].map(tab => (
                            <button
                                key={tab.key}
                                type="button"
                                onClick={() => setActiveTab(tab.key)}
                                className={`filter-pill ${activeTab === tab.key ? 'active' : ''}`}
                            >
                                {tab.label}
                            </button>
                        ))}
                        <select
                            aria-label="Filter by match format"
                            value={formatFilter}
                            onChange={(e) => setFormatFilter(e.target.value)}
                            className="filter-select"
                        >
                            <option value="all">All Formats</option>
                            <option value="odi">ODI</option>
                            <option value="t20">T20 / T20I</option>
                            <option value="test">Test</option>
                            <option value="other">Other</option>
                        </select>
                        <button
                            type="button"
                            onClick={() => fetchMatches(false)}
                            className="filter-pill"
                            disabled={loading}
                        >
                            {loading ? 'Refreshing...' : 'Refresh'}
                        </button>
                    </div>
                )}
                {lastUpdated && !searchTerm && (
                    <p style={{ fontSize: '0.8rem', color: '#64748b', marginTop: '0.5rem' }}>
                        Auto-refreshes every 30s • Last updated {lastUpdated.toLocaleTimeString()}
                    </p>
                )}
            </div>

            {/* Container: Vertical List by default */}
            <div
                className={searchTerm ? "matches-grid" : "matches-vertical-list"}
            >
                {/* DEBUG: Remove in production */}
                {/* <div style={{position: 'absolute', top: 0, left: 0, background: 'red', color: 'white'}}>Matches: {matches.length}</div> */}

                {searchTerm && (searchMeta.teams.length > 0 || searchMeta.tournaments.length > 0 || searchMeta.players.length > 0) && (
                    <div style={{ maxWidth: '1000px', margin: '0 auto 20px auto', padding: '0 5%', display: 'flex', flexWrap: 'wrap', gap: '8px', justifyContent: 'center' }}>
                        {searchMeta.teams.map(t => (
                            <button
                                key={`team-${t.slug}`}
                                type="button"
                                onClick={() => navigate(`/teams/${encodeURIComponent(t.slug)}`, { state: { team: { teamName: t.name } } })}
                                style={{ padding: '6px 12px', borderRadius: '999px', border: '1px solid #cbd5e1', background: '#fff', cursor: 'pointer', fontSize: '0.85rem' }}
                            >
                                Team: {t.name}
                            </button>
                        ))}
                        {searchMeta.tournaments.map(tr => (
                            <span
                                key={`tourn-${tr.slug}`}
                                style={{ padding: '6px 12px', borderRadius: '999px', border: '1px solid #e2e8f0', background: '#f8fafc', fontSize: '0.85rem' }}
                            >
                                Tournament: {tr.name}
                            </span>
                        ))}
                        {searchMeta.players.map(pl => (
                            <button
                                key={`player-${pl.id}`}
                                type="button"
                                onClick={() => navigate(`/players/${pl.id}?name=${encodeURIComponent(pl.name)}`)}
                                style={{ padding: '6px 12px', borderRadius: '999px', border: '1px solid #cbd5e1', background: '#fff', cursor: 'pointer', fontSize: '0.85rem' }}
                            >
                                Player: {pl.name}
                            </button>
                        ))}
                    </div>
                )}

                {loading && <Loader message="Loading matches..." />}

                {!loading && error && matches.length === 0 && (
                    <div className="no-results" style={{ width: '100%', textAlign: 'center' }}>
                        <div className="empty-state">
                            <p>{error}</p>
                            <button
                                type="button"
                                onClick={() => fetchMatches(false)}
                                style={{ marginTop: '10px', padding: '8px 16px', borderRadius: '8px', border: '1px solid #cbd5e1', cursor: 'pointer' }}
                            >
                                Retry
                            </button>
                        </div>
                    </div>
                )}

                {!loading && !error && matches.length === 0 && (
                    <div className="no-results" style={{ width: '100%', textAlign: 'center' }}>
                        <div className="empty-state">
                            {searchTerm ? (
                                <>
                                    <p>No matches found for &ldquo;{searchTerm}&rdquo;.</p>
                                    <button type="button" className="filter-pill" onClick={() => setSearchTerm('')}>
                                        Clear Search
                                    </button>
                                </>
                            ) : activeTab === 'live' ? (
                                <>
                                    <p>No live matches in progress right now.</p>
                                    <button type="button" className="filter-pill" onClick={() => setActiveTab('all')}>
                                        View All Matches
                                    </button>
                                </>
                            ) : (
                                <>
                                    <p>No matches available right now.</p>
                                    <button type="button" className="filter-pill" onClick={() => fetchMatches(false)}>
                                        Refresh
                                    </button>
                                </>
                            )}
                        </div>
                    </div>
                )}

                {!loading && matches.filter(match => {
                    if (formatFilter === 'all') return true;
                    const fmt = (match.matchInfo?.matchFormat || match.matchFormat || match.format || '').toLowerCase();
                    if (formatFilter === 'odi') return fmt.includes('odi') || fmt.includes('one day');
                    if (formatFilter === 't20') return fmt.includes('t20') || fmt.includes('twenty20');
                    if (formatFilter === 'test') return fmt.includes('test');
                    return !fmt.includes('odi') && !fmt.includes('t20') && !fmt.includes('test');
                }).map(match => {
                    // Normalize data for the Home-style card
                    const mInfo = match.matchInfo || match;
                    const id = mInfo.matchId || mInfo.id || match._id;
                    const desc = mInfo.matchDesc || match.description || 'Match Details';
                    const series = mInfo.seriesName || (match.series ? match.series.name : 'Series');
                    const format = mInfo.matchFormat || match.format || 'CRICKET';
                    const status = mInfo.status || match.status || 'Status';

                    // Teams - Robust Logic for API Variations (teamSName vs shortName vs teamName vs name)
                    const t1Data = mInfo.team1 || {};
                    const t2Data = mInfo.team2 || {};

                    const t1Name = t1Data.teamSName || t1Data.shortName || t1Data.teamName || t1Data.name || 'Team 1';
                    const t2Name = t2Data.teamSName || t2Data.shortName || t2Data.teamName || t2Data.name || 'Team 2';
                    const t1Score = match.team1?.runs ? `${match.team1.runs}/${match.team1.wickets}` : (match.team1?.score || '');
                    const t2Score = match.team2?.runs ? `${match.team2.runs}/${match.team2.wickets}` : (match.team2?.score || '');

                    const t1Img = getTeamFlagUrl(mInfo.team1, t1Data.name || t1Data.teamName || t1Name);
                    const t2Img = getTeamFlagUrl(mInfo.team2, t2Data.name || t2Data.teamName || t2Name);

                    const isLiveMatch = (mInfo.sportscoreStatus === 'live') || (mInfo.state || '').toLowerCase().includes('progress');

                    return (
                        <div key={id} className="scorecard vertical-card" onClick={() => handleCardClick(id)} style={{ cursor: 'pointer', flexShrink: 0 }}>
                            <div className="card-header">
                                <span className="match-desc">
                                    {isLiveMatch && (
                                        <span style={{ color: '#dc2626', fontWeight: 700, marginRight: '6px' }}>● LIVE</span>
                                    )}
                                    {desc} • {series.length > 20 ? series.substring(0, 20) + '...' : series}
                                </span>
                                <span className="format-badge">{format}</span>
                            </div>

                            <div className="card-body">
                                {/* Team 1 */}
                                <div className="team-row">
                                    <div className="team-info">
                                        {t1Img ? (
                                            <img
                                                src={t1Img}
                                                alt={t1Name}
                                                className="team-flag-small"
                                                referrerPolicy="no-referrer"
                                                onError={(e) => { e.target.onerror = null; e.target.src = `https://placehold.co/48x32/1e293b/ffffff?text=${getTeamInitials(t1Name)}`; }}
                                            />
                                        ) : (
                                            <div style={{ width: 28, height: 18, background: '#1e293b', color: 'white', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '10px', fontWeight: 'bold', borderRadius: '3px' }}>
                                                {getTeamInitials(t1Name)}
                                            </div>
                                        )}
                                        <span className="team-shortname">{t1Name}</span>
                                    </div>
                                    <div className="team-score-display">{t1Score || '-'}</div>
                                </div>

                                {/* Team 2 */}
                                <div className="team-row">
                                    <div className="team-info">
                                        {t2Img ? (
                                            <img
                                                src={t2Img}
                                                alt={t2Name}
                                                width="28"
                                                height="18"
                                                className="team-flag-small"
                                                referrerPolicy="no-referrer"
                                                onError={(e) => { e.target.onerror = null; e.target.src = `https://placehold.co/48x32/1e293b/ffffff?text=${getTeamInitials(t2Name)}`; }}
                                            />
                                        ) : (
                                            <div style={{ width: 28, height: 18, background: '#1e293b', color: 'white', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '10px', fontWeight: 'bold', borderRadius: '3px' }}>
                                                {getTeamInitials(t2Name)}
                                            </div>
                                        )}
                                        <span className="team-shortname">{t2Name}</span>
                                    </div>
                                    <div className="team-score-display">{t2Score || '-'}</div>
                                </div>

                                <div className="match-status-highlight">
                                    {status}
                                </div>
                            </div>

                            <div className="card-footer-bar">
                                <button
                                    type="button"
                                    className="footer-link-btn"
                                    onClick={(e) => { e.stopPropagation(); handleCardClick(id); }}
                                >
                                    View Scorecard
                                </button>
                            </div>
                        </div>
                    );
                })}
            </div>
            <div style={{ maxWidth: '1000px', margin: '0 auto', padding: '0 5% 2rem 5%' }}>
                <SportScoreAttribution />
            </div>
        </div>
    );
}
