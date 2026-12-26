import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import './Css/home.css';
import { getHybridMatches, getAllLocalMatches, getHybridNews } from '../api/cricapi';
import { getNewsImage } from '../utils/images';
import { isMajorMatch, getTeamFlagUrl, getTeamInitials } from '../utils/teamFlags';
import Loader from '../components/Loader';
import SportScoreAttribution from '../components/SportScoreAttribution';
// import { getHybridNews } from '../api/cricapi';
export default function Home() {
    const [matches, setMatches] = useState([]);
    const [news, setNews] = useState([]);
    const [loading, setLoading] = useState(true);
    const [matchError, setMatchError] = useState(null);
    const [lastUpdated, setLastUpdated] = useState(null);
    const navigate = useNavigate();

    const loadHomeData = async (isBackground = false, isMountedRef = { current: true }) => {
        try {
            if (!isBackground) setMatchError(null);
            const [matchResp, resultsResp, localResp] = await Promise.all([
                getHybridMatches('all'),
                getHybridMatches('results').catch(() => ({ data: [] })),
                getAllLocalMatches('historical').catch(() => [])
            ]);
            if (!isMountedRef.current) return;
            let matchList = [];

            if (matchResp.source === 'external' && matchResp.data && matchResp.data.typeMatches) {
                matchResp.data.typeMatches.forEach(series => {
                    if (series.seriesMatches) {
                        series.seriesMatches.forEach(seriesMatch => {
                            if (seriesMatch.seriesAdWrapper) {
                                matchList.push(...(seriesMatch.seriesAdWrapper.matches || []));
                            } else if (seriesMatch.matches) {
                                matchList.push(...seriesMatch.matches);
                            }
                        });
                    }
                });
            } else if (Array.isArray(matchResp.data)) {
                matchList = [...matchResp.data];
            }

            if (Array.isArray(resultsResp?.data)) {
                matchList.push(...resultsResp.data);
            }
            if (Array.isArray(localResp)) {
                matchList.push(...localResp.slice(0, 15));
            }

            const uniqueMatchesMap = new Map();
            matchList.forEach(m => {
                const mInfo = m.json ? m : (m.matchInfo || m);
                const id = mInfo.matchId || mInfo.id || m._id;
                const t1Name = (mInfo.team1 && (mInfo.team1.shortName || mInfo.team1.teamSName || mInfo.team1.name || mInfo.team1.teamName)) || 'T1';
                const t2Name = (mInfo.team2 && (mInfo.team2.shortName || mInfo.team2.teamSName || mInfo.team2.name || mInfo.team2.teamName)) || 'T2';
                const teamsKey = [t1Name.toLowerCase(), t2Name.toLowerCase()].sort().join('-');
                const dedupeKey = id ? id.toString() : teamsKey;

                let alreadyExists = false;
                for (const existingMatch of uniqueMatchesMap.values()) {
                    const exInfo = existingMatch.json ? existingMatch : (existingMatch.matchInfo || existingMatch);
                    const exT1Name = (exInfo.team1 && (exInfo.team1.shortName || exInfo.team1.teamSName || exInfo.team1.name || exInfo.team1.teamName)) || 'T1';
                    const exT2Name = (exInfo.team2 && (exInfo.team2.shortName || exInfo.team2.teamSName || exInfo.team2.name || exInfo.team2.teamName)) || 'T2';
                    const exTeamsKey = [exT1Name.toLowerCase(), exT2Name.toLowerCase()].sort().join('-');
                    if (exTeamsKey === teamsKey && teamsKey !== 't1-t2') {
                        alreadyExists = true;
                        break;
                    }
                }

                if (!alreadyExists) {
                    uniqueMatchesMap.set(dedupeKey, m);
                }
            });
            matchList = Array.from(uniqueMatchesMap.values());

            // Show only major leagues & major international matches on Home
            const majorOnly = matchList.filter(isMajorMatch);
            if (majorOnly.length > 0) {
                matchList = majorOnly;
            }

            matchList.sort((a, b) => {
                const isLive = (m) => (m.sportscoreStatus === 'live') || (m.state || '').toLowerCase().includes('progress');
                const hasRealScore = (m) => {
                    const s1 = m.team1?.score || '';
                    const s2 = m.team2?.score || '';
                    return (s1 && s1 !== '-' && s1 !== 'Yet to bat') || (s2 && s2 !== '-' && s2 !== 'Yet to bat');
                };

                const liveA = isLive(a);
                const liveB = isLive(b);
                if (liveA && !liveB) return -1;
                if (!liveA && liveB) return 1;

                const scoredA = hasRealScore(a);
                const scoredB = hasRealScore(b);
                if (scoredA && !scoredB) return -1;
                if (!scoredA && scoredB) return 1;

                const getTeams = (m) => {
                    const mInfo = m.json ? m : (m.matchInfo || m);
                    const t1Name = (mInfo.team1 && (mInfo.team1.shortName || mInfo.team1.teamSName || mInfo.team1.name || mInfo.team1.teamName)) || '';
                    const t2Name = (mInfo.team2 && (mInfo.team2.shortName || mInfo.team2.teamSName || mInfo.team2.name || mInfo.team2.teamName)) || '';
                    return { t1Name: t1Name.toLowerCase(), t2Name: t2Name.toLowerCase() };
                };

                const aTeams = getTeams(a);
                const bTeams = getTeams(b);

                const isAInd = aTeams.t1Name === 'india' || aTeams.t2Name === 'india' || aTeams.t1Name === 'ind' || aTeams.t2Name === 'ind';
                const isBInd = bTeams.t1Name === 'india' || bTeams.t2Name === 'india' || bTeams.t1Name === 'ind' || bTeams.t2Name === 'ind';

                if (isAInd && !isBInd) return -1;
                if (!isAInd && isBInd) return 1;
                return 0;
            });

            setMatches(matchList);
            setLastUpdated(new Date());

            if (matchResp.error && matchList.length === 0) {
                setMatchError('Unable to load live scores right now.');
            } else {
                setMatchError(null);
            }

            if (!isBackground || news.length === 0) {
                const newsResp = await getHybridNews();
                const stories = (newsResp.data.storyList || [])
                    .map(item => item.story)
                    .filter(story => story)
                    .slice(0, 4);
                if (isMountedRef.current) setNews(stories);
            }
        } catch (err) {
            console.error("Failed to fetch data", err);
            if (isMountedRef.current && !isBackground) setMatchError('Failed to load live scores.');
        } finally {
            if (isMountedRef.current) {
                setLoading(false);
            }
        }
    };

    useEffect(() => {
        const isMountedRef = { current: true };
        loadHomeData(false, isMountedRef);

        const intervalId = setInterval(() => {
            loadHomeData(true, isMountedRef);
        }, 30000);

        return () => {
            isMountedRef.current = false;
            clearInterval(intervalId);
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    if (loading && !matches.length && !news.length) return <Loader message="Loading Criczone..." />;

    const displayMatches = matches;

    return (
        <>
            <div className="heading">
                <h2>Live &amp; Recent Scores</h2>
                {lastUpdated && (
                    <span className="heading-updated">
                        Auto-refreshes every 30s · Updated {lastUpdated.toLocaleTimeString()}
                    </span>
                )}
            </div>

            <div className="livescore-wrapper">
                {displayMatches.length > 0 ? (
                    displayMatches.map((match) => {
                        // Handle different data structures (Live API vs Historical/Search DB)
                        const isHistorical = !!match.json; // Flag for historical matches
                        const mInfo = isHistorical ? match : (match.matchInfo || match); // Historical uses flat doc, API uses nested matchInfo

                        // Extract basic details safely
                        const id = mInfo.matchId || mInfo.id;
                        const desc = mInfo.matchDesc || match.description || 'Match Details';
                        const series = mInfo.seriesName || (match.series ? match.series.name : 'Series');
                        const format = mInfo.matchFormat || match.format || 'CRICKET';
                        const status = mInfo.status || match.status || 'Status';

                        // Teams
                        const t1Name = (mInfo.team1 && (mInfo.team1.shortName || mInfo.team1.teamSName || mInfo.team1.name || mInfo.team1.teamName)) || 'T1';
                        const t2Name = (mInfo.team2 && (mInfo.team2.shortName || mInfo.team2.teamSName || mInfo.team2.name || mInfo.team2.teamName)) || 'T2';

                        const t1Score = match.matchScore?.team1Score?.inngs1
                            ? `${match.matchScore.team1Score.inngs1.runs}/${match.matchScore.team1Score.inngs1.wickets || 0}`
                            : match.team1?.runs ? `${match.team1.runs}/${match.team1.wickets || 0}` : (match.team1?.score || '');
                        const t2Score = match.matchScore?.team2Score?.inngs1
                            ? `${match.matchScore.team2Score.inngs1.runs}/${match.matchScore.team2Score.inngs1.wickets || 0}`
                            : match.team2?.runs ? `${match.team2.runs}/${match.team2.wickets || 0}` : (match.team2?.score || '');


                        const isLiveMatch = (mInfo.sportscoreStatus === 'live') || (mInfo.state || '').toLowerCase().includes('progress');

                        const t1Flag = getTeamFlagUrl(mInfo.team1, mInfo.team1?.name || t1Name);
                        const t2Flag = getTeamFlagUrl(mInfo.team2, mInfo.team2?.name || t2Name);

                        return (
                            <div key={id} className="scorecard vertical-card">
                                <div className="card-header">
                                    <span className="match-desc">
                                        {isLiveMatch && (
                                            <span className="live-indicator">● LIVE</span>
                                        )}
                                        {desc} · {series.split(' ').slice(0, 3).join(' ')}
                                    </span>
                                    <span className="format-badge">{format}</span>
                                </div>

                                <div className="card-body">
                                    {/* Team 1 Row */}
                                    <div className="team-row">
                                        <div className="team-info">
                                            {t1Flag ? (
                                                <img
                                                    src={t1Flag}
                                                    alt={t1Name}
                                                    width="28"
                                                    height="18"
                                                    className="team-flag-small"
                                                    referrerPolicy="no-referrer"
                                                    onError={(e) => { e.target.onerror = null; e.target.src = `https://placehold.co/48x32/1e293b/ffffff?text=${getTeamInitials(t1Name)}`; }}
                                                />
                                            ) : (
                                                <span className="team-flag-fallback">{getTeamInitials(t1Name)}</span>
                                            )}
                                            <span className="team-shortname">{t1Name}</span>
                                        </div>
                                        <div className="team-score-display">
                                            {t1Score || '-'}
                                        </div>
                                    </div>

                                    {/* Team 2 Row */}
                                    <div className="team-row">
                                        <div className="team-info">
                                            {t2Flag ? (
                                                <img
                                                    src={t2Flag}
                                                    alt={t2Name}
                                                    width="28"
                                                    height="18"
                                                    className="team-flag-small"
                                                    referrerPolicy="no-referrer"
                                                    onError={(e) => { e.target.onerror = null; e.target.src = `https://placehold.co/48x32/1e293b/ffffff?text=${getTeamInitials(t2Name)}`; }}
                                                />
                                            ) : (
                                                <span className="team-flag-fallback">{getTeamInitials(t2Name)}</span>
                                            )}
                                            <span className="team-shortname">{t2Name}</span>
                                        </div>
                                        <div className="team-score-display">
                                            {t2Score || '-'}
                                        </div>
                                    </div>

                                    <div className="match-status-highlight">
                                        {status}
                                    </div>
                                </div>

                                <div className="card-footer-bar">
                                    <button
                                        type="button"
                                        className="footer-link-btn"
                                        onClick={() => navigate(`/scorecard/${id}`)}
                                    >
                                        View Scorecard
                                    </button>
                                </div>
                            </div>
                        )
                    })
                ) : (
                    <div className="scorecard">{matchError || 'No live matches currently.'}</div>
                )}
            </div>
            <div style={{ padding: '0 5%' }}>
                <SportScoreAttribution />
            </div>

            <div className="heading">
                <h2>Hot topics</h2>
            </div>
            <div className="news-wrapper">
                {news.length > 0 ? (
                    news.map((story) => (
                        <div key={story.id} className="news-card vertical-news" onClick={() => navigate(`/news/${story.id}`)} style={{ cursor: 'pointer' }}>
                            <img
                                src={getNewsImage(story.imageId)}
                                alt={story.hline}
                                className="news-image"
                                referrerPolicy="no-referrer"
                                onError={(e) => {
                                    e.target.style.display = 'none';
                                }}
                            />
                            <div className="news-content">
                                <h3 className="news-headline">{story.hline}</h3>
                                <p className="news-intro">{story.intro}</p>
                                <span className="news-time">{new Date(parseInt(story.pubTime)).toLocaleDateString()}</span>
                            </div>
                        </div>
                    ))
                ) : (
                    <div className="empty-card">No news currently.</div>
                )}
            </div>
        </>
    );
}