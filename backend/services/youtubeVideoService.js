const axios = require('axios');
const Video = require('../models/Video');

const YOUTUBE_API_BASE = 'https://www.googleapis.com/youtube/v3';
const REQUEST_TIMEOUT_MS = 10000;

// Verified official cricket YouTube channels (used automatically when no YOUTUBE_API_KEY is set,
// or as default channel IDs for YouTube Data API v3).
const DEFAULT_OFFICIAL_CHANNELS = [
    { key: 'YOUTUBE_ICC_CHANNEL_ID', id: 'UCt2JXOLNxqry7B_4rRZME3Q', name: 'ICC' },
    { key: 'YOUTUBE_BCCI_CHANNEL_ID', id: 'UCXnFh8S94wQCPw-p6j6bX9A', name: 'BCCI' },
    { key: 'YOUTUBE_IPL_CHANNEL_ID', id: 'UC0oyi_CF3v9fsKmBM2m6wPA', name: 'IPL' },
    { key: 'YOUTUBE_CA_CHANNEL_ID', id: 'UCkBY0aHJP9BwjZLDYxAQrKg', name: 'cricket.com.au' },
    { key: 'YOUTUBE_WINDIES_CHANNEL_ID', id: 'UC2MHTOXktfTK26aDKyQs3cQ', name: 'Windies Cricket' },
    { key: 'YOUTUBE_SLC_CHANNEL_ID', id: 'UCJA-NQ4MtcRIog66wziD8fA', name: 'Sri Lanka Cricket' }
];

const VALID_CATEGORIES = ['highlights', 'news', 'interviews', 'ipl'];

function getConfiguredChannels() {
    const channels = [];
    const seen = new Set();

    for (const ch of DEFAULT_OFFICIAL_CHANNELS) {
        const envVal = (process.env[ch.key] || '').trim();
        const channelId = envVal || ch.id;
        if (channelId && !seen.has(channelId)) {
            seen.add(channelId);
            channels.push({ id: channelId, name: ch.name });
        }
    }

    const extraRaw = (process.env.YOUTUBE_EXTRA_CHANNEL_IDS || '').trim();
    if (extraRaw) {
        extraRaw.split(',').map((s) => s.trim()).filter(Boolean).forEach((id) => {
            if (!seen.has(id)) {
                seen.add(id);
                channels.push({ id, name: 'Official Broadcaster' });
            }
        });
    }

    return channels;
}

/**
 * Modular categorizer based on video title, description, and channel info.
 */
function categorizeVideo({ title = '', description = '', channelName = '', channelId = '' }) {
    const text = `${title} ${description} ${channelName}`.toLowerCase();
    const iplChannelId = (process.env.YOUTUBE_IPL_CHANNEL_ID || 'UC0oyi_CF3v9fsKmBM2m6wPA').trim();

    if (
        (iplChannelId && channelId === iplChannelId) ||
        /\b(ipl|tata ipl|indian premier league|wpl)\b/i.test(text)
    ) {
        return 'ipl';
    }

    if (
        /\b(interview|press conference|post-match|pre-match|speaks|reacts|reaction|exclusive|chat with|mic['’]?d up|in conversation)\b/i.test(text)
    ) {
        return 'interviews';
    }

    if (
        /\b(news|squad|announced|injury|update|preview|schedule|fixtures|breaking|report|rankings)\b/i.test(text)
    ) {
        return 'news';
    }

    return 'highlights';
}

function decodeXmlEntities(str = '') {
    return str
        .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .trim();
}

function isUnavailableOrShort(title = '') {
    const lower = title.toLowerCase();
    return (
        !title ||
        lower === 'private video' ||
        lower === 'deleted video' ||
        lower.includes('#shorts')
    );
}

/**
 * Fetch uploads playlist ID and videos via YouTube Data API v3 (channels.list -> playlistItems.list).
 */
async function fetchChannelViaYouTubeApi(channelId, fallbackName, apiKey) {
    const channelRes = await axios.get(`${YOUTUBE_API_BASE}/channels`, {
        params: {
            part: 'contentDetails,snippet',
            id: channelId,
            key: apiKey
        },
        timeout: REQUEST_TIMEOUT_MS
    });

    const channelItem = channelRes.data?.items?.[0];
    if (!channelItem) {
        throw new Error(`Channel not found on YouTube API: ${channelId}`);
    }

    const uploadsPlaylistId = channelItem.contentDetails?.relatedPlaylists?.uploads;
    const channelName = channelItem.snippet?.title || fallbackName;

    if (!uploadsPlaylistId) {
        return [];
    }

    const playlistRes = await axios.get(`${YOUTUBE_API_BASE}/playlistItems`, {
        params: {
            part: 'snippet,contentDetails',
            playlistId: uploadsPlaylistId,
            maxResults: 15,
            key: apiKey
        },
        timeout: REQUEST_TIMEOUT_MS
    });

    const items = playlistRes.data?.items || [];
    const videos = [];

    for (const item of items) {
        const snippet = item.snippet || {};
        const videoId = item.contentDetails?.videoId || snippet.resourceId?.videoId;
        const title = snippet.title || '';

        if (!videoId || isUnavailableOrShort(title)) continue;

        const thumbs = snippet.thumbnails || {};
        const thumbnail =
            thumbs.maxres?.url ||
            thumbs.high?.url ||
            thumbs.medium?.url ||
            thumbs.default?.url ||
            `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

        const description = snippet.description || '';
        const publishedAt = new Date(item.contentDetails?.videoPublishedAt || snippet.publishedAt || Date.now());

        videos.push({
            videoId,
            title,
            description,
            thumbnail,
            channelName,
            channelId,
            category: categorizeVideo({ title, description, channelName, channelId }),
            publishedAt: isNaN(publishedAt.getTime()) ? new Date() : publishedAt,
            videoUrl: `https://www.youtube.com/watch?v=${videoId}`
        });
    }

    return videos;
}

/**
 * Fallback: Fetch official channel uploads from YouTube's public channel Atom feed (no API key required).
 */
async function fetchChannelViaOfficialFeed(channelId, fallbackName) {
    const feedUrl = `https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(channelId)}`;
    const response = await axios.get(feedUrl, {
        headers: {
            'User-Agent': 'CricZone/1.0 (+https://www.youtube.com/)',
            Accept: 'application/atom+xml,application/xml,text/xml'
        },
        timeout: REQUEST_TIMEOUT_MS
    });

    const xml = typeof response.data === 'string' ? response.data : '';
    const entryRegex = /<entry>([\s\S]*?)<\/entry>/g;
    const videos = [];
    let match;

    while ((match = entryRegex.exec(xml)) !== null && videos.length < 15) {
        const block = match[1];
        const videoId = decodeXmlEntities((/<yt:videoId>([\s\S]*?)<\/yt:videoId>/.exec(block) || [])[1] || '');
        const title = decodeXmlEntities((/<title>([\s\S]*?)<\/title>/.exec(block) || [])[1] || '');
        const author = decodeXmlEntities((/<author>[\s\S]*?<name>([\s\S]*?)<\/name>[\s\S]*?<\/author>/.exec(block) || [])[1] || '');
        const published = decodeXmlEntities((/<published>([\s\S]*?)<\/published>/.exec(block) || [])[1] || '');
        const description = decodeXmlEntities((/<media:description>([\s\S]*?)<\/media:description>/.exec(block) || [])[1] || '');
        const thumbMatch = /<media:thumbnail[^>]*url="([^"]+)"/.exec(block);

        if (!videoId || isUnavailableOrShort(title)) continue;

        const channelName = author || fallbackName;
        const thumbnail = thumbMatch ? thumbMatch[1] : `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
        const publishedAt = published ? new Date(published) : new Date();

        videos.push({
            videoId,
            title,
            description,
            thumbnail,
            channelName,
            channelId,
            category: categorizeVideo({ title, description, channelName, channelId }),
            publishedAt: isNaN(publishedAt.getTime()) ? new Date() : publishedAt,
            videoUrl: `https://www.youtube.com/watch?v=${videoId}`
        });
    }

    return videos;
}

async function upsertVideosToDB(videos) {
    let inserted = 0;
    let updated = 0;

    for (const v of videos) {
        const existing = await Video.findOne({ videoId: v.videoId }).select('adminModified category isActive').lean();
        if (existing) {
            const updateFields = {
                title: v.title,
                description: v.description,
                thumbnail: v.thumbnail,
                channelName: v.channelName,
                channelId: v.channelId,
                publishedAt: v.publishedAt,
                videoUrl: v.videoUrl
            };
            // Preserve admin category & visibility overrides
            if (!existing.adminModified) {
                updateFields.category = v.category;
            }
            await Video.updateOne({ videoId: v.videoId }, { $set: updateFields });
            updated++;
        } else {
            await Video.create({
                ...v,
                isActive: true,
                adminModified: false
            });
            inserted++;
        }
    }

    return { inserted, updated };
}

async function syncAllOfficialVideos() {
    const channels = getConfiguredChannels();
    const apiKey = (process.env.YOUTUBE_API_KEY || '').trim();
    const summary = {
        mode: apiKey ? 'youtube-data-api-v3' : 'official-channel-feed',
        channelsChecked: channels.length,
        totalFetched: 0,
        inserted: 0,
        updated: 0,
        errors: []
    };

    for (const ch of channels) {
        try {
            let videos = [];
            if (apiKey) {
                try {
                    videos = await fetchChannelViaYouTubeApi(ch.id, ch.name, apiKey);
                } catch (apiErr) {
                    const status = apiErr.response?.status;
                    const reason = apiErr.response?.data?.error?.errors?.[0]?.reason;
                    if (status === 403 && reason === 'quotaExceeded') {
                        console.warn(`[YouTube Sync] Quota exceeded on API v3 for ${ch.name}. Falling back to official channel feed.`);
                        videos = await fetchChannelViaOfficialFeed(ch.id, ch.name);
                    } else {
                        throw apiErr;
                    }
                }
            } else {
                videos = await fetchChannelViaOfficialFeed(ch.id, ch.name);
            }

            if (videos.length > 0) {
                const { inserted, updated } = await upsertVideosToDB(videos);
                summary.totalFetched += videos.length;
                summary.inserted += inserted;
                summary.updated += updated;
            }
        } catch (err) {
            const msg = `${ch.name} (${ch.id}): ${err.message}`;
            console.warn(`[YouTube Sync] Channel error - ${msg}`);
            summary.errors.push(msg);
        }
    }

    return summary;
}

module.exports = {
    VALID_CATEGORIES,
    getConfiguredChannels,
    categorizeVideo,
    syncAllOfficialVideos
};
