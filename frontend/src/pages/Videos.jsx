import React, { useState, useEffect, useCallback } from 'react';
import { useLocation } from 'react-router-dom';
import './Css/Videos.css';
import cricapi from '../api/cricapi';
import BackButton from '../components/BackButton';
import FavoriteButton from '../components/FavoriteButton';

const CATEGORIES = [
    { key: 'all', label: 'All Videos' },
    { key: 'highlights', label: 'Highlights' },
    { key: 'news', label: 'Cricket News' },
    { key: 'interviews', label: 'Interviews' },
    { key: 'ipl', label: 'IPL' }
];

const CATEGORY_LABELS = {
    highlights: 'Highlights',
    news: 'Cricket News',
    interviews: 'Interviews',
    ipl: 'IPL'
};

export default function Videos() {
    const [activeCategory, setActiveCategory] = useState('all');
    const [searchInput, setSearchInput] = useState('');
    const [appliedSearch, setAppliedSearch] = useState('');
    const [videos, setVideos] = useState([]);
    const [page, setPage] = useState(1);
    const [hasMore, setHasMore] = useState(false);
    const [loading, setLoading] = useState(true);
    const [loadingMore, setLoadingMore] = useState(false);
    const [error, setError] = useState(null);
    const [selectedVideo, setSelectedVideo] = useState(null);
    const [embedBlocked, setEmbedBlocked] = useState(false);
    const location = useLocation();

    useEffect(() => {
        if (location.state && location.state.video) {
            setSelectedVideo(location.state.video);
            window.history.replaceState({}, document.title);
        }
    }, [location.state]);

    useEffect(() => {
        const onKeyDown = (e) => {
            if (e.key === 'Escape') {
                setSelectedVideo(null);
            }
        };
        if (selectedVideo) {
            window.addEventListener('keydown', onKeyDown);
            return () => window.removeEventListener('keydown', onKeyDown);
        }
    }, [selectedVideo]);

    const loadVideos = useCallback(async ({ targetPage = 1, append = false } = {}) => {
        if (append) {
            setLoadingMore(true);
        } else {
            setLoading(true);
            setError(null);
        }

        try {
            const resp = await cricapi.getVideos({
                category: activeCategory,
                page: targetPage,
                limit: 12,
                q: appliedSearch
            });

            const fetched = Array.isArray(resp?.videos) ? resp.videos : [];
            setVideos((prev) => (append ? [...prev, ...fetched] : fetched));
            setPage(targetPage);
            setHasMore(Boolean(resp?.pagination?.hasMore));
        } catch (err) {
            console.error('Error loading CricZone Media videos:', err);
            if (!append) {
                setError('Unable to load cricket videos right now. Please try again.');
                setVideos([]);
            }
        } finally {
            setLoading(false);
            setLoadingMore(false);
        }
    }, [activeCategory, appliedSearch]);

    useEffect(() => {
        loadVideos({ targetPage: 1, append: false });
    }, [loadVideos]);

    const handleSearchSubmit = (e) => {
        e.preventDefault();
        setAppliedSearch(searchInput.trim());
    };

    const handleClearSearch = () => {
        setSearchInput('');
        setAppliedSearch('');
    };

    const openVideoModal = (video) => {
        setEmbedBlocked(false);
        setSelectedVideo(video);
    };

    const formatPublishedDate = (dateValue) => {
        if (!dateValue) return '';
        const d = new Date(dateValue);
        if (isNaN(d.getTime())) return String(dateValue);
        return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    };

    const selectedVideoId = selectedVideo?.videoId || selectedVideo?.id;
    const selectedVideoChannel = selectedVideo?.channelName || selectedVideo?.channelTitle || 'Official Cricket Channel';
    const selectedVideoUrl = selectedVideo?.videoUrl || (selectedVideoId ? `https://www.youtube.com/watch?v=${selectedVideoId}` : '#');

    return (
        <div className="videos-page">
            <BackButton />

            <header className="videos-header">
                <p className="media-brand-label">CricZone Media</p>
                <h1>Cricket Videos &amp; Highlights</h1>
                <p className="videos-subtitle">
                    Official match highlights, press conferences, player interviews, and IPL clips synced from verified cricket channels.
                </p>
            </header>

            <div className="video-controls">
                <form className="search-bar-container" onSubmit={handleSearchSubmit}>
                    <input
                        id="video-search"
                        name="q"
                        type="text"
                        aria-label="Search cricket videos"
                        placeholder="Search match highlights, teams, or interviews..."
                        value={searchInput}
                        onChange={(e) => setSearchInput(e.target.value)}
                        className="video-search-input"
                    />
                    {searchInput && (
                        <button
                            type="button"
                            className="video-clear-btn"
                            onClick={handleClearSearch}
                        >
                            Clear
                        </button>
                    )}
                    <button type="submit" className="video-search-btn" aria-label="Search videos">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                            <circle cx="11" cy="11" r="8" />
                            <line x1="21" y1="21" x2="16.65" y2="16.65" />
                        </svg>
                    </button>
                </form>

                <div className="filter-bar" role="tablist" aria-label="Video categories">
                    {CATEGORIES.map((cat) => (
                        <button
                            key={cat.key}
                            type="button"
                            role="tab"
                            aria-selected={activeCategory === cat.key}
                            className={`filter-btn ${activeCategory === cat.key ? 'active' : ''}`}
                            onClick={() => setActiveCategory(cat.key)}
                        >
                            {cat.label}
                        </button>
                    ))}
                </div>
            </div>

            <div className="videos-grid-wrapper">
                {loading ? (
                    <div className="video-grid" aria-label="Loading videos">
                        {Array.from({ length: 6 }).map((_, idx) => (
                            <div key={idx} className="video-skeleton-card">
                                <div className="video-skeleton-thumb" />
                                <div className="video-skeleton-body">
                                    <div className="video-skeleton-line short" />
                                    <div className="video-skeleton-line" />
                                    <div className="video-skeleton-line medium" />
                                </div>
                            </div>
                        ))}
                    </div>
                ) : error ? (
                    <div className="video-state-box">
                        <p>{error}</p>
                        <button
                            type="button"
                            className="filter-btn active"
                            onClick={() => loadVideos({ targetPage: 1, append: false })}
                        >
                            Retry
                        </button>
                    </div>
                ) : videos.length === 0 ? (
                    <div className="video-state-box">
                        <p>
                            {appliedSearch
                                ? `No videos matched "${appliedSearch}".`
                                : 'No videos available in this category yet.'}
                        </p>
                        {(appliedSearch || activeCategory !== 'all') && (
                            <button
                                type="button"
                                className="filter-btn active"
                                onClick={() => {
                                    setActiveCategory('all');
                                    handleClearSearch();
                                }}
                            >
                                Show All Videos
                            </button>
                        )}
                    </div>
                ) : (
                    <>
                        <div className="video-grid">
                            {videos.map((video) => {
                                const vidId = video.videoId || video.id;
                                const channel = video.channelName || video.channelTitle || 'Official Channel';
                                const pubDate = formatPublishedDate(video.publishedAt || video.publishTime);
                                const catLabel = CATEGORY_LABELS[video.category] || 'Highlights';

                                return (
                                    <article key={vidId} className="video-card">
                                        <div
                                            className="video-thumbnail-container"
                                            onClick={() => openVideoModal(video)}
                                            role="button"
                                            tabIndex={0}
                                            aria-label={`Play ${video.title}`}
                                            onKeyDown={(e) => {
                                                if (e.key === 'Enter' || e.key === ' ') {
                                                    e.preventDefault();
                                                    openVideoModal(video);
                                                }
                                            }}
                                        >
                                            <img
                                                src={video.thumbnail || `https://i.ytimg.com/vi/${vidId}/hqdefault.jpg`}
                                                alt={video.title}
                                                width="480"
                                                height="270"
                                                className="video-thumbnail"
                                                onError={(e) => {
                                                    e.target.onerror = null;
                                                    e.target.src = `https://i.ytimg.com/vi/${vidId}/hqdefault.jpg`;
                                                }}
                                            />
                                            <div className="play-icon-overlay" aria-hidden="true">
                                                <svg viewBox="0 0 24 24">
                                                    <path d="M8 5v14l11-7z" />
                                                </svg>
                                            </div>
                                            <div className="video-favorite-container" onClick={(e) => e.stopPropagation()}>
                                                <FavoriteButton
                                                    type="video"
                                                    itemId={vidId}
                                                    title={video.title}
                                                    imageUrl={video.thumbnail}
                                                />
                                            </div>
                                        </div>

                                        <div className="video-info">
                                            <div className="video-meta">
                                                <span className="video-badge">{catLabel}</span>
                                                <span className="video-date">{pubDate}</span>
                                            </div>
                                            <h3
                                                className="video-title"
                                                title={video.title}
                                                onClick={() => openVideoModal(video)}
                                            >
                                                {video.title}
                                            </h3>
                                            <div className="video-card-footer">
                                                <span className="video-channel-name">{channel}</span>
                                                <button
                                                    type="button"
                                                    className="video-play-link"
                                                    onClick={() => openVideoModal(video)}
                                                >
                                                    Watch
                                                </button>
                                            </div>
                                        </div>
                                    </article>
                                );
                            })}
                        </div>

                        {hasMore && (
                            <div className="load-more-wrapper">
                                <button
                                    type="button"
                                    className="load-more-btn"
                                    onClick={() => loadVideos({ targetPage: page + 1, append: true })}
                                    disabled={loadingMore}
                                >
                                    {loadingMore ? 'Loading more...' : 'Load More Videos'}
                                </button>
                            </div>
                        )}
                    </>
                )}
            </div>

            {selectedVideo && (
                <div
                    className="video-modal-overlay"
                    onClick={() => setSelectedVideo(null)}
                    role="dialog"
                    aria-modal="true"
                    aria-label={selectedVideo.title}
                >
                    <div className="video-modal-content" onClick={(e) => e.stopPropagation()}>
                        <div className="video-modal-header">
                            <div className="video-modal-titles">
                                <h2>{selectedVideo.title}</h2>
                                <p>{selectedVideoChannel}</p>
                            </div>
                            <button
                                type="button"
                                className="close-modal-btn"
                                onClick={() => setSelectedVideo(null)}
                                aria-label="Close video player"
                            >
                                &times;
                            </button>
                        </div>

                        <div className="video-modal-player">
                            {!embedBlocked ? (
                                <iframe
                                    src={`https://www.youtube.com/embed/${selectedVideoId}?autoplay=1&rel=0`}
                                    title={selectedVideo.title}
                                    frameBorder="0"
                                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                                    allowFullScreen
                                    onError={() => setEmbedBlocked(true)}
                                />
                            ) : (
                                <div className="video-embed-fallback">
                                    <p>This video cannot be embedded by the channel owner.</p>
                                    <a
                                        href={selectedVideoUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="youtube-external-btn"
                                    >
                                        Watch on YouTube
                                    </a>
                                </div>
                            )}
                        </div>

                        <div className="video-modal-footer">
                            <span>If playback is restricted on external sites, watch directly on YouTube.</span>
                            <a
                                href={selectedVideoUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="youtube-external-link"
                            >
                                Watch on YouTube
                            </a>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
