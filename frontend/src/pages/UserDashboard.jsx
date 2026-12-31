import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import BackButton from '../components/BackButton';
import { auth } from '../firebase';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import { getFavorites, getImageUrl, getUserById, updateUser } from '../api/cricapi';
import './Css/UserDashboard.css';

export default function UserDashboard() {
    const [currentUser, setCurrentUser] = useState(null);
    const [authLoading, setAuthLoading] = useState(true);
    const [userName, setUserName] = useState('');
    const [photoURL, setPhotoURL] = useState('');
    const [isEditing, setIsEditing] = useState(false);
    const [editName, setEditName] = useState('');
    const [saveMessage, setSaveMessage] = useState('');
    const [isDarkMode, setIsDarkMode] = useState(false);
    const [favorites, setFavorites] = useState({ players: [], videos: [], scorecards: [] });
    const [activeTab, setActiveTab] = useState('players');
    const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
    const navigate = useNavigate();

    useEffect(() => {
        const storedTheme = localStorage.getItem('criczone_theme');
        if (storedTheme === 'dark') {
            setIsDarkMode(true);
            document.body.classList.add('dark-theme');
        }

        const unsubscribe = onAuthStateChanged(auth, async (user) => {
            setCurrentUser(user || null);
            if (user) {
                const fallbackName =
                    user.displayName ||
                    localStorage.getItem('criczone_username') ||
                    user.email?.split('@')[0] ||
                    'Cricket Fan';
                setUserName(fallbackName);
                setPhotoURL(user.photoURL || '');
                // Render immediately with cached Firebase profile, then hydrate favorites in background
                setAuthLoading(false);

                try {
                    const [dbUser, favs] = await Promise.all([
                        getUserById(user.uid),
                        getFavorites(user.uid)
                    ]);
                    if (dbUser) {
                        if (dbUser.displayName) {
                            setUserName(dbUser.displayName);
                            localStorage.setItem('criczone_username', dbUser.displayName);
                        }
                        if (dbUser.photoURL) {
                            setPhotoURL(dbUser.photoURL);
                        }
                    }
                    setFavorites(favs || { players: [], videos: [], scorecards: [] });
                } catch (err) {
                    console.error("Failed to load user data", err);
                }
            } else {
                setUserName('');
                setPhotoURL('');
                setFavorites({ players: [], videos: [], scorecards: [] });
                setAuthLoading(false);
            }
        });

        return () => unsubscribe();
    }, []);

    const handleNameSave = async () => {
        const newName = editName.trim();
        if (!newName) {
            setIsEditing(false);
            return;
        }
        setUserName(newName);
        localStorage.setItem('criczone_username', newName);
        setSaveMessage('');

        if (currentUser) {
            try {
                await updateUser(currentUser.uid, { displayName: newName });
                setSaveMessage('Display name updated.');
            } catch (err) {
                console.error("Failed to sync updated name", err);
                setSaveMessage('Updated locally. Server sync is currently unavailable.');
            }
        }
        setIsEditing(false);
    };

    const toggleTheme = () => {
        const newTheme = !isDarkMode ? 'dark' : 'light';
        setIsDarkMode(!isDarkMode);
        localStorage.setItem('criczone_theme', newTheme);

        if (newTheme === 'dark') {
            document.body.classList.add('dark-theme');
        } else {
            document.body.classList.remove('dark-theme');
        }
    };

    useEffect(() => {
        if (!showLogoutConfirm) return;
        const onKeyDown = (e) => {
            if (e.key === 'Escape') setShowLogoutConfirm(false);
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [showLogoutConfirm]);

    const handleLogout = async () => {
        try {
            await signOut(auth);
            localStorage.removeItem('criczone_username');
            setShowLogoutConfirm(false);
            navigate('/', { replace: true });
        } catch (error) {
            console.error("Error logging out:", error);
        }
    };

    return (
        <div className="dashboard-container">
            <BackButton />
            <div className="dashboard-content">
                {authLoading ? (
                    <div className="dashboard-signed-out">
                        <h1>Loading account...</h1>
                        <p>Checking your sign-in status.</p>
                    </div>
                ) : !currentUser ? (
                    <div className="dashboard-signed-out">
                        <h1>Account</h1>
                        <p>Sign in to sync your profile and save favorite players, videos, and matches.</p>
                        <div className="signed-out-actions">
                            <Link to="/login" className="btn-auth-primary">Sign in</Link>
                            <Link to="/signup" className="btn-auth-secondary">Create account</Link>
                        </div>
                    </div>
                ) : (
                    <>
                        <div className="dashboard-header">
                            <div className="profile-avatar">
                                {photoURL ? (
                                    <img src={photoURL} alt={userName} width="100" height="100" className="dashboard-avatar-img" />
                                ) : (
                                    (userName || 'C').charAt(0).toUpperCase()
                                )}
                            </div>
                            <div className="profile-info">
                                {isEditing ? (
                                    <div className="name-edit-container">
                                        <input
                                            type="text"
                                            value={editName}
                                            onChange={(e) => setEditName(e.target.value)}
                                            aria-label="Display name"
                                            className="name-edit-input"
                                            autoFocus
                                        />
                                        <button type="button" className="btn-save" onClick={handleNameSave}>Save</button>
                                        <button type="button" className="btn-cancel" onClick={() => setIsEditing(false)}>Cancel</button>
                                    </div>
                                ) : (
                                    <div className="name-display-container">
                                        <h1>{userName}</h1>
                                        <button
                                            type="button"
                                            className="btn-edit"
                                            onClick={() => { setEditName(userName); setIsEditing(true); setSaveMessage(''); }}
                                        >
                                            Edit
                                        </button>
                                    </div>
                                )}
                                <p className="member-since">{currentUser.email || `Member since ${new Date().getFullYear()}`}</p>
                                {saveMessage && <p className="save-status-msg" role="status">{saveMessage}</p>}
                            </div>
                        </div>

                        <div className="favorites-section">
                            <h2>My Favorites</h2>
                            <div className="favorites-tabs">
                                <button type="button" className={`fav-tab ${activeTab === 'players' ? 'active' : ''}`} onClick={() => setActiveTab('players')}>Players</button>
                                <button type="button" className={`fav-tab ${activeTab === 'videos' ? 'active' : ''}`} onClick={() => setActiveTab('videos')}>Videos</button>
                                <button type="button" className={`fav-tab ${activeTab === 'scorecards' ? 'active' : ''}`} onClick={() => setActiveTab('scorecards')}>Matches</button>
                            </div>

                            <div className="favorites-grid">
                                {activeTab === 'players' && favorites.players.length === 0 && (
                                    <p className="no-favs">No favorite players saved yet.</p>
                                )}
                                {activeTab === 'players' && favorites.players.map(fav => (
                                    <button
                                        type="button"
                                        key={fav._id}
                                        className="fav-card"
                                        onClick={() => navigate(`/players/${fav.itemId}?name=${encodeURIComponent(fav.title)}`)}
                                    >
                                        <img src={fav.imageUrl ? getImageUrl(fav.imageUrl) : 'https://via.placeholder.com/80'} alt={fav.title} width="80" height="80" />
                                        <div>
                                            <h4>{fav.title || 'Player'}</h4>
                                        </div>
                                    </button>
                                ))}

                                {activeTab === 'videos' && favorites.videos.length === 0 && (
                                    <p className="no-favs">No favorite videos saved yet.</p>
                                )}
                                {activeTab === 'videos' && favorites.videos.map(fav => (
                                    <button
                                        type="button"
                                        key={fav._id}
                                        className="fav-card video"
                                        onClick={() => navigate('/videos', { state: { video: { id: fav.itemId, title: fav.title, thumbnail: fav.imageUrl } } })}
                                    >
                                        <img src={fav.imageUrl || 'https://via.placeholder.com/150'} alt={fav.title} width="240" height="135" />
                                        <div>
                                            <h4>{fav.title || 'Video'}</h4>
                                        </div>
                                    </button>
                                ))}

                                {activeTab === 'scorecards' && favorites.scorecards.length === 0 && (
                                    <p className="no-favs">No favorite matches saved yet.</p>
                                )}
                                {activeTab === 'scorecards' && favorites.scorecards.map(fav => (
                                    <button
                                        type="button"
                                        key={fav._id}
                                        className="fav-card"
                                        onClick={() => navigate(`/scorecard/${fav.itemId}`)}
                                    >
                                        <div>
                                            <h4>{fav.title || 'Match Details'}</h4>
                                        </div>
                                    </button>
                                ))}
                            </div>
                        </div>
                    </>
                )}

                <div className="dashboard-settings">
                    <h2>Settings</h2>
                    <div className="setting-item">
                        <div className="setting-info">
                            <h3>Theme Appearance</h3>
                            <p>Switch between light and dark mode</p>
                        </div>
                        <button
                            type="button"
                            role="switch"
                            aria-checked={isDarkMode}
                            aria-label="Toggle dark mode"
                            className="theme-toggle-btn"
                            onClick={toggleTheme}
                        >
                            <span className={`toggle-track ${isDarkMode ? 'dark' : 'light'}`}>
                                <span className="toggle-thumb">
                                    {isDarkMode ? 'D' : 'L'}
                                </span>
                            </span>
                        </button>
                    </div>

                    {currentUser && (
                        <div className="logout-section">
                            <button
                                type="button"
                                className="btn-logout"
                                onClick={() => setShowLogoutConfirm(true)}
                            >
                                Log Out
                            </button>
                        </div>
                    )}
                </div>
            </div>

            {showLogoutConfirm && (
                <div
                    className="logout-modal-backdrop"
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="logout-modal-title"
                    onClick={() => setShowLogoutConfirm(false)}
                >
                    <div className="logout-modal-card" onClick={(e) => e.stopPropagation()}>
                        <h3 id="logout-modal-title">Log out of CricZone?</h3>
                        <p>You will need to sign in again to access your favorites and saved profile.</p>
                        <div className="logout-modal-actions">
                            <button
                                type="button"
                                className="logout-modal-cancel"
                                onClick={() => setShowLogoutConfirm(false)}
                            >
                                Cancel
                            </button>
                            <button
                                type="button"
                                className="logout-modal-confirm"
                                onClick={handleLogout}
                            >
                                Log Out
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
