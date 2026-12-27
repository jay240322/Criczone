import React, { useState, useEffect } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { auth } from '../firebase';
import { getUserById } from '../api/cricapi';
import { onAuthStateChanged } from 'firebase/auth';
import { useGuestAccess } from '../context/GuestAccessContext';
import logo from '../assets/crickzone-logo.png';
import './Navbar.css';

function formatGuestTime(totalSeconds) {
  const safe = Math.max(0, totalSeconds);
  const mins = Math.floor(safe / 60);
  const secs = String(safe % 60).padStart(2, '0');
  return `${mins}:${secs}`;
}

export default function Navbar() {
  const [isMoreOpen, setIsMoreOpen] = useState(false);
  const [isTeamsOpen, setIsTeamsOpen] = useState(false);
  const [isScrolled, setIsScrolled] = useState(false);
  const [currentUser, setCurrentUser] = useState(null);
  const [photoURL, setPhotoURL] = useState('');
  const { isGuest, guestExpired, remainingSeconds } = useGuestAccess();
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 24);
    };

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setIsTeamsOpen(false);
        setIsMoreOpen(false);
      }
    };

    window.addEventListener('scroll', handleScroll);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('scroll', handleScroll);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setCurrentUser(user || null);
      if (user) {
        setPhotoURL(user.photoURL || '');
        try {
          const dbUser = await getUserById(user.uid);
          if (dbUser && dbUser.photoURL) {
            setPhotoURL(dbUser.photoURL);
          }
        } catch (err) {
          console.error("Failed to fetch user photo for navbar", err);
        }
      } else {
        setPhotoURL('');
      }
    });
    return () => unsubscribe();
  }, []);

  const toggleMore = () => setIsMoreOpen((prev) => !prev);
  const closeMore = () => setIsMoreOpen(false);

  return (
    <>
      <nav className={`navbar ${isScrolled ? 'scrolled' : ''}`} aria-label="Main navigation">
        <div className="navbar-left">
          <Link to="/home" className="navbar-logo-link" aria-label="CricZone Home">
            <img src={logo} alt="CrickZone" width="128" height="36" className="navbar-logo-img" />
          </Link>
        </div>
        <div className="navbar-right">
          <ul className="navbar-links">
            <li><Link to="/livescore" className={location.pathname === '/livescore' ? 'is-active' : ''}>Live Score</Link></li>
            <li><Link to="/schedule" className={location.pathname === '/schedule' ? 'is-active' : ''}>Schedule</Link></li>
            <li><Link to="/news" className={location.pathname === '/news' ? 'is-active' : ''}>News</Link></li>
            <li><Link to="/topics" className={location.pathname === '/topics' ? 'is-active' : ''}>Topics</Link></li>
            <li
              className="navbar-dropdown"
              onMouseEnter={() => setIsTeamsOpen(true)}
              onMouseLeave={() => setIsTeamsOpen(false)}
            >
              <button
                type="button"
                className="navbar-dropdown-trigger"
                onClick={() => setIsTeamsOpen((prev) => !prev)}
                aria-expanded={isTeamsOpen}
                aria-haspopup="true"
              >
                Teams <span className="dropdown-caret" aria-hidden="true">▾</span>
              </button>
              {isTeamsOpen && (
                <div className="navbar-dropdown-menu" role="menu">
                  <Link to="/teams?gender=male" role="menuitem" onClick={() => setIsTeamsOpen(false)}>Male</Link>
                  <Link to="/teams?gender=female" role="menuitem" onClick={() => setIsTeamsOpen(false)}>Female</Link>
                </div>
              )}
            </li>
            <li><Link to="/videos" className={location.pathname === '/videos' ? 'is-active' : ''}>Videos</Link></li>
            <li><Link to="/rankings" className={location.pathname === '/rankings' ? 'is-active' : ''}>Rankings</Link></li>
          </ul>
          {currentUser ? (
            <button
              type="button"
              className="profile-icon"
              onClick={() => navigate('/dashboard')}
              aria-label="Open user dashboard"
            >
              {photoURL ? (
                <img src={photoURL} alt="Profile" width="40" height="40" className="profile-avatar-img" />
              ) : (
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  viewBox="0 0 24 24"
                  fill="currentColor"
                  className="icon"
                  aria-hidden="true"
                >
                  <path fillRule="evenodd" d="M7.5 6a4.5 4.5 0 119 0 4.5 4.5 0 01-9 0zM3.751 20.105a8.25 8.25 0 0116.498 0 .75.75 0 01-.437.695A18.683 18.683 0 0112 22.5c-2.786 0-5.433-.608-7.812-1.7a.75.75 0 01-.437-.695z" clipRule="evenodd" />
                </svg>
              )}
            </button>
          ) : (
            <div className="navbar-auth-group">
              {isGuest && !guestExpired && (
                <span className="navbar-guest-timer" title="Remaining guest preview time">
                  Guest · {formatGuestTime(remainingSeconds)}
                </span>
              )}
              <Link to="/login" className="navbar-signin-link">
                Sign in
              </Link>
            </div>
          )}
        </div>
      </nav>

      {isMoreOpen && <div className="more-dropdown-overlay" onClick={closeMore}></div>}

      <div className="bottom-navbar" role="navigation" aria-label="Mobile navigation">
        <Link to="/livescore" className={`bottom-nav-item ${location.pathname === '/livescore' ? 'active' : ''}`} onClick={closeMore}>
          <svg className="bottom-nav-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <circle cx="12" cy="12" r="9" />
            <path d="M8 12h8M12 8v8" />
          </svg>
          <span className="bottom-nav-text">Matches</span>
        </Link>
        <Link to="/news" className={`bottom-nav-item ${location.pathname === '/news' ? 'active' : ''}`} onClick={closeMore}>
          <svg className="bottom-nav-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <rect x="4" y="5" width="16" height="14" rx="2" />
            <path d="M8 9h8M8 13h5" />
          </svg>
          <span className="bottom-nav-text">News</span>
        </Link>
        <Link to="/videos" className={`bottom-nav-item ${location.pathname === '/videos' ? 'active' : ''}`} onClick={closeMore}>
          <svg className="bottom-nav-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <rect x="3" y="5" width="18" height="14" rx="2" />
            <polygon points="10,9 15,12 10,15" fill="currentColor" stroke="none" />
          </svg>
          <span className="bottom-nav-text">Videos</span>
        </Link>
        <button
          type="button"
          className={`bottom-nav-item more-btn-toggle ${isMoreOpen ? 'active' : ''}`}
          onClick={toggleMore}
          aria-expanded={isMoreOpen}
        >
          <svg className="bottom-nav-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <path d="M4 7h16M4 12h16M4 17h16" />
          </svg>
          <span className="bottom-nav-text">More</span>
        </button>
      </div>

      {isMoreOpen && (
        <div className="mobile-fixed-dropdown" role="menu" onClick={(e) => e.stopPropagation()}>
          <Link to="/topics" className="more-dropdown-item" role="menuitem" onClick={closeMore}>Topics</Link>
          <Link to="/teams?gender=male" className="more-dropdown-item" role="menuitem" onClick={closeMore}>Teams (Male)</Link>
          <Link to="/teams?gender=female" className="more-dropdown-item" role="menuitem" onClick={closeMore}>Teams (Female)</Link>
          <Link to="/rankings" className="more-dropdown-item" role="menuitem" onClick={closeMore}>Rankings</Link>
          <Link to="/schedule" className="more-dropdown-item" role="menuitem" onClick={closeMore}>Schedule</Link>
          {currentUser ? (
            <Link to="/dashboard" className="more-dropdown-item" role="menuitem" onClick={closeMore}>Dashboard</Link>
          ) : (
            <>
              <Link to="/login" className="more-dropdown-item" role="menuitem" onClick={closeMore}>Sign in</Link>
              <Link to="/signup" className="more-dropdown-item" role="menuitem" onClick={closeMore}>Create account</Link>
              <Link to="/dashboard" className="more-dropdown-item" role="menuitem" onClick={closeMore}>Settings</Link>
            </>
          )}
        </div>
      )}
    </>
  );
}
