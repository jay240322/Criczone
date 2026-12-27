import React, { useEffect, useState } from 'react';
import { useParams, useLocation, Link } from 'react-router-dom';

import { getTeamSchedule, getTeamResults, getTeamNews, getHybridNews, getTeamPlayers, getImageUrl } from '../api/cricapi';
import { getNewsImage } from '../utils/images';
import { getTeamFlagUrl, getTeamInitials } from '../utils/teamFlags';
import BackButton from '../components/BackButton';
import Loader from '../components/Loader';
import './Css/teams.css'; // Reusing teams css for base styles, might need specific ones

export default function TeamDetail() {
    const { id } = useParams();
    const location = useLocation();
    const [activeTab, setActiveTab] = useState('schedule');
    const [tabData, setTabData] = useState(null);
    const [loading, setLoading] = useState(false);
    const [searchTerm, setSearchTerm] = useState('');

    // Quick access to basic team info passed from previous page
    const teamInfo = location.state?.team || { teamName: 'Team Details', imageId: null };
    const teamLookupKey = (teamInfo.teamName && teamInfo.teamName !== 'Team Details') ? teamInfo.teamName : id;

    useEffect(() => {
        setSearchTerm(''); // Reset search on tab change
        const fetchData = async () => {
            setLoading(true);
            setTabData(null);
            try {
                let response;

                switch (activeTab) {
                    case 'schedule':
                        response = await getTeamSchedule(teamLookupKey);
                        break;
                    case 'results':
                        response = await getTeamResults(teamLookupKey);
                        break;
                    case 'news':
                        response = await getTeamNews(teamLookupKey);
                        {
                            const wantsWomen = /\bwomen\b/i.test(teamLookupKey);
                            const womenPattern = /\b(women|women's|womens|wpl|wbbl)\b/i;
                            const rawList = (response?.data?.storyList || []).filter((item) => {
                                if (!item?.story) return false;
                                const text = `${item.story.hline || ''} ${item.story.headline || ''} ${item.story.intro || ''}`;
                                return wantsWomen ? womenPattern.test(text) : !womenPattern.test(text);
                            });

                            const merged = [...rawList];
                            if (merged.length < 9) {
                                const fallbackResp = await getHybridNews().catch(() => null);
                                const existingIds = new Set(merged.map((i) => String(i.story?.id || i.story?.hline || '')));
                                (fallbackResp?.data?.storyList || []).forEach((item) => {
                                    const s = item?.story;
                                    if (!s) return;
                                    const key = String(s.id || s.hline || '');
                                    if (existingIds.has(key)) return;
                                    existingIds.add(key);
                                    merged.push({ story: s });
                                });
                            }

                            merged.sort((a, b) => (Number(b.story?.pubTime) || 0) - (Number(a.story?.pubTime) || 0));
                            response = {
                                ...response,
                                data: { ...(response?.data || {}), storyList: merged.slice(0, Math.max(9, merged.length)) }
                            };
                        }
                        break;
                    case 'players':
                        response = await getTeamPlayers(teamLookupKey);
                        break;
                    default:
                        break;
                }
                console.log(`Team ${activeTab} data:`, response?.data);
                setTabData(response?.data);
            } catch (error) {
                console.error(`Error fetching team ${activeTab}:`, error);
            } finally {
                setLoading(false);
            }
        };

        if (id) {
            fetchData();
        }
    }, [id, teamLookupKey, activeTab]);



    const renderContent = () => {
        if (loading) return <Loader message="Loading Team Details..." />;
        if (!tabData) return <div className="no-data">No data available.</div>;

        switch (activeTab) {
            case 'schedule':
            case 'results':
                // Check for teamMatchesData structure
                let matchesToRender = [];
                if (tabData.teamMatchesData) {
                    matchesToRender = tabData.teamMatchesData;
                } else if (tabData.matchScheduleMap) {
                    matchesToRender = tabData.matchScheduleMap;
                }

                if (matchesToRender.length === 0) return <div>No matches found.</div>;

                return (
                    <div className="schedule-list">
                        {matchesToRender.map((group, idx) => {
                            // Handle nested objects: matchDetailsMap, scheduleAdWrapper, or direct list
                            let matchList = [];
                            let dateStr = "Date Unknown";

                            if (group.matchDetailsMap) {
                                dateStr = group.matchDetailsMap.key;
                                matchList = group.matchDetailsMap.match;
                            } else if (group.scheduleAdWrapper) {
                                dateStr = group.scheduleAdWrapper.date;
                                matchList = group.scheduleAdWrapper.matchScheduleList;
                            }

                            if (!matchList || matchList.length === 0) return null;

                            return (
                                <div key={idx} className="schedule-group">
                                    <div className="group-date">{dateStr}</div>
                                    {matchList.map((item, mIdx) => {
                                        // Item might be wrapper with matchInfo or direct
                                        const match = item.matchInfo || item;
                                        if (!match) return null;

                                        const cardContent = (
                                            <div className="match-info-left">
                                                <div className="series-name">{match.seriesName}</div>
                                                <div className="match-title">
                                                    {match.team1?.teamName} {match.team1?.score ? `(${match.team1.score})` : ''} vs {match.team2?.teamName} {match.team2?.score ? `(${match.team2.score})` : ''}
                                                </div>
                                                <div className="match-status" style={{ color: match.state === 'Complete' ? '#15803d' : '#b45309' }}>
                                                    {match.status || match.matchDesc}
                                                </div>
                                            </div>
                                        );

                                        return match.matchId ? (
                                            <Link
                                                key={match.matchId || mIdx}
                                                to={`/scorecard/${match.matchId}`}
                                                className="match-card"
                                                style={{ textDecoration: 'none', color: 'inherit', cursor: 'pointer' }}
                                            >
                                                {cardContent}
                                            </Link>
                                        ) : (
                                            <div key={mIdx} className="match-card">
                                                {cardContent}
                                            </div>
                                        );
                                    })}
                                </div>
                            );
                        })}
                    </div>
                );

            case 'news':
                const stories = tabData.storyList;
                if (!stories || stories.length === 0) return <div className="no-data">No news found for {teamLookupKey}.</div>;
                return (
                    <div className="news-grid">
                        {stories.map((item, idx) => {
                            const story = item.story;
                            if (!story) return null;
                            const rawImg = story.imageId || story.coverImage?.id;
                            const imgSrc = rawImg
                                ? (String(rawImg).startsWith('http') ? rawImg : getNewsImage(rawImg))
                                : null;
                            const pubDate = story.pubTime && !isNaN(Number(story.pubTime))
                                ? new Date(Number(story.pubTime)).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
                                : '';

                            return (
                                <Link to={`/news/${story.id}`} key={story.id || idx} className="news-card">
                                    {imgSrc && (
                                        <img
                                            src={imgSrc}
                                            alt={story.hline || story.headline}
                                            className="news-img"
                                            referrerPolicy="no-referrer"
                                            onError={(e) => { e.target.style.display = 'none'; }}
                                        />
                                    )}
                                    <div className="news-content">
                                        {pubDate && <span className="news-date-label">{pubDate}</span>}
                                        <h3>{story.hline || story.headline}</h3>
                                        {story.intro && <p>{story.intro}</p>}
                                    </div>
                                </Link>
                            );
                        })}
                    </div>
                );

            case 'players':
                const allPlayers = tabData.player || [];
                // Filter players based on search and validity
                const filteredPlayers = allPlayers.filter(p => {
                    if (!p.name || !p.id) return false;
                    return p.name.toLowerCase().includes(searchTerm.toLowerCase());
                });

                return (
                    <div>
                        <input
                            type="text"
                            placeholder="Search players..."
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                            style={{
                                width: '100%',
                                padding: '1rem',
                                marginBottom: '2rem',
                                borderRadius: '8px',
                                border: '1px solid #ddd',
                                fontSize: '1rem'
                            }}
                        />
                        {filteredPlayers.length === 0 ? <p>No players found.</p> : (
                            <div className="teams-grid">
                                {filteredPlayers.map((p, pIdx) => (
                                    <Link to={`/players/${p.id}?name=${encodeURIComponent(p.name)}`} key={`${p.id}-${pIdx}`} className="team-card player-card">
                                        {p.imageId ? (
                                            <img
                                                src={getImageUrl(p.imageId)}
                                                alt={p.name}
                                                className="team-flag"
                                                style={{ objectFit: 'cover', objectPosition: 'top' }}
                                                referrerPolicy="no-referrer"
                                                onError={(e) => {
                                                    e.target.onerror = null;
                                                    const initials = (p.name || 'PL').split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase();
                                                    e.target.src = `https://placehold.co/120x120/1e293b/ffffff?text=${encodeURIComponent(initials)}`;
                                                }}
                                            />
                                        ) : (
                                            <div className="team-flag placeholder" style={{ background: '#1e293b', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: '1.1rem' }}>
                                                {(p.name || 'PL').split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase()}
                                            </div>
                                        )}
                                        <h3>{p.name}</h3>
                                        <div className="team-short-name">{p.role || 'Player'}</div>
                                    </Link>
                                ))}
                            </div>
                        )}
                    </div>
                );

            default:
                return <div>Select a tab</div>;
        }
    };

    return (
        <div className="teams-page-wrapper">
            <div className="teams-container">
                <BackButton />
                <div className="team-detail-header">
                    <img
                        src={getTeamFlagUrl(tabData?.team || teamInfo, teamInfo.teamName || teamLookupKey) || `https://placehold.co/105x70/1e293b/ffffff?text=${encodeURIComponent(getTeamInitials(teamLookupKey))}`}
                        alt={teamInfo.teamName}
                        className="team-detail-flag"
                        onError={(e) => { e.target.onerror = null; e.target.src = `https://placehold.co/105x70/1e293b/ffffff?text=${encodeURIComponent(getTeamInitials(teamLookupKey))}`; }}
                    />
                    <h1>{tabData?.team?.name || teamInfo.teamName}</h1>
                </div>

                <div className="schedule-tabs" role="tablist" aria-label="Team sections">
                    {['schedule', 'results', 'news', 'players'].map(tab => (
                        <button
                            key={tab}
                            type="button"
                            role="tab"
                            aria-selected={activeTab === tab}
                            className={`tab-btn ${activeTab === tab ? 'active' : ''}`}
                            onClick={() => setActiveTab(tab)}
                        >
                            {tab.charAt(0).toUpperCase() + tab.slice(1)}
                        </button>
                    ))}
                </div>

                <div className="team-content-area">
                    {renderContent()}
                </div>
            </div>
        </div>
    );
};