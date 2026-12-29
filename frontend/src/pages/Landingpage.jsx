import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { getHybridMatches } from '../api/cricapi';
import { isMajorMatch, getTeamFlagUrl, getTeamInitials } from '../utils/teamFlags';
import { useGuestAccess } from '../context/GuestAccessContext';
import SportScoreAttribution from '../components/SportScoreAttribution';
import Loader from '../components/Loader';
import logo from '../assets/crickzone-logo.png';
import './Css/landingpage.css';

function extractMatches(resp) {
    let list = [];
    if (resp?.source === 'external' && resp?.data?.typeMatches) {
        resp.data.typeMatches.forEach((series) => {
            (series.seriesMatches || []).forEach((sm) => {
                if (sm.seriesAdWrapper?.matches) list.push(...sm.seriesAdWrapper.matches);
                else if (sm.matches) list.push(...sm.matches);
            });
        });
    } else if (Array.isArray(resp?.data)) {
        list = [...resp.data];
    }

    const major = list.filter(isMajorMatch);
    const pool = major.length > 0 ? major : list;
    return pool.slice(0, 3);
}

export default function LandingPage() {
    const navigate = useNavigate();
    const { currentUser, authReady, guestExpired, startGuestSession } = useGuestAccess();
    const [previewMatches, setPreviewMatches] = useState([]);
    const [previewLoading, setPreviewLoading] = useState(true);
    const [previewError, setPreviewError] = useState(false);

    useEffect(() => {
        if (authReady && currentUser) {
            navigate('/home', { replace: true });
        }
    }, [authReady, currentUser, navigate]);

    useEffect(() => {
        let active = true;
        getHybridMatches('all')
            .then((resp) => {
                if (!active) return;
                setPreviewMatches(extractMatches(resp));
                setPreviewError(false);
            })
            .catch(() => {
                if (active) setPreviewError(true);
            })
            .finally(() => {
                if (active) setPreviewLoading(false);
            });
        return () => {
            active = false;
        };
    }, []);

    const handleGuestEntry = () => {
        if (currentUser) {
            navigate('/home');
            return;
        }
        const allowed = startGuestSession();
        if (allowed) {
            navigate('/home');
        } else {
            navigate('/login');
        }
    };

    if (!authReady || currentUser) {
        return <Loader message="Loading CricZone..." />;
    }

    return (
        <div className="landing-shell">
            <header className="landing-topbar">
                <Link to={currentUser ? '/home' : '/'} className="landing-brand">
                    <img src={logo} alt="CricZone" width="132" height="44" fetchPriority="high" />
                </Link>
                <nav className="landing-nav" aria-label="Primary">
                    <Link to="/livescore" className="landing-nav-hide-mobile">Live Scores</Link>
                    <Link to="/schedule" className="landing-nav-hide-mobile">Schedule</Link>
                    <Link to="/news" className="landing-nav-hide-mobile">News</Link>
                    <Link to="/rankings" className="landing-nav-hide-mobile">Rankings</Link>
                    {currentUser ? (
                        <Link to="/home" className="landing-nav-cta">Open App</Link>
                    ) : (
                        <>
                            <Link to="/login" className="landing-signin">Sign in</Link>
                            <Link to="/signup" className="landing-nav-cta landing-nav-hide-mobile">Create account</Link>
                        </>
                    )}
                </nav>
            </header>

            <main className="landing-main">
                <section className="landing-hero">
                    <div className="hero-copy">
                        <h1>Follow live cricket scores, schedules, and every scorecard.</h1>
                        <p className="landing-lead">
                            Track international and league fixtures with live scores,
                            searchable match scorecards, cricket news, and ICC rankings in one fast scoreboard.
                        </p>
                        <div className="landing-actions">
                            {currentUser ? (
                                <button
                                    type="button"
                                    className="landing-cta-primary"
                                    onClick={() => navigate('/home')}
                                >
                                    Open Live Scores
                                </button>
                            ) : (
                                <>
                                    <Link to="/signup" className="landing-cta-primary">
                                        Create Free Account
                                    </Link>
                                    <button
                                        type="button"
                                        className="landing-cta-secondary"
                                        onClick={handleGuestEntry}
                                    >
                                        {guestExpired ? 'Sign in to Continue' : 'Continue as Guest (1 min)'}
                                    </button>
                                </>
                            )}
                        </div>
                        {!currentUser && (
                            <p className="hero-auth-note">
                                Already have an account? <Link to="/login">Sign in</Link>
                            </p>
                        )}
                    </div>

                    <aside className="hero-board" aria-label="Live match preview">
                        <div className="hero-board-header">
                            <h2>Match Board</h2>
                            <Link to="/livescore">All matches</Link>
                        </div>

                        {previewLoading ? (
                            <p className="hero-board-state">Loading latest fixtures...</p>
                        ) : previewError ? (
                            <p className="hero-board-state">
                                Live board is temporarily unavailable. Open Live Scores to retry.
                            </p>
                        ) : previewMatches.length === 0 ? (
                            <p className="hero-board-state">
                                No active matches returned right now. Check Schedule for upcoming series.
                            </p>
                        ) : (
                            <ul className="hero-match-list">
                                {previewMatches.map((match, idx) => {
                                    const info = match.json ? match : (match.matchInfo || match);
                                    const id = info.matchId || info.id || idx;
                                    const t1 = info.team1 || {};
                                    const t2 = info.team2 || {};
                                    const t1Name = t1.shortName || t1.teamSName || t1.name || t1.teamName || 'Team 1';
                                    const t2Name = t2.shortName || t2.teamSName || t2.name || t2.teamName || 'Team 2';
                                    const t1Flag = getTeamFlagUrl(t1, t1.name || t1Name);
                                    const t2Flag = getTeamFlagUrl(t2, t2.name || t2Name);
                                    const t1Score = match.matchScore?.team1Score?.inngs1
                                        ? `${match.matchScore.team1Score.inngs1.runs}/${match.matchScore.team1Score.inngs1.wickets || 0}`
                                        : t1.runs ? `${t1.runs}/${t1.wickets || 0}` : (t1.score || '-');
                                    const t2Score = match.matchScore?.team2Score?.inngs1
                                        ? `${match.matchScore.team2Score.inngs1.runs}/${match.matchScore.team2Score.inngs1.wickets || 0}`
                                        : t2.runs ? `${t2.runs}/${t2.wickets || 0}` : (t2.score || '-');
                                    const isLive = info.sportscoreStatus === 'live' || (info.state || '').toLowerCase().includes('progress');
                                    const status = info.status || match.status || 'Scheduled';

                                    return (
                                        <li key={id} className="hero-match-item">
                                            <Link to={`/scorecard/${id}`} className="hero-match-link">
                                                <div className="hero-match-meta">
                                                    <span>{info.matchFormat || match.format || 'MATCH'}</span>
                                                    {isLive && <span className="hero-live-label">LIVE</span>}
                                                </div>
                                                <div className="hero-team-line">
                                                    <span className="hero-team-name">
                                                        {t1Flag ? (
                                                            <img src={t1Flag} alt={t1Name} width="24" height="16" referrerPolicy="no-referrer" />
                                                        ) : (
                                                            <span className="hero-team-code">{getTeamInitials(t1Name)}</span>
                                                        )}
                                                        {t1Name}
                                                    </span>
                                                    <span className="hero-team-score">{t1Score}</span>
                                                </div>
                                                <div className="hero-team-line">
                                                    <span className="hero-team-name">
                                                        {t2Flag ? (
                                                            <img src={t2Flag} alt={t2Name} width="24" height="16" referrerPolicy="no-referrer" />
                                                        ) : (
                                                            <span className="hero-team-code">{getTeamInitials(t2Name)}</span>
                                                        )}
                                                        {t2Name}
                                                    </span>
                                                    <span className="hero-team-score">{t2Score}</span>
                                                </div>
                                                <p className="hero-match-status">{status}</p>
                                            </Link>
                                        </li>
                                    );
                                })}
                            </ul>
                        )}
                    </aside>
                </section>

                <section className="landing-highlights" aria-label="Platform capabilities">
                    <div className="highlight-row">
                        <h2>Live Scoreboard</h2>
                        <p>Follow live scores with team totals, overs, match format, and status across international and domestic leagues.</p>
                    </div>
                    <div className="highlight-row">
                        <h2>Searchable Archives &amp; News</h2>
                        <p>Browse full series schedules, team rosters, ICC format rankings, curated cricket stories, and past scorecards in one place.</p>
                    </div>
                    <div className="highlight-row">
                        <h2>Personal Favorites</h2>
                        <p>Save your favorite players, match scorecards, and cricket videos to your account dashboard for quick access across devices.</p>
                    </div>
                </section>

                <section className="landing-steps" aria-label="How CricZone works">
                    <h2>Get started in under a minute</h2>
                    <div className="steps-grid">
                        <div className="step-item">
                            <span className="step-num">01</span>
                            <h3>Pick a match or team</h3>
                            <p>Open Live Scores, search historical fixtures, or jump straight to your favorite international team.</p>
                        </div>
                        <div className="step-item">
                            <span className="step-num">02</span>
                            <h3>Check full scorecards &amp; stats</h3>
                            <p>Inspect innings totals, overs, results, over-by-over summaries, player bios, and ICC rankings.</p>
                        </div>
                        <div className="step-item">
                            <span className="step-num">03</span>
                            <h3>Save what matters</h3>
                            <p>Sign in with Google or email to keep favorite players, matches, and videos synced in your dashboard.</p>
                        </div>
                    </div>
                </section>

                <section className="landing-access" aria-label="Guest preview versus account access">
                    <div className="access-column">
                        <h3>Guest Preview</h3>
                        <p className="access-sub">Quick look with a 1-minute timer</p>
                        <ul>
                            <li>View live scores, schedules, news, and rankings</li>
                            <li>Open match scorecards and player profiles</li>
                            <li>Cannot save favorites or edit a profile</li>
                            <li>Prompts to sign in after 1 minute</li>
                        </ul>
                        <button
                            type="button"
                            className="landing-cta-secondary access-btn"
                            onClick={handleGuestEntry}
                        >
                            {guestExpired ? 'Preview Ended, Sign in' : 'Try as Guest'}
                        </button>
                    </div>

                    <div className="access-column access-column-primary">
                        <h3>Free CricZone Account</h3>
                        <p className="access-sub">Unlimited access with Google or email</p>
                        <ul>
                            <li>Unlimited browsing with no preview timer</li>
                            <li>Save favorite players, videos, and matches</li>
                            <li>Sync display name and preferences across devices</li>
                            <li>Password reset and easy account switching</li>
                        </ul>
                        <Link to="/signup" className="landing-cta-primary access-btn">
                            Create Free Account
                        </Link>
                    </div>
                </section>
                <section className="landing-faq" aria-label="Frequently asked questions">
                    <h2>Frequently Asked Questions</h2>
                    <div className="faq-list">
                        <details className="faq-item">
                            <summary>What can I see in Guest Preview before creating an account?</summary>
                            <p>
                                Guests get a 1-minute preview to browse live scores, schedules, rankings, news, and match scorecards.
                                Saving favorites and editing a profile require a free CricZone account.
                            </p>
                        </details>
                        <details className="faq-item">
                            <summary>How do I save favorite players, matches, and videos?</summary>
                            <p>
                                Sign in with Google or email, open any player profile, video, or match scorecard, and select Add to favourite.
                                Your saved items appear inside your dashboard across devices.
                            </p>
                        </details>
                        <details className="faq-item">
                            <summary>Do past matches include full scores and results?</summary>
                            <p>
                                Completed matches display recorded innings totals, overs, match results, and over-by-over run breakdowns.
                                Full player-by-player batting and bowling tables appear whenever available in the live or archive data feed.
                            </p>
                        </details>
                        <details className="faq-item">
                            <summary>Where do live scores and fixtures come from?</summary>
                            <p>
                                Live scores and fixtures are powered by SportScore, alongside CricZone&apos;s match archive and news feeds.
                            </p>
                        </details>
                    </div>
                </section>
            </main>

            <footer className="landing-footer">
                <div className="footer-grid">
                    <div className="footer-brand-col">
                        <Link to="/" className="footer-brand-link">
                            <img src={logo} alt="CricZone" width="132" height="36" className="footer-logo-img" />
                        </Link>
                        <p>Live cricket scores, match schedules, scorecards, rankings, and cricket news.</p>
                        <p className="footer-copy">&copy; 2026 CricZone. All rights reserved.</p>
                    </div>
                    <div className="footer-nav-col">
                        <h3>Explore</h3>
                        <Link to="/livescore">Live Scores</Link>
                        <Link to="/schedule">Schedule</Link>
                        <Link to="/news">News</Link>
                        <Link to="/rankings">Rankings</Link>
                    </div>
                    <div className="footer-nav-col">
                        <h3>Account</h3>
                        <Link to="/login">Sign in</Link>
                        <Link to="/signup">Create account</Link>
                    </div>
                    <div className="footer-nav-col">
                        <h3>Founders</h3>
                        <a href="https://www.linkedin.com/in/jayp01" target="_blank" rel="noopener noreferrer">Jay</a>
                        <a href="https://www.linkedin.com/in/sumit-prajapati-68920635a" target="_blank" rel="noopener noreferrer">Sumit</a>
                        <a href="https://www.linkedin.com/in/shubham-chauhan-824b74303" target="_blank" rel="noopener noreferrer">Shubham</a>
                    </div>
                </div>
                <div className="footer-attribution">
                    <SportScoreAttribution />
                </div>
            </footer>
        </div>
    );
}
