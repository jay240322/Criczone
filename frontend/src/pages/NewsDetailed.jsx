import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { getHybridNewsDetail } from '../api/cricapi';
import { getNewsImage } from '../utils/images';
import BackButton from '../components/BackButton';
import Loader from '../components/Loader';
import './Css/NewsDetailed.css';

export default function NewsDetailed() {
    const { id } = useParams();

    const [newsData, setNewsData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);

    useEffect(() => {
        const fetchDetail = async () => {
            try {
                setLoading(true);
                setError(null);
                const response = await getHybridNewsDetail(id);
                setNewsData(response.data);
            } catch (err) {
                console.error("Error fetching news detail:", err);
                setError("Failed to load full article.");
            } finally {
                setLoading(false);
            }
        };

        if (id) {
            fetchDetail();
        }
    }, [id]);

    const extractParagraphs = (contentData) => {
        const paragraphs = [];
        if (typeof contentData === 'string' && contentData.trim()) {
            paragraphs.push(contentData.trim());
        } else if (Array.isArray(contentData)) {
            contentData.forEach((item) => {
                if (typeof item === 'string' && item.trim()) {
                    paragraphs.push(item.trim());
                } else if (item?.content?.contentValue && String(item.content.contentValue).trim()) {
                    paragraphs.push(String(item.content.contentValue).trim());
                } else if (item?.content && typeof item.content === 'string' && item.content.trim()) {
                    paragraphs.push(item.content.trim());
                }
            });
        }
        return paragraphs;
    };

    if (loading) return <Loader message="Loading Article..." />;
    if (error) {
        return (
            <div className="news-detailed-container">
                <BackButton />
                <div className="news-error">{error}</div>
            </div>
        );
    }
    if (!newsData) {
        return (
            <div className="news-detailed-container">
                <BackButton />
                <div className="news-error">Article not found.</div>
            </div>
        );
    }

    const rawTime = parseInt(newsData.publishTime || newsData.pubTime, 10);
    const formattedDate = !isNaN(rawTime)
        ? new Date(rawTime).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
        : '';

    const rawImage = newsData.coverImage?.id || newsData.imageId;
    const imageSrc = rawImage
        ? (String(rawImage).startsWith('http') ? rawImage : getNewsImage(rawImage))
        : null;

    const paragraphs = extractParagraphs(newsData.content);
    const introText = (newsData.intro || newsData.description || '').trim();
    const showIntro = introText && !paragraphs.some((p) => p.includes(introText));

    return (
        <div className="news-detailed-container">
            <BackButton />
            <article className="news-detailed-content">
                <h1 className="news-detailed-title">{newsData.headline || newsData.hline}</h1>
                <p className="news-detailed-meta">
                    {[formattedDate, newsData.context].filter(Boolean).join(' · ')}
                </p>

                {imageSrc && (
                    <div className="news-detailed-image">
                        <img
                            src={imageSrc}
                            alt={newsData.coverImage?.caption || newsData.headline || newsData.hline}
                            className="news-detailed-img"
                            referrerPolicy="no-referrer"
                            onError={(e) => {
                                e.target.parentElement.style.display = 'none';
                            }}
                        />
                        {newsData.coverImage?.caption && (
                            <p className="image-caption">{newsData.coverImage.caption}</p>
                        )}
                    </div>
                )}

                <div className="news-detailed-text">
                    {showIntro && <p className="news-lead">{introText}</p>}
                    {paragraphs.length > 0 ? (
                        paragraphs.map((text, idx) => <p key={idx}>{text}</p>)
                    ) : !showIntro ? (
                        <p>No detailed content available for this story.</p>
                    ) : null}
                </div>

                {newsData.storyUrl && (
                    <div className="news-source-link-wrap">
                        <a
                            href={newsData.storyUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="news-source-link"
                        >
                            Read full coverage on {newsData.context || 'The Guardian'}
                        </a>
                    </div>
                )}
            </article>
        </div>
    );
}
