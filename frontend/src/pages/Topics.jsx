import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { getHybridNews } from "../api/cricapi";
import { getNewsImage } from "../utils/images";
import BackButton from '../components/BackButton';
import Loader from '../components/Loader';
import "./Css/news.css";

const TOPICS = [
    { id: 'recent', name: 'Recent' },
    { id: '1', name: 'International' },
    { id: '20', name: 'T20 Leagues' },
    { id: '13', name: 'Country & Features' }
];

export default function Topics() {
    const [newsList, setNewsList] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [selectedTopic, setSelectedTopic] = useState('recent');

    useEffect(() => {
        let active = true;
        const fetchTopics = async () => {
            try {
                setLoading(true);
                setError(null);
                const response = await getHybridNews();
                if (!active) return;

                const stories = response?.data?.storyList || [];
                const validStories = stories
                    .map((item) => item?.story || item)
                    .filter((s) => s && (s.hline || s.headline))
                    .map((s) => ({
                        ...s,
                        headline: s.hline || s.headline,
                        id: s.id || s._id
                    }))
                    .sort((a, b) => (Number(b.pubTime) || 0) - (Number(a.pubTime) || 0));

                let filteredStories = validStories;

                if (selectedTopic === '1') {
                    filteredStories = validStories.filter((s) => {
                        const text = `${s.context || ''} ${s.headline || ''} ${s.intro || ''}`.toLowerCase();
                        const isLeague = /(ipl|psl|bbl|hundred|league|wpl|cpl|super kings|capitals|indians|riders|sunrisers|titans)/i.test(text);
                        return !isLeague || /(icc|world cup|test|odi|t20i|tour)/i.test(text);
                    });
                } else if (selectedTopic === '20') {
                    filteredStories = validStories.filter((s) => {
                        const text = `${s.context || ''} ${s.headline || ''} ${s.intro || ''}`.toLowerCase();
                        return /(ipl|psl|bbl|hundred|league|wpl|cpl|super kings|capitals|indians|riders|sunrisers|titans|franchise|auction|big bash)/i.test(text);
                    });
                } else if (selectedTopic === '13') {
                    filteredStories = validStories.filter((s) => {
                        const text = `${s.context || ''} ${s.headline || ''} ${s.intro || ''}`.toLowerCase();
                        return s.storyType === 'Features' || /(feature|exclusive|interview|domestic|county|shield|ranji|vijay hazare)/i.test(text);
                    });
                }

                setNewsList(filteredStories.slice(0, 25));
            } catch (err) {
                console.error("Error fetching topics:", err);
                if (active) setError("Failed to load topics right now.");
            } finally {
                if (active) setLoading(false);
            }
        };

        fetchTopics();
        return () => {
            active = false;
        };
    }, [selectedTopic]);

    if (loading) return <Loader message="Loading Topics..." />;

    return (
        <div className="news-page-container">
            <BackButton />
            <h1 className="news-page-title">Topics</h1>

            <div className="topic-selector" style={{ display: 'flex', gap: '10px', marginBottom: '24px', flexWrap: 'wrap', justifyContent: 'center' }}>
                {TOPICS.map((topic) => (
                    <button
                        type="button"
                        key={topic.id}
                        onClick={() => setSelectedTopic(topic.id)}
                        style={{
                            minHeight: '40px',
                            padding: '8px 18px',
                            borderRadius: '6px',
                            border: selectedTopic === topic.id ? '1px solid #15803d' : '1px solid #cbd5e1',
                            background: selectedTopic === topic.id ? '#15803d' : '#ffffff',
                            color: selectedTopic === topic.id ? '#ffffff' : '#334155',
                            cursor: 'pointer',
                            fontWeight: 600,
                            fontSize: '0.92rem'
                        }}
                    >
                        {topic.name}
                    </button>
                ))}
            </div>

            {error && <div className="news-error">{error}</div>}

            {!error && newsList.length === 0 ? (
                <div style={{ textAlign: 'center', color: '#475569', padding: '40px 20px', background: '#f8fafc', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
                    No stories matched this topic right now. Try selecting <strong>Recent</strong>.
                </div>
            ) : (
                <div className="news-list-stack">
                    {newsList.map((story, index) => {
                        const rawImg = story.imageId || story.coverImage?.id;
                        const imgSrc = rawImg ? getNewsImage(rawImg) : null;
                        return (
                            <Link
                                to={`/news/${story.id}`}
                                key={story.id || index}
                                state={{ newsItem: story }}
                                className="news-card-link"
                            >
                                <div className="news-card-mini">
                                    {imgSrc && (
                                        <div className="news-card-image">
                                            <img
                                                src={imgSrc}
                                                alt={story.headline}
                                                referrerPolicy="no-referrer"
                                                onError={(e) => {
                                                    e.currentTarget.style.display = 'none';
                                                }}
                                            />
                                        </div>
                                    )}
                                    <div className="news-card-content">
                                        <h2 className="news-card-headline">{story.headline}</h2>
                                        {story.intro && <p className="news-card-intro">{story.intro}</p>}
                                        {story.pubTime && !isNaN(Number(story.pubTime)) && (
                                            <span className="news-card-time">
                                                {new Date(Number(story.pubTime)).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                                            </span>
                                        )}
                                    </div>
                                </div>
                            </Link>
                        );
                    })}
                </div>
            )}
        </div>
    );
}
