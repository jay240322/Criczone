import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import './Css/landingpage.css';
import logo from '../assets/CricZone.png';

export default function LandingPage() {
    const navigate = useNavigate();

    return (
        <div className="landing-shell">
            <header className="landing-topbar">
                <Link to="/home" className="landing-brand">
                    <img src={logo} alt="CricZone" width="132" height="44" fetchPriority="high" />
                </Link>
                <nav className="landing-nav" aria-label="Primary">
                    <Link to="/livescore">Live Scores</Link>
                    <Link to="/schedule">Schedule</Link>
                    <Link to="/news">News</Link>
                    <Link to="/login" className="landing-signin">Sign in</Link>
                </nav>
            </header>

            <main className="landing-main">
                <section className="landing-hero">
                    <h1>Live cricket scores, match schedules, and ball-by-ball archives.</h1>
                    <p className="landing-lead">
                        Follow active international and domestic fixtures with 30-second score updates,
                        upcoming series calendars, and searchable match scorecards.
                    </p>
                    <div className="landing-actions">
                        <button
                            type="button"
                            className="landing-cta-primary"
                            onClick={() => navigate('/home')}
                        >
                            Open Live Scores
                        </button>
                        <Link to="/schedule" className="landing-cta-secondary">
                            Browse Schedule
                        </Link>
                    </div>
                </section>

                <section className="landing-summary" aria-label="Platform capabilities">
                    <div className="summary-item">
                        <h2>Live Scoreboard</h2>
                        <p>Active matches refresh every 30 seconds with team totals, overs, and match status.</p>
                    </div>
                    <div className="summary-item">
                        <h2>Match Archive</h2>
                        <p>Search past scorecards by team, format, year, or venue across international and league cricket.</p>
                    </div>
                    <div className="summary-item">
                        <h2>News &amp; Rankings</h2>
                        <p>Read cricket stories, follow team rosters, and check ICC format rankings in one place.</p>
                    </div>
                </section>
            </main>

            <footer className="landing-footer">
                <p>&copy; 2026 CricZone. Created by Jay, Sumit, and Shubham.</p>
                <div className="footer-links">
                    <Link to="/livescore">Live Scores</Link>
                    <Link to="/schedule">Schedule</Link>
                    <Link to="/news">News</Link>
                    <Link to="/rankings">Rankings</Link>
                </div>
            </footer>
        </div>
    );
}
