const express = require('express');
const router = express.Router();
const mongoose = require('mongoose');
const News = require('../models/News');
const Score = require('../models/Score');
const TopicNews = require('../models/TopicNews');
const Video = require('../models/Video');
const User = require('../models/User');
const Player = require('../models/Player');
const Favorite = require('../models/Favorite');
const sportscoreService = require('../services/sportscoreService');
const liveScorecardService = require('../services/liveScorecardService');
const videoController = require('../controllers/videoController');

const getApiKey = (req) => req.headers['x-rapidapi-key'] || process.env.RAPIDAPI_KEY;

// ==========================================
//                 NEWS API
// ==========================================

router.get('/news', async (req, res) => {
    try {
        const { search } = req.query;
        let query = {};
        if (search) {
            query = {
                $or: [
                    { headline: { $regex: search, $options: 'i' } },
                    { hline: { $regex: search, $options: 'i' } },
                    { intro: { $regex: search, $options: 'i' } }
                ]
            };
        }
        const news = await News.find(query).sort({ pubTime: -1, createdAt: -1 });
        res.json(news);
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
});

async function fetchGuardianCricketNews() {
    const rssUrl = 'https://www.theguardian.com/sport/cricket/rss';
    const resp = await fetch(rssUrl, { headers: { 'User-Agent': 'CricZone/1.0' } });
    if (!resp.ok) throw new Error(`Guardian RSS HTTP ${resp.status}`);
    const xml = await resp.text();
    const itemRegex = /<item>([\s\S]*?)<\/item>/g;
    const decodeXml = (str = '') => str
        .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .trim();

    const stories = [];
    let match;
    while ((match = itemRegex.exec(xml)) !== null && stories.length < 20) {
        const block = match[1];
        const title = decodeXml((/<title>([\s\S]*?)<\/title>/.exec(block) || [])[1] || '');
        const rawDesc = decodeXml((/<description>([\s\S]*?)<\/description>/.exec(block) || [])[1] || '');
        const desc = rawDesc.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
        const link = decodeXml((/<link>([\s\S]*?)<\/link>/.exec(block) || [])[1] || '');
        const guid = decodeXml((/<guid[^>]*>([\s\S]*?)<\/guid>/.exec(block) || [])[1] || '');
        const pubDate = decodeXml((/<pubDate>([\s\S]*?)<\/pubDate>/.exec(block) || [])[1] || '');

        // Pick the widest media:content image URL
        const mediaMatches = [...block.matchAll(/<media:content[^>]*url="([^"]+)"[^>]*?(?:width="(\d+)")?/g)];
        let imageUrl = null;
        let maxWidth = -1;
        for (const mm of mediaMatches) {
            const w = parseInt(mm[2] || '0', 10);
            if (w >= maxWidth) {
                maxWidth = w;
                imageUrl = decodeXml(mm[1]);
            }
        }

        const crypto = require('crypto');
        const slugId = `gu-${crypto.createHash('sha1').update(guid || link || title).digest('hex').slice(0, 16)}`;
        const pubMs = pubDate ? String(new Date(pubDate).getTime() || Date.now()) : String(Date.now());

        const isCricketItem = /cricket|ashes|odi|t20|ipl|bbl|psl|wpl|wicket|innings|batting|bowling|icc|bcci|mcg|world cup|the spin/i.test(`${title} ${link}`);
        if (title && isCricketItem) {
            stories.push({
                id: slugId,
                hline: title,
                headline: title,
                intro: desc.slice(0, 240) + (desc.length > 240 ? '...' : ''),
                pubTime: pubMs,
                imageId: imageUrl,
                storyUrl: link || '',
                context: 'The Guardian',
                source: 'guardian-rss',
                content: desc ? [{ content: { contentType: 'text', contentValue: desc } }] : []
            });
        }
    }
    return stories;
}

router.get('/news/sync', async (req, res) => {
    try {
        const apiKey = getApiKey(req);
        if (process.env.RAPIDAPI_HOST && apiKey) {
            console.log(`[Sync] Fetching general news...`);
            const url = `https://${process.env.RAPIDAPI_HOST}/news/v1/index`;
            const response = await fetch(url, {
                headers: {
                    'x-rapidapi-key': apiKey,
                    'x-rapidapi-host': process.env.RAPIDAPI_HOST
                }
            });

            if (response.ok) {
                const data = await response.json();
                if (data && data.storyList) {
                    const stories = data.storyList.filter(item => item.story).map(item => ({
                        ...item.story,
                        headline: item.story.hline || item.story.headline,
                        imageId: item.story.imageId || (item.story.coverImage ? item.story.coverImage.id : null),
                        id: item.story.id
                    }));

                    for (const story of stories) {
                        await News.findOneAndUpdate({ id: story.id }, story, { upsert: true });
                    }
                    console.log(`[Sync] Cached ${stories.length} news items`);
                }
                return res.json({ data, source: 'backend-proxy' });
            }
        }

        // Fallback to live Guardian Cricket RSS feed when RapidAPI is unconfigured or fails
        const rssStories = await fetchGuardianCricketNews();
        for (const story of rssStories) {
            const existing = await News.findOne({ id: story.id }).select('content').lean();
            const updateDoc = {
                hline: story.hline,
                headline: story.headline,
                intro: story.intro,
                pubTime: story.pubTime,
                imageId: story.imageId,
                storyUrl: story.storyUrl,
                context: story.context,
                source: story.source
            };
            if (!existing || !Array.isArray(existing.content) || existing.content.length <= 1) {
                updateDoc.content = story.content;
            }
            await News.findOneAndUpdate({ id: story.id }, { $set: updateDoc, $setOnInsert: { id: story.id } }, { upsert: true });
        }
        return res.json({
            data: { storyList: rssStories.map(s => ({ story: s })) },
            source: 'guardian-rss'
        });
    } catch (err) {
        console.warn("[Sync] News API request failed. Serving local cache:", err.message);
        const cached = await News.find({}).sort({ pubTime: -1 }).limit(20);
        res.json({ data: { storyList: cached.map(s => ({ story: s })) }, source: 'fallback-error' });
    }
});

async function enrichNewsArticleContent(cached) {
    if (!cached) return cached;
    if (Array.isArray(cached.content) && cached.content.length > 1) return cached;

    const targetUrl = cached.storyUrl || (/^\d+$/.test(String(cached.id)) ? `https://www.espncricinfo.com/story/_/${cached.id}` : '');
    if (!targetUrl) return cached;

    try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 6000);
        const resp = await fetch(targetUrl, {
            signal: controller.signal,
            headers: {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36',
                'Accept-Language': 'en-US,en;q=0.9'
            }
        });
        clearTimeout(timer);
        if (!resp.ok) return cached;

        const html = await resp.text();
        const cheerio = require('cheerio');
        const $ = cheerio.load(html);
        const paragraphs = [];
        $('div[data-gu-name="body"] p, article p, .ci-html-content p').each((_, el) => {
            const txt = $(el).text().replace(/\s+/g, ' ').trim();
            if (txt.length >= 40 && !/cookie|privacy policy|terms of use|subscribe|sign up for|newsletter/i.test(txt)) {
                if (!paragraphs.includes(txt)) paragraphs.push(txt);
            }
        });

        if (paragraphs.length > 1) {
            const newContent = paragraphs.slice(0, 20).map((p) => ({
                content: { contentType: 'text', contentValue: p }
            }));
            await News.updateOne({ _id: cached._id }, { $set: { content: newContent, storyUrl: targetUrl } }).catch(() => {});
            return { ...(cached.toObject ? cached.toObject() : cached), content: newContent, storyUrl: targetUrl };
        }
    } catch (err) {
        console.warn('[News Detail] Article enrich skipped:', err.message);
    }
    return cached;
}

router.get('/news/detail/sync', async (req, res) => {
    try {
        const { id } = req.query;
        if (!id) return res.status(400).json({ message: "News ID is required" });

        const apiKey = getApiKey(req);
        if (!process.env.RAPIDAPI_HOST || !apiKey) {
            const cached = await News.findOne({
                $or: [
                    { _id: mongoose.isValidObjectId(id) ? id : null },
                    { 'id': id }
                ]
            });
            if (!cached) return res.status(404).json({ message: "News not found locally" });
            const enriched = await enrichNewsArticleContent(cached);
            return res.json({ data: enriched, source: 'local-db' });
        }

        console.log(`[Sync] Fetching full news detail for ID: ${id}`);
        const url = `https://${process.env.RAPIDAPI_HOST}/news/v1/detail/${id}`;
        const response = await fetch(url, {
            headers: {
                'x-rapidapi-key': getApiKey(req),
                'x-rapidapi-host': process.env.RAPIDAPI_HOST
            }
        });

        if (!response.ok) {
            console.error(`[Sync] External API failed for news detail: ${response.status}. Returning local cache if exists.`);
            // Fallback to local
            const cached = await News.findOne({
                $or: [
                    { _id: mongoose.isValidObjectId(id) ? id : null },
                    { 'id': id } // rapidapi format has string/number ID
                ]
            });
            if (!cached) return res.status(404).json({ message: "News not found locally or remotely" });
            return res.json({ data: cached, source: 'local-fallback' });
        }

        const data = await response.json();

        // Cache the full detailed article in MongoDB
        if (data) {
            const story = {
                ...data,
                headline: data.hline || data.headline,
                imageId: data.imageId || (data.coverImage ? data.coverImage.id : null),
                id: data.id || id.toString()
            };
            // Updating existing news intro document with full content, or creating a new one if it didn't exist
            await News.findOneAndUpdate({ id: story.id }, story, { upsert: true });
            console.log(`[Sync] Successfully cached full news item ${story.id}`);
        }

        res.json({ data, source: 'backend-proxy' });
    } catch (err) {
        console.warn(`[Sync] News detail API request failed for ID ${id} (RapidAPI key may be missing). Serving local cache if available.`);
        const cached = await News.findOne({
            $or: [
                { _id: mongoose.isValidObjectId(id) ? id : null },
                { 'id': id }
            ]
        });
        if (cached) {
            res.json({ data: cached, source: 'fallback-error' });
        } else {
            res.status(500).json({ message: err.message });
        }
    }
});

router.get('/news/team/sync', async (req, res) => {
    try {
        const { teamId } = req.query;
        if (!teamId) return res.status(400).json({ message: "Team ID is required" });

        const rawTeam = String(teamId).replace(/-/g, ' ').trim();
        const wantsWomen = /\bwomen\b/i.test(rawTeam);
        const baseTeam = rawTeam.replace(/\bwomen\b/gi, '').trim() || rawTeam;
        const safeBaseTerm = baseTeam.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const womenRegex = /\b(women|women's|womens|wpl|wbbl|mandhana|harmanpreet|wolvaardt|shafali|jemimah|deepti|renuka|kapp|sciver|ellyse perry|alyssa healy|meg lanning|suzie bates|sophie devine|chamari)\b/i;

        const findLocalTeamNews = async () => {
            const teamMatchFilter = {
                $or: [
                    { headline: { $regex: safeBaseTerm, $options: 'i' } },
                    { hline: { $regex: safeBaseTerm, $options: 'i' } },
                    { intro: { $regex: safeBaseTerm, $options: 'i' } }
                ]
            };

            const genderFilter = wantsWomen
                ? {
                    $or: [
                        { headline: womenRegex },
                        { hline: womenRegex },
                        { intro: womenRegex }
                    ]
                }
                : {
                    headline: { $not: womenRegex },
                    hline: { $not: womenRegex },
                    intro: { $not: womenRegex }
                };

            return News.find({ $and: [teamMatchFilter, genderFilter] }).sort({ pubTime: -1 }).limit(10);
        };

        const apiKey = getApiKey(req);
        if (!process.env.RAPIDAPI_HOST || !apiKey) {
            const cached = await findLocalTeamNews();
            return res.json({ data: { storyList: cached.map(s => ({ story: s })) }, source: 'local-db' });
        }

        console.log(`[Sync] Fetching news for team ID: ${teamId}`);
        const url = `https://${process.env.RAPIDAPI_HOST}/news/v1/team/${teamId}`;
        const response = await fetch(url, {
            headers: {
                'x-rapidapi-key': getApiKey(req),
                'x-rapidapi-host': process.env.RAPIDAPI_HOST
            }
        });

        if (!response.ok) {
            console.error(`[Sync] External API failed for team news: ${response.status}. Returning local team-specific cache.`);
            // Fallback to local DB news for this specific team
            const cached = await News.find({
                $or: [
                    { headline: { $regex: teamId, $options: 'i' } },
                    { hline: { $regex: teamId, $options: 'i' } },
                    { intro: { $regex: teamId, $options: 'i' } }
                ]
            }).sort({ pubTime: -1 }).limit(10);
            return res.json({ data: { storyList: cached.map(s => ({ story: s })) }, source: 'local-fallback' });
        }

        const data = await response.json();
        if (data && data.storyList) {
            const stories = data.storyList.filter(item => item.story).map(item => ({
                ...item.story,
                headline: item.story.hline || item.story.headline,
                imageId: item.story.imageId || (item.story.coverImage ? item.story.coverImage.id : null),
                id: item.story.id
            }));

            for (const story of stories) {
                await News.findOneAndUpdate({ id: story.id }, story, { upsert: true });
            }
        }
        res.json({ data, source: 'backend-proxy' });
    } catch (err) {
        console.warn(`[Sync] Team news API request failed for team ${teamId} (RapidAPI key may be missing). Serving local cache.`);
        const cached = await News.find({
            $or: [
                { headline: { $regex: teamId, $options: 'i' } },
                { hline: { $regex: teamId, $options: 'i' } },
                { intro: { $regex: teamId, $options: 'i' } }
            ]
        }).sort({ pubTime: -1 }).limit(10);
        res.json({ data: { storyList: cached.map(s => ({ story: s })) }, source: 'fallback-error' });
    }
});

router.get('/news/:id', async (req, res) => {
    try {
        const news = await News.findOne({
            $or: [
                { _id: mongoose.isValidObjectId(req.params.id) ? req.params.id : null },
                { 'id': req.params.id }
            ]
        });
        if (!news) return res.status(404).json({ message: 'News not found' });
        res.json(news);
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
});

// ==========================================
//                 TOPIC NEWS API
// ==========================================

router.get('/topic-news/sync', async (req, res) => {
    try {
        const { topicId } = req.query;
        if (!topicId) return res.status(400).json({ message: "topicId is required" });

        console.log(`[Sync] Fetching news for topic ID: ${topicId}`);
        // Changed from /v1/topics/ to /v1/cat/ since topics are historical series
        const url = `https://${process.env.RAPIDAPI_HOST}/news/v1/cat/${topicId}`;
        const response = await fetch(url, {
            headers: {
                'x-rapidapi-key': getApiKey(req),
                'x-rapidapi-host': process.env.RAPIDAPI_HOST
            }
        });

        if (!response.ok) {
            console.error(`[Sync] External API failed for topic news: ${response.status}. Returning local cache.`);
            // Fallback to local
            const cached = await TopicNews.find({ topicId }).sort({ createdAt: -1 }).limit(20);
            return res.json({ data: { storyList: cached.map(s => ({ story: s })) }, source: 'local-fallback' });
        }

        const data = await response.json();

        // Cache new stories to DB
        if (data && data.storyList) {
            const stories = data.storyList.filter(item => item.story).map(item => ({
                ...item.story,
                topicId: topicId,
                headline: item.story.hline || item.story.headline,
                imageId: item.story.imageId || (item.story.coverImage ? item.story.coverImage.id : null),
                id: item.story.id
            }));

            for (const story of stories) {
                await TopicNews.findOneAndUpdate({ id: story.id, topicId: topicId }, story, { upsert: true });
            }
            console.log(`[Sync] Cached ${stories.length} topic news items for topic ${topicId}`);
        }

        res.json({ data, source: 'backend-proxy' });
    } catch (err) {
        console.warn(`[Sync] Topic news API request failed for topic ${topicId} (RapidAPI key may be missing). Serving local cache.`);
        const cached = await TopicNews.find({ topicId }).sort({ createdAt: -1 }).limit(20);
        res.json({ data: { storyList: cached.map(s => ({ story: s })) }, source: 'fallback-error' });
    }
});

// ==========================================
//                 USERS API
// ==========================================

router.post('/users/sync', async (req, res) => {
    try {
        const { uid, email, displayName, photoURL } = req.body;

        if (!uid || typeof uid !== 'string' || uid.trim().length < 3 || uid.trim().toLowerCase().startsWith('guest')) {
            return res.status(400).json({ message: 'Valid user UID is required' });
        }
        if (!email || typeof email !== 'string' || !email.includes('@')) {
            return res.status(400).json({ message: 'Valid email is required' });
        }

        const safeUid = uid.trim();
        const safeEmail = email.trim().toLowerCase();
        const safeName = typeof displayName === 'string' ? displayName.trim().slice(0, 80) : '';
        const safePhoto = typeof photoURL === 'string' ? photoURL.trim().slice(0, 500) : '';

        // Upsert user to MongoDB based on Firebase UID
        const user = await User.findOneAndUpdate(
            { uid: safeUid },
            {
                uid: safeUid,
                email: safeEmail,
                displayName: safeName,
                photoURL: safePhoto,
                lastLoginAt: Date.now()
            },
            { new: true, upsert: true }
        );

        res.json({ message: 'User synced successfully', user });
    } catch (err) {
        console.error("[User Sync Error]", err);
        res.status(500).json({ message: err.message });
    }
});

// GET all users (Admin)
router.get('/users', async (req, res) => {
    try {
        const users = await User.find().sort({ createdAt: -1 });
        res.json(users);
    } catch (error) {
        console.error("[Get Users Error]", error);
        res.status(500).json({ message: "Failed to fetch users" });
    }
});

// GET a single user by UID
router.get('/users/:uid', async (req, res) => {
    try {
        const { uid } = req.params;
        const user = await User.findOne({ uid });
        if (!user) return res.status(404).json({ message: "User not found" });
        res.json(user);
    } catch (error) {
        console.error("[Get User Error]", error);
        res.status(500).json({ message: "Failed to fetch user" });
    }
});

// PUT (Update) a user (Admin)
router.put('/users/:uid', async (req, res) => {
    try {
        const { uid } = req.params;
        if (!uid || uid.toLowerCase().startsWith('guest')) {
            return res.status(400).json({ message: "Valid user UID is required" });
        }

        const updates = {};
        if (typeof req.body.displayName === 'string' && req.body.displayName.trim()) {
            updates.displayName = req.body.displayName.trim().slice(0, 80);
        }
        if (typeof req.body.email === 'string' && req.body.email.includes('@')) {
            updates.email = req.body.email.trim().toLowerCase();
        }
        if (Object.keys(updates).length === 0) {
            return res.status(400).json({ message: "No valid fields to update" });
        }

        const user = await User.findOneAndUpdate(
            { uid },
            { $set: updates },
            { new: true }
        );

        if (!user) return res.status(404).json({ message: "User not found" });
        res.json({ message: "User updated successfully", user });
    } catch (error) {
        console.error("[Update User Error]", error);
        res.status(500).json({ message: "Failed to update user" });
    }
});

// DELETE a user (Admin)
router.delete('/users/:uid', async (req, res) => {
    try {
        const { uid } = req.params;

        // Delete user
        const result = await User.findOneAndDelete({ uid });
        if (!result) return res.status(404).json({ message: "User not found" });

        // Delete all favorites associated with the user
        await Favorite.deleteMany({ uid });

        res.json({ message: "User and their favorites deleted successfully" });
    } catch (error) {
        console.error("[Delete User Error]", error);
        res.status(500).json({ message: "Failed to delete user" });
    }
});

// ==========================================
//                 SCHEDULE API
// ==========================================

router.get('/schedule/sync', async (req, res) => {
    try {
        const { type } = req.query; // 'international', 'league', 'domestic', 'women'
        const scheduleType = type || 'international';
        console.log(`[Sync] Fetching schedule for type: ${scheduleType}`);

        const url = `https://${process.env.RAPIDAPI_HOST}/schedule/v1/${scheduleType}`;
        const response = await fetch(url, {
            headers: {
                'x-rapidapi-key': getApiKey(req),
                'x-rapidapi-host': process.env.RAPIDAPI_HOST
            }
        });

        if (!response.ok) {
            console.error(`[Sync] External API failed for schedule: ${response.status}. Trying SportScore fixtures.`);
            try {
                const ssSchedule = await sportscoreService.getScheduleMap();
                if (ssSchedule?.data?.matchScheduleMap?.length > 0) {
                    return res.json({ data: ssSchedule.data, source: ssSchedule.source, attribution: sportscoreService.ATTRIBUTION });
                }
            } catch (ssErr) {
                console.warn('[Sync] SportScore schedule fallback failed:', ssErr.message);
            }
            return res.json({ data: getFallbackSchedule(), source: 'fallback-local' });
        }

        const data = await response.json();

        // Return structured data for UI
        res.json({ data, source: 'backend-proxy' });
    } catch (err) {
        console.warn("[Sync] Schedule API request failed. Trying SportScore fixtures.");
        try {
            const ssSchedule = await sportscoreService.getScheduleMap();
            if (ssSchedule?.data?.matchScheduleMap?.length > 0) {
                return res.json({ data: ssSchedule.data, source: ssSchedule.source, attribution: sportscoreService.ATTRIBUTION });
            }
        } catch (ssErr) {
            console.warn('[Sync] SportScore schedule fallback failed:', ssErr.message);
        }
        res.json({ data: getFallbackSchedule(), source: 'fallback-error' });
    }
});

// Helper function to generate fallback schedule data if RapidAPI fails
function getFallbackSchedule() {
    const today = new Date();
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);

    const formatDate = (date) => date.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });

    return {
        matchScheduleMap: [
            {
                scheduleAdWrapper: {
                    date: formatDate(today),
                    matchScheduleList: [
                        {
                            seriesName: "ICC World Test Championship",
                            matchInfo: [{
                                matchId: 101,
                                team1: { teamName: "India" },
                                team2: { teamName: "Australia" },
                                matchDesc: "1st Test",
                                venueInfo: { ground: "MCG", city: "Melbourne" },
                                startDate: today.getTime().toString()
                            }]
                        }
                    ]
                }
            },
            {
                scheduleAdWrapper: {
                    date: formatDate(tomorrow),
                    matchScheduleList: [
                        {
                            seriesName: "T20 International Series",
                            matchInfo: [{
                                matchId: 102,
                                team1: { teamName: "England" },
                                team2: { teamName: "South Africa" },
                                matchDesc: "3rd T20I",
                                venueInfo: { ground: "Lord's", city: "London" },
                                startDate: tomorrow.getTime().toString()
                            }]
                        }
                    ]
                }
            }
        ]
    };
}

// ==========================================
//                 SPORTSCORE API
// ==========================================

router.get('/sportscore/matches', async (req, res) => {
    try {
        const allowedTypes = ['all', 'live', 'upcoming', 'results'];
        const type = allowedTypes.includes(req.query.type) ? req.query.type : 'all';
        const forceRefresh = req.query.refresh === 'true';

        const result = await sportscoreService.getMatches({ type, forceRefresh });
        let mergedMatches = Array.isArray(result.matches) ? [...result.matches] : [];

        if (type === 'all' || type === 'live') {
            try {
                const cbLive = await liveScorecardService.getLiveMatchFeed();
                if (Array.isArray(cbLive) && cbLive.length > 0) {
                    const cbTeamPairs = new Set(
                        cbLive.map((m) => [
                            (m.team1?.name || '').toLowerCase(),
                            (m.team2?.name || '').toLowerCase()
                        ].sort().join('::'))
                    );
                    const filteredSs = mergedMatches.filter((m) => {
                        const key = [
                            (m.team1?.name || '').toLowerCase(),
                            (m.team2?.name || '').toLowerCase()
                        ].sort().join('::');
                        return !cbTeamPairs.has(key);
                    });
                    const cbFiltered = type === 'live'
                        ? cbLive.filter((m) => m.sportscoreStatus === 'live')
                        : cbLive;
                    mergedMatches = [...cbFiltered, ...filteredSs];
                }
            } catch (cbErr) {
                console.warn('[LiveFeed] Cricbuzz live feed merge skipped:', cbErr.message);
            }
        }

        res.json({
            ...result,
            matches: mergedMatches,
            attribution: sportscoreService.ATTRIBUTION
        });
    } catch (err) {
        console.error('[SportScore] /sportscore/matches error:', err.message);
        res.status(502).json({
            message: 'Unable to fetch live cricket data from SportScore right now. Please try again shortly.',
            error: err.message
        });
    }
});

router.get('/sportscore/match/:slug', async (req, res) => {
    try {
        const result = await sportscoreService.getMatchDetail(req.params.slug);
        if (!result) {
            return res.status(404).json({ message: 'Match not found on SportScore' });
        }
        res.json({
            ...result,
            attribution: sportscoreService.ATTRIBUTION
        });
    } catch (err) {
        console.error('[SportScore] /sportscore/match error:', err.message);
        res.status(502).json({
            message: 'Unable to fetch match details from SportScore.',
            error: err.message
        });
    }
});

router.get('/sportscore/schedule', async (req, res) => {
    try {
        const result = await sportscoreService.getScheduleMap();
        res.json({
            ...result,
            attribution: sportscoreService.ATTRIBUTION
        });
    } catch (err) {
        console.error('[SportScore] /sportscore/schedule error:', err.message);
        res.status(502).json({
            message: 'Unable to fetch upcoming fixtures from SportScore.',
            error: err.message
        });
    }
});

router.get('/sportscore/team/:slug', async (req, res) => {
    try {
        const result = await sportscoreService.getTeamDetail(req.params.slug);
        if (!result) {
            return res.status(404).json({ message: 'Team not found on SportScore' });
        }
        res.json({
            ...result,
            attribution: sportscoreService.ATTRIBUTION
        });
    } catch (err) {
        console.error('[SportScore] /sportscore/team error:', err.message);
        res.status(502).json({
            message: 'Unable to fetch team details from SportScore.',
            error: err.message
        });
    }
});

router.get('/sportscore/search', async (req, res) => {
    try {
        const q = req.query.q || req.query.query || '';
        const result = await sportscoreService.searchAll(q);
        res.json({
            ...result,
            attribution: sportscoreService.ATTRIBUTION
        });
    } catch (err) {
        console.error('[SportScore] /sportscore/search error:', err.message);
        res.status(502).json({
            message: 'Unable to search SportScore data.',
            error: err.message
        });
    }
});

// ==========================================
//                 SCORES API
// ==========================================

function summarizeInningsScores(doc) {
    const innings = doc.json && Array.isArray(doc.json.innings) ? doc.json.innings : null;
    if (!innings || innings.length === 0) return { t1Score: doc.team1?.score || '', t2Score: doc.team2?.score || '' };

    const t1Name = (doc.team1?.name || '').toLowerCase();
    const t2Name = (doc.team2?.name || '').toLowerCase();
    const t1Parts = [];
    const t2Parts = [];

    innings.forEach(inn => {
        let runs = 0;
        let wickets = 0;
        if (Array.isArray(inn.overs)) {
            inn.overs.forEach(over => {
                if (Array.isArray(over.deliveries)) {
                    over.deliveries.forEach(ball => {
                        runs += (ball.runs && ball.runs.total) ? ball.runs.total : 0;
                        if (Array.isArray(ball.wickets)) wickets += ball.wickets.length;
                    });
                }
            });
        }
        const scoreStr = wickets > 0 ? `${runs}/${wickets}` : `${runs}`;
        const innTeam = (inn.team || '').toLowerCase();
        if (t1Name && innTeam === t1Name) {
            t1Parts.push(scoreStr);
        } else if (t2Name && innTeam === t2Name) {
            t2Parts.push(scoreStr);
        }
    });

    return {
        t1Score: doc.team1?.score || t1Parts.join(' & '),
        t2Score: doc.team2?.score || t2Parts.join(' & ')
    };
}

function formatScoreListDoc(doc) {
    const { t1Score, t2Score } = summarizeInningsScores(doc);
    const fallbackDate = doc.startDate || doc.json?.info?.dates?.[0] || doc.createdAt;
    const { json, ...rest } = doc;
    return {
        ...rest,
        startDate: fallbackDate,
        state: doc.state || (doc.source === 'historical' ? 'Complete' : doc.state),
        team1: { ...(doc.team1 || {}), score: t1Score },
        team2: { ...(doc.team2 || {}), score: t2Score }
    };
}

router.get('/scores', async (req, res) => {
    try {
        const { status, source } = req.query;
        const query = {};
        if (status) query.status = { $regex: status, $options: 'i' };
        if (source) query.source = source;
        const limit = status ? 0 : 80;

        // Fetch historical & API scores without sending huge ball-by-ball json blobs
        const rawScores = await Score.find(query)
            .sort({ startDate: -1, createdAt: -1 })
            .limit(limit)
            .lean();

        res.json(rawScores.map(formatScoreListDoc));
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
});


const TEAM_SHORT_NAMES = {
    'rcb': 'Royal Challengers',
    'csk': 'Chennai Super',
    'mi': 'Mumbai Indians',
    'kkr': 'Knight Riders',
    'srh': 'Sunrisers',
    'dc': 'Delhi Capital',
    'pbks': 'Punjab Kings',
    'rr': 'Rajasthan Royals',
    'lsg': 'Lucknow Super Giants',
    'gt': 'Gujarat Titans',
    'ind': 'India',
    'aus': 'Australia',
    'eng': 'England',
    'pak': 'Pakistan',
    'nz': 'New Zealand',
    'sa': 'South Africa',
    'wi': 'West Indies',
    'sl': 'Sri Lanka',
    'ban': 'Bangladesh',
    'afg': 'Afghanistan'
};

router.get('/scores/search', async (req, res) => {
    try {
        const { query } = req.query;
        if (!query) return res.json([]);

        const qLower = query.toLowerCase().trim().replace(/worldcup/g, 'world cup');

        // Split the query into tokens, ignoring common joining words
        const ignoredWords = ['vs', 'v', 'and', '-'];
        const allTokens = qLower.split(/\s+/).filter(word => word.length > 0 && !ignoredWords.includes(word));

        if (allTokens.length === 0) return res.json([]);

        const andConditions = [];
        const normalTokens = [];

        // Pre-parse the tokens to find specific filters like "women" and years (e.g., "2019")
        allTokens.forEach(token => {
            if (token === 'women' || token === 'womens' || token === "women's" || token === 'w') {
                // If "women" is specified, enforce it in the series name or match description
                andConditions.push({
                    $or: [
                        { seriesName: { $regex: 'women', $options: 'i' } },
                        { matchDesc: { $regex: 'women', $options: 'i' } }
                    ]
                });
            } else if (token === 'men' || token === 'mens' || token === "men's" || token === 'm') {
                // If "men" is specified, explicitly EXCLUDE women's matches
                andConditions.push({
                    seriesName: { $not: /women/i },
                    matchDesc: { $not: /women/i }
                });
            } else if (/^\d{4}$/.test(token)) {
                // If a 4-digit year is specified (e.g. 2019), enforce it in the startDate or seriesName
                andConditions.push({
                    $or: [
                        { startDate: { $regex: token } },
                        { seriesName: { $regex: token } },
                        { matchDesc: { $regex: token } }
                    ]
                });
            } else {
                normalTokens.push(token);
            }
        });

        // Ensure every normal token matches *somewhere* in the match document
        normalTokens.forEach(token => {
            const mappedName = TEAM_SHORT_NAMES[token];

            // Use word boundary for very short tokens to avoid "mi" matching "Kotambi"
            const regexQuery = token.length <= 3 ? new RegExp(`\\b${token}\\b`, 'i') : new RegExp(token, 'i');

            const orClauses = [
                { 'team1.name': regexQuery },
                { 'team1.shortName': regexQuery },
                { 'team2.name': regexQuery },
                { 'team2.shortName': regexQuery },
                { seriesName: regexQuery },
                { matchDesc: regexQuery },
                { matchFormat: regexQuery },
                { venue: regexQuery },
                { status: regexQuery }
            ];

            if (mappedName) {
                const mappedRegex = new RegExp(mappedName, 'i');
                orClauses.push({ 'team1.name': mappedRegex });
                orClauses.push({ 'team2.name': mappedRegex });
                orClauses.push({ 'team1.shortName': mappedRegex });
                orClauses.push({ 'team2.shortName': mappedRegex });
            }

            andConditions.push({ $or: orClauses });
        });

        // If no valid conditions resulted (e.g. only stopwords), return empty
        if (andConditions.length === 0) return res.json([]);

        // Limit results to 30 to improve performance avoiding full collection scan on huge database
        const rawResults = await Score.find({
            $and: andConditions
        }).sort({ startDate: -1 }).limit(40).lean();

        const formatted = rawResults.map(formatScoreListDoc);
        // Surface matches with recorded scores first so users immediately see real past match scores
        formatted.sort((a, b) => {
            const hasScoreA = Boolean((a.team1?.score && a.team1.score !== '-') || (a.team2?.score && a.team2.score !== '-'));
            const hasScoreB = Boolean((b.team1?.score && b.team1.score !== '-') || (b.team2?.score && b.team2.score !== '-'));
            if (hasScoreA && !hasScoreB) return -1;
            if (!hasScoreA && hasScoreB) return 1;
            return 0;
        });

        res.json(formatted.slice(0, 30));
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
});

// Get Single Score
router.get('/scores/:matchId', async (req, res) => {
    try {
        console.log(`[API] Fetching details for matchId: ${req.params.matchId}`);

        if (req.params.matchId.startsWith('cb-')) {
            const cbId = req.params.matchId.replace(/^cb-/, '');
            const cbDetail = await liveScorecardService.getCricbuzzMatchDetail(cbId);
            if (cbDetail) {
                return res.json(cbDetail);
            }
        }

        if (req.params.matchId.startsWith('sportscore-')) {
            try {
                const detail = await sportscoreService.getMatchDetail(req.params.matchId);
                if (detail && detail.match) {
                    const matchObj = { ...detail.match };
                    const ssJson = matchObj.json || {};

                    // Prefer descriptive result text (e.g. "Baroda won by 5 wickets") over generic "Finished"
                    if (
                        ssJson.result_text &&
                        (!matchObj.status || /^(finished|ended|complete|completed|final|ft)$/i.test(String(matchObj.status).trim()))
                    ) {
                        matchObj.status = ssJson.result_text;
                    }

                    const hasCompletedInnings =
                        (Array.isArray(ssJson.home_innings) && ssJson.home_innings.length > 0) ||
                        (Array.isArray(ssJson.away_innings) && ssJson.away_innings.length > 0) ||
                        (ssJson.cricket && (ssJson.cricket.home || ssJson.cricket.away));

                    const isCompletedOrStarted =
                        hasCompletedInnings ||
                        /complete|finish|ended|progress|live|result/i.test(`${matchObj.state || ''} ${matchObj.status || ''} ${matchObj.sportscoreStatus || ''}`);

                    const playerScoreCard = await liveScorecardService.getLivePlayerScorecard(
                        matchObj.team1,
                        matchObj.team2
                    );

                    if (Array.isArray(playerScoreCard) && playerScoreCard.length > 0) {
                        matchObj.scoreCard = [...playerScoreCard];
                        // In live 1st innings, also show the bowling/yet-to-bat team's batters with 0 stats
                        if (matchObj.scoreCard.length === 1) {
                            const firstBatName = (matchObj.scoreCard[0].batTeamDetails?.batTeamName || '').toLowerCase();
                            const t1Name = matchObj.team1?.name || ssJson.home || 'Team 1';
                            const t2Name = matchObj.team2?.name || ssJson.away || 'Team 2';
                            const isT1Batting = firstBatName === t1Name.toLowerCase() || (firstBatName && t1Name.toLowerCase().includes(firstBatName));
                            const secondTeamName = isT1Batting ? t2Name : t1Name;
                            const secondLineup = isT1Batting ? ssJson.lineups?.away : ssJson.lineups?.home;

                            let secondPlayers = Array.isArray(secondLineup) && secondLineup.length > 0
                                ? secondLineup.map((p) => ({ id: p.slug || p.id || p.name || p, name: p.name || p }))
                                : [];

                            // Reuse bowlers already listed in inning 1 + historical squad so batters appear cleanly
                            const bowlersFromInn1 = (matchObj.scoreCard[0].bowler || []).map((b) => ({
                                id: b.id || b.name,
                                name: b.name
                            }));
                            if (secondPlayers.length === 0) {
                                const hist = await getHistoricalPlayersForTeam(secondTeamName).catch(() => []);
                                const seen = new Set(bowlersFromInn1.map((b) => String(b.name || '').toLowerCase()));
                                secondPlayers = [...bowlersFromInn1];
                                (hist || []).forEach((p) => {
                                    const key = String(p.name || '').toLowerCase();
                                    if (key && !seen.has(key)) {
                                        seen.add(key);
                                        secondPlayers.push(p);
                                    }
                                });
                            }

                            if (secondPlayers.length > 0) {
                                matchObj.scoreCard.push({
                                    inningsId: 2,
                                    batTeamDetails: { batTeamName: secondTeamName },
                                    scoreDetails: { runs: 0, wickets: 0, overs: 0 },
                                    extras: { total: 0 },
                                    batsman: secondPlayers.slice(0, 11).map((p) => ({
                                        id: p.id || p.name,
                                        name: p.name,
                                        runs: 0,
                                        balls: 0,
                                        fours: 0,
                                        sixes: 0,
                                        strikeRate: '0.00',
                                        outDesc: 'yet to bat'
                                    })),
                                    bowler: []
                                });
                            }
                        }
                    } else if (hasCompletedInnings || isCompletedOrStarted) {
                        // Build complete innings summary cards from every recorded innings (supports Tests, ODIs, T20s, Super Overs)
                        const t1Name = matchObj.team1?.name || ssJson.home || 'Team 1';
                        const t2Name = matchObj.team2?.name || ssJson.away || 'Team 2';
                        const summaryCards = [];

                        const pushInningsList = (list, teamName, superLabel = '') => {
                            if (!Array.isArray(list)) return;
                            list.forEach((inn, idx) => {
                                if (!inn) return;
                                const isSuper = Boolean(inn.super_over);
                                const innLabel = isSuper
                                    ? `${teamName} (Super Over)`
                                    : list.length > 1
                                        ? `${teamName} (Inning ${idx + 1})`
                                        : `${teamName}${superLabel}`;
                                summaryCards.push({
                                    inningsId: summaryCards.length + 1,
                                    batTeamDetails: { batTeamName: innLabel },
                                    scoreDetails: {
                                        runs: inn.runs ?? 0,
                                        wickets: inn.wickets ?? 0,
                                        overs: inn.overs ?? ''
                                    },
                                    extras: { total: 0 },
                                    batsman: [],
                                    bowler: []
                                });
                            });
                        };

                        if (Array.isArray(ssJson.home_innings) && ssJson.home_innings.length > 0) {
                            pushInningsList(ssJson.home_innings, t1Name);
                        } else if (ssJson.cricket?.home) {
                            pushInningsList([ssJson.cricket.home], t1Name);
                        }

                        if (Array.isArray(ssJson.away_innings) && ssJson.away_innings.length > 0) {
                            pushInningsList(ssJson.away_innings, t2Name);
                        } else if (ssJson.cricket?.away) {
                            pushInningsList([ssJson.cricket.away], t2Name);
                        }

                        if (summaryCards.length > 0) {
                            matchObj.scoreCard = summaryCards;
                        }
                    } else {
                        // Truly upcoming or pre-match: populate both teams' squad players with 0 stats
                        const t1Name = matchObj.team1?.name || '';
                        const t2Name = matchObj.team2?.name || '';
                        const lineups = ssJson.lineups;
                        const buildUpcomingInning = async (teamName, lineupList) => {
                            let players = Array.isArray(lineupList) && lineupList.length > 0
                                ? lineupList.map((p) => ({ id: p.slug || p.id || p.name || p, name: p.name || p }))
                                : [];

                            if (players.length === 0 && teamName) {
                                const hist = await getHistoricalPlayersForTeam(teamName).catch(() => []);
                                players = (hist || []).slice(0, 11);
                            }

                            if (players.length === 0) return null;
                            return {
                                batTeamDetails: { batTeamName: teamName },
                                scoreDetails: { runs: 0, wickets: 0, overs: 0 },
                                extras: { total: 0 },
                                batsman: players.slice(0, 11).map((p) => ({
                                    id: p.id || p.name,
                                    name: p.name,
                                    runs: 0,
                                    balls: 0,
                                    fours: 0,
                                    sixes: 0,
                                    strikeRate: '0.00',
                                    outDesc: 'yet to bat'
                                })),
                                bowler: []
                            };
                        };

                        const [inn1, inn2] = await Promise.all([
                            buildUpcomingInning(t1Name, lineups?.home),
                            buildUpcomingInning(t2Name, lineups?.away)
                        ]);
                        const upcomingCards = [inn1, inn2].filter(Boolean);
                        if (upcomingCards.length > 0) {
                            matchObj.scoreCard = upcomingCards;
                        }
                    }
                    // Persist live/completed match snapshot to MongoDB so it remains searchable in the future
                    if (hasCompletedInnings || isCompletedOrStarted) {
                        Score.findOneAndUpdate(
                            { matchId: req.params.matchId },
                            {
                                $set: {
                                    matchId: req.params.matchId,
                                    seriesName: matchObj.seriesName,
                                    matchDesc: matchObj.matchDesc,
                                    matchFormat: matchObj.matchFormat,
                                    startDate: matchObj.startDate,
                                    state: matchObj.state,
                                    status: matchObj.status,
                                    venue: matchObj.venue,
                                    source: 'sportscore',
                                    team1: matchObj.team1,
                                    team2: matchObj.team2,
                                    json: ssJson
                                }
                            },
                            { upsert: true }
                        ).catch((saveErr) => {
                            console.warn(`[API] Could not persist match ${req.params.matchId}:`, saveErr.message);
                        });
                    }

                    return res.json(matchObj);
                }
            } catch (ssErr) {
                console.warn(`[API] SportScore detail fetch failed for ${req.params.matchId}:`, ssErr.message);
            }
        }

        const score = await Score.findOne({ matchId: req.params.matchId });

        let result = score ? score.toObject() : { matchId: req.params.matchId, source: 'file-only' };

        // On-Demand File Read Strategy
        if (!result.json) {
            const path = require('path');
            const fs = require('fs');
            const jsonPath = path.join(__dirname, '../uploads/all_json(2)', `${req.params.matchId}.json`);

            if (fs.existsSync(jsonPath)) {
                console.log(`[API] Found JSON on disk for ${req.params.matchId}, serving on-demand.`);
                try {
                    const fileData = fs.readFileSync(jsonPath, 'utf-8');
                    const parsed = JSON.parse(fileData);
                    result.json = parsed;

                    if (!result.seriesName && parsed.info) {
                        result.seriesName = parsed.info.event?.name;
                        result.matchDesc = parsed.info.match_type_number ? `${parsed.info.match_type} #${parsed.info.match_type_number}` : 'Match Details';
                        result.venue = parsed.info.venue;
                        result.startDate = parsed.info.dates?.[0];
                        result.status = parsed.info.outcome?.winner ? `${parsed.info.outcome.winner} won` : 'Result unavailable';
                        result.team1 = { name: parsed.info.teams?.[0] };
                        result.team2 = { name: parsed.info.teams?.[1] };
                    }
                } catch (readErr) {
                    console.error(`[API] Error reading file: ${readErr.message}`);
                }
            } else {
                console.log(`[API] No local JSON file for ${req.params.matchId}`);
            }
        }

        if (result.json || score) {
            res.json(result);
        } else {
            res.status(404).json({ message: 'Match not found' });
        }

    } catch (err) {
        res.status(500).json({ message: err.message });
    }
});

// ==========================================
//                 ADMIN SCORES API
// ==========================================

// GET all matches for admin
router.get('/scores/admin/all', async (req, res) => {
    try {
        const scores = await Score.find().sort({ createdAt: -1 });
        res.json(scores);
    } catch (err) {
        console.error("Admin Get Scores Error:", err.message);
        res.status(500).json({ message: "Failed to fetch matches" });
    }
});

// POST add a new match
router.post('/scores/admin/add', async (req, res) => {
    try {
        const newScore = new Score(req.body);
        await newScore.save();
        res.status(201).json({ message: "Match created successfully", match: newScore });
    } catch (err) {
        console.error("Admin Add Score Error:", err.message);
        res.status(500).json({ message: "Failed to create match" });
    }
});

// POST upload match JSON
router.post('/scores/admin/upload-json', async (req, res) => {
    try {
        const { jsonData } = req.body;
        if (!jsonData) return res.status(400).json({ message: "No JSON data provided" });

        const parsed = typeof jsonData === 'string' ? JSON.parse(jsonData) : jsonData;

        if (!parsed.info) {
            return res.status(400).json({ message: "Invalid Match JSON format. Missing 'info' object." });
        }

        // Generate a matchId if not present somewhere, or use a manual timestamp
        const matchId = parsed.info.registry?.people ? Object.keys(parsed.info.registry.people)[0] + '-' + Date.now() : 'uploaded-' + Date.now();

        const scoreObj = {
            matchId: matchId,
            seriesName: parsed.info.event?.name || 'Uploaded Series',
            matchDesc: parsed.info.match_type_number ? `${parsed.info.match_type} #${parsed.info.match_type_number}` : (parsed.info.match_type || 'Match Details'),
            matchFormat: parsed.info.match_type || 'Unknown',
            startDate: parsed.info.dates?.[0] || new Date().toISOString().split('T')[0],
            venue: parsed.info.venue || 'Unknown Venue',
            status: parsed.info.outcome?.winner ? `${parsed.info.outcome.winner} won` : (parsed.info.outcome?.result || 'Result unavailable'),
            source: 'historical',
            team1: {
                name: parsed.info.teams?.[0] || 'Team 1',
                shortName: parsed.info.teams?.[0]?.substring(0, 3).toUpperCase() || 'TM1',
                score: ''
            },
            team2: {
                name: parsed.info.teams?.[1] || 'Team 2',
                shortName: parsed.info.teams?.[1]?.substring(0, 3).toUpperCase() || 'TM2',
                score: ''
            },
            json: parsed
        };

        const newScore = await Score.findOneAndUpdate(
            { matchId: scoreObj.matchId },
            { $set: scoreObj },
            { new: true, upsert: true }
        );

        res.status(201).json({ message: "Match JSON uploaded successfully", match: newScore });
    } catch (err) {
        console.error("Admin Upload JSON Error:", err.message);
        res.status(500).json({ message: "Failed to process JSON upload" });
    }
});

// PUT update an existing match
router.put('/scores/admin/:matchId', async (req, res) => {
    try {
        const { matchId } = req.params;
        const updatedScore = await Score.findOneAndUpdate(
            { matchId },
            { $set: req.body },
            { new: true }
        );
        if (!updatedScore) return res.status(404).json({ message: "Match not found" });
        res.json({ message: "Match updated successfully", match: updatedScore });
    } catch (err) {
        console.error("Admin Update Score Error:", err.message);
        res.status(500).json({ message: "Failed to update match" });
    }
});

// DELETE a match
router.delete('/scores/admin/:matchId', async (req, res) => {
    try {
        const { matchId } = req.params;
        const result = await Score.findOneAndDelete({ matchId });
        if (!result) return res.status(404).json({ message: "Match not found" });
        res.json({ message: "Match deleted successfully" });
    } catch (err) {
        console.error("Admin Delete Score Error:", err.message);
        res.status(500).json({ message: "Failed to delete match" });
    }
});

// ==========================================
//                 VIDEOS API (CricZone Media)
// ==========================================

router.get('/videos', videoController.getVideos);
router.get('/videos/admin/list', videoController.requireAdmin, videoController.getAdminVideos);
router.patch('/videos/admin/:videoId', videoController.requireAdmin, videoController.updateAdminVideo);
router.post('/videos/admin/sync', videoController.requireAdmin, videoController.triggerAdminVideoSync);

router.get('/videos/feed', async (req, res) => {
    try {
        const { channelId, playlistId } = req.query;
        const targetChannel = channelId || 'UCSRQXk5yErn4e14vN76upOw';
        let rssUrl;

        if (playlistId) {
            rssUrl = `https://www.youtube.com/feeds/videos.xml?playlist_id=${playlistId}`;
        } else {
            rssUrl = `https://www.youtube.com/feeds/videos.xml?channel_id=${targetChannel}`;
        }

        console.log(`[Video Feed] Fetching: ${rssUrl}`);
        const response = await fetch(rssUrl, {
            headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36' }
        });

        if (!response.ok) {
            console.warn(`[Video Feed] RSS Failed (${response.status}). Attempting scrape fallback...`);
            const scrapedVideos = await scrapeChannelVideos(targetChannel);
            if (scrapedVideos.length > 0) return res.json(scrapedVideos);

            throw new Error(`Failed to fetch YouTube RSS: ${response.status} ${response.statusText}`);
        }

        const xmlText = await response.text();
        const entryRegex = /<entry>([\s\S]*?)<\/entry>/g;
        let match;
        const videos = [];

        while ((match = entryRegex.exec(xmlText)) !== null) {
            const entry = match[1];
            const idMatch = /<yt:videoId>(.*?)<\/yt:videoId>/.exec(entry);
            const titleMatch = /<title>(.*?)<\/title>/.exec(entry);
            const pubMatch = /<published>(.*?)<\/published>/.exec(entry);
            const authorMatch = /<name>(.*?)<\/name>/.exec(entry);

            if (idMatch && titleMatch) {
                const title = titleMatch[1];
                if (!title.toLowerCase().includes('#shorts')) {
                    videos.push({
                        id: idMatch[1],
                        title: title,
                        thumbnail: `https://i.ytimg.com/vi/${idMatch[1]}/maxresdefault.jpg`,
                        channelTitle: authorMatch ? authorMatch[1] : 'Unknown',
                        publishTime: pubMatch ? new Date(pubMatch[1]) : new Date(),
                        description: 'live-feed'
                    });
                }
            }
        }
        res.json(videos);
    } catch (err) {
        console.error("[Video Feed] Error:", err.message);
        res.status(500).json({ message: err.message });
    }
});

router.get('/videos/search/remote', async (req, res) => {
    try {
        const { q } = req.query;
        if (!q) return res.json([]);

        const searchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`;

        const response = await fetch(searchUrl, {
            headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36' }
        });
        const html = await response.text();

        const jsonMatch = /var ytInitialData = ({.*?});/.exec(html);
        const videos = [];

        if (jsonMatch && jsonMatch[1]) {
            const data = JSON.parse(jsonMatch[1]);
            const contents = data.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer?.contents[0]?.itemSectionRenderer?.contents;

            if (contents) {
                contents.forEach(item => {
                    const video = item.videoRenderer;
                    if (video) {
                        const title = video.title?.runs[0]?.text || 'No Title';
                        if (title.toLowerCase().includes('#shorts')) return;

                        videos.push({
                            id: video.videoId,
                            title: title,
                            thumbnail: video.thumbnail?.thumbnails[video.thumbnail.thumbnails.length - 1]?.url,
                            channelTitle: video.ownerText?.runs[0]?.text || 'Unknown',
                            publishTime: video.publishedTimeText?.simpleText || '',
                            description: 'search-result'
                        });
                    }
                });
            }
        }
        res.json(videos.slice(0, 40));
    } catch (err) {
        console.error("[Remote Search] Error:", err.message);
        res.json([]);
    }
});

async function scrapeChannelVideos(channelId) {
    try {
        const url = `https://www.youtube.com/channel/${channelId}/videos`;
        console.log(`[Scrape] Fetching ${url}`);
        const response = await fetch(url, {
            headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36' }
        });
        const text = await response.text();
        const jsonMatch = /var ytInitialData = ({.*?});/.exec(text);
        if (!jsonMatch) return [];

        const data = JSON.parse(jsonMatch[1]);
        const tabs = data.contents?.twoColumnBrowseResultsRenderer?.tabs;
        const videosTab = tabs?.find(t => t.tabRenderer?.content?.richGridRenderer);
        const contents = videosTab?.tabRenderer?.content?.richGridRenderer?.contents;

        if (!contents) return [];

        return contents.map(item => {
            const video = item.richItemRenderer?.content?.videoRenderer;
            if (!video) return null;
            return {
                id: video.videoId,
                title: video.title?.runs[0]?.text || 'No Title',
                thumbnail: video.thumbnail?.thumbnails[video.thumbnail.thumbnails.length - 1]?.url,
                channelTitle: video.ownerText?.runs[0]?.text || 'Unknown',
                publishTime: video.publishedTimeText?.simpleText || '',
                description: 'scraped-fallback'
            };
        }).filter(Boolean);
    } catch (e) {
        console.error("[Scrape] Failed", e.message);
        return [];
    }
}

router.get('/videos/:videoId', videoController.getVideoById);

// ==========================================
//                 PLAYERS API
// ==========================================

function matchesPlayerName(candidate, queryName) {
    if (!candidate || !queryName) return false;
    const c = candidate.trim().toLowerCase();
    const q = queryName.trim().toLowerCase();
    if (c === q || c.includes(q) || q.includes(c)) return true;

    // Match full name like "Joe Root" -> "JE Root" or "Virat Kohli" -> "V Kohli"
    const qParts = q.split(/\s+/).filter(Boolean);
    const cParts = c.split(/\s+/).filter(Boolean);
    if (qParts.length >= 2 && cParts.length >= 2) {
        const qLast = qParts[qParts.length - 1];
        const cLast = cParts[cParts.length - 1];
        if (qLast === cLast && qParts[0][0] === cParts[0][0]) {
            return true;
        }
    }
    return false;
}

const fs = require('fs');
const path = require('path');

let archivePlayersIndex = null; // Map<teamNameLower, { teamName, players: Set<string> }>
let archiveIndexPromise = null;

function getArchiveTeamPlayersIndex() {
    if (archivePlayersIndex) return Promise.resolve(archivePlayersIndex);
    if (archiveIndexPromise) return archiveIndexPromise;

    archiveIndexPromise = (async () => {
        const index = new Map();
        try {
            const dir = path.join(__dirname, '../uploads/all_json(2)');
            if (!fs.existsSync(dir)) {
                archivePlayersIndex = index;
                return index;
            }
            const files = fs.readdirSync(dir)
                .filter(f => f.endsWith('.json'))
                .sort((a, b) => (parseInt(b, 10) || 0) - (parseInt(a, 10) || 0))
                .slice(0, 800);

            for (const f of files) {
                try {
                    const raw = fs.readFileSync(path.join(dir, f), 'utf8');
                    const parsed = JSON.parse(raw);
                    const playersObj = parsed?.info?.players;
                    if (!playersObj || typeof playersObj !== 'object') continue;
                    const gender = (parsed?.info?.gender || 'male').toLowerCase();
                    for (const [teamName, list] of Object.entries(playersObj)) {
                        if (!Array.isArray(list)) continue;
                        const isFemaleTeam = gender === 'female' || teamName.toLowerCase().includes('women');
                        const key = `${teamName.toLowerCase()}::${isFemaleTeam ? 'female' : 'male'}`;
                        if (!index.has(key)) {
                            index.set(key, { teamName, isFemale: isFemaleTeam, players: new Set() });
                        }
                        const entry = index.get(key);
                        list.forEach(p => { if (p) entry.players.add(p); });
                    }
                } catch {}
            }
            console.log(`[Archive Index] Indexed ${index.size} teams from recent match JSON files`);
        } catch (err) {
            console.warn('[Archive Index] Failed:', err.message);
        }
        archivePlayersIndex = index;
        return index;
    })();

    return archiveIndexPromise;
}

const TEAM_NAME_ALIASES = {
    'united states': ['united states', 'united states of america', 'usa'],
    'united arab emirates': ['united arab emirates', 'uae'],
    'papua new guinea': ['papua new guinea', 'png']
};

async function getHistoricalPlayersForTeam(teamId) {
    const clean = String(teamId || '').replace(/-/g, ' ').trim();
    if (!clean) return [];
    const cleanLower = clean.toLowerCase();
    const wantsWomen = cleanLower.includes('women');
    const baseCleanLower = cleanLower.replace(/\bwomen\b/g, '').trim();
    const aliases = TEAM_NAME_ALIASES[baseCleanLower] || [baseCleanLower];
    const escapedAliases = aliases.map(a => a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    const exactRegex = new RegExp(`^(${escapedAliases.join('|')})(?:\\s+women)?$`, 'i');
    const partialRegex = new RegExp(escapedAliases.join('|'), 'i');

    const docs = await Score.find({
        source: 'historical',
        $or: [{ 'team1.name': exactRegex }, { 'team2.name': exactRegex }, { 'team1.name': partialRegex }, { 'team2.name': partialRegex }]
    }).sort({ startDate: -1 }).select('json.info.players json.info.gender team1.name team2.name').lean();

    const playerSet = new Map();
    docs.forEach(doc => {
        const playersByTeam = doc.json?.info?.players;
        if (!playersByTeam || typeof playersByTeam !== 'object') return;
        const docGender = (doc.json?.info?.gender || '').toLowerCase();
        Object.entries(playersByTeam).forEach(([teamName, list]) => {
            const teamIsFemale = docGender === 'female' || teamName.toLowerCase().includes('women');
            if (wantsWomen !== teamIsFemale) return;
            if (exactRegex.test(teamName) || partialRegex.test(teamName)) {
                (Array.isArray(list) ? list : []).forEach(pName => {
                    if (pName && !playerSet.has(pName)) {
                        playerSet.set(pName, {
                            id: pName,
                            name: pName,
                            intlTeam: wantsWomen ? `${teamName.replace(/\s+women$/i, '')} Women` : teamName,
                            role: 'Squad Player'
                        });
                    }
                });
            }
        });
    });

    // Also merge from all_json(2) recent match index
    const archiveIndex = await getArchiveTeamPlayersIndex();
    for (const [, entry] of archiveIndex.entries()) {
        if (wantsWomen !== !!entry.isFemale) continue;
        if (exactRegex.test(entry.teamName) || partialRegex.test(entry.teamName)) {
            entry.players.forEach(pName => {
                if (pName && !playerSet.has(pName)) {
                    playerSet.set(pName, {
                        id: pName,
                        name: pName,
                        intlTeam: wantsWomen ? `${entry.teamName.replace(/\s+women$/i, '')} Women` : entry.teamName,
                        role: 'Squad Player'
                    });
                }
            });
        }
    }

    // Also merge SportScore team squad if provided
    try {
        const ssTeam = await sportscoreService.getTeamDetail(teamId);
        if (ssTeam && Array.isArray(ssTeam.squad)) {
            ssTeam.squad.forEach(p => {
                const pName = p.name || p;
                if (pName && !playerSet.has(pName)) {
                    playerSet.set(pName, {
                        id: p.slug || pName,
                        name: pName,
                        intlTeam: ssTeam.team?.name || clean,
                        role: p.position || 'Squad Player'
                    });
                }
            });
        }
    } catch {}

    // Attach cached photos from MongoDB Player collection if available
    const names = Array.from(playerSet.keys());
    if (names.length > 0) {
        const cachedPlayers = await Player.find({
            $or: [{ id: { $in: names } }, { name: { $in: names } }]
        }).select('id name imageId').lean();
        const photoMap = new Map();
        cachedPlayers.forEach(cp => {
            if (cp.imageId) {
                photoMap.set(cp.id, cp.imageId);
                photoMap.set(cp.name, cp.imageId);
            }
        });
        playerSet.forEach((val, key) => {
            if (photoMap.has(key)) val.imageId = photoMap.get(key);
        });
    }

    return Array.from(playerSet.values()).sort((a, b) => a.name.localeCompare(b.name));
}

async function getHistoricalPlayerProfile(idOrName, queryName = '') {
    const lookup = (queryName || idOrName || '').trim();
    if (!lookup || /^\d+$/.test(lookup)) return null;

    const docs = await Score.find({ source: 'historical', 'json.innings': { $exists: true } })
        .sort({ startDate: -1 })
        .limit(200)
        .select('matchId seriesName matchFormat startDate team1.name team2.name json.info json.innings')
        .lean();

    const teamsSet = new Set();
    const battingRows = [];
    const bowlingRows = [];
    let matchedName = lookup;
    let totalRuns = 0;
    let totalWickets = 0;
    let matchesCount = 0;

    docs.forEach(doc => {
        const info = doc.json?.info || {};
        const playersObj = info.players || {};
        let playerInMatch = null;

        Object.entries(playersObj).forEach(([teamName, list]) => {
            if (Array.isArray(list)) {
                const found = list.find(p => matchesPlayerName(p, lookup));
                if (found) {
                    playerInMatch = found;
                    matchedName = found;
                    teamsSet.add(teamName);
                }
            }
        });

        if (!playerInMatch && !Array.isArray(doc.json?.innings)) return;

        const matchLabel = `${doc.team1?.name || 'T1'} vs ${doc.team2?.name || 'T2'} (${info.dates?.[0] || ''})`;
        const format = info.match_type || doc.matchFormat || 'CRICKET';
        let participated = !!playerInMatch;

        (doc.json?.innings || []).forEach(inn => {
            let runs = 0, balls = 0, fours = 0, sixes = 0, batted = false;
            let bowlBalls = 0, bowlRuns = 0, wickets = 0, bowled = false;

            (inn.overs || []).forEach(ov => {
                (ov.deliveries || []).forEach(ball => {
                    if (matchesPlayerName(ball.batter, lookup)) {
                        batted = true;
                        participated = true;
                        matchedName = ball.batter;
                        const bRuns = ball.runs?.batter || 0;
                        runs += bRuns;
                        if (!ball.extras || !ball.extras.wides) balls++;
                        if (bRuns === 4) fours++;
                        if (bRuns === 6) sixes++;
                    }
                    if (matchesPlayerName(ball.bowler, lookup)) {
                        bowled = true;
                        participated = true;
                        matchedName = ball.bowler;
                        let cRuns = ball.runs?.batter || 0;
                        if (ball.extras) {
                            if (ball.extras.wides) cRuns += ball.extras.wides;
                            if (ball.extras.noballs) cRuns += ball.extras.noballs;
                        }
                        bowlRuns += cRuns;
                        if (!ball.extras || (!ball.extras.wides && !ball.extras.noballs)) bowlBalls++;
                        if (Array.isArray(ball.wickets)) {
                            ball.wickets.forEach(w => {
                                if (w.kind !== 'run out') wickets++;
                            });
                        }
                    }
                });
            });

            if (batted) {
                totalRuns += runs;
                const sr = balls > 0 ? ((runs / balls) * 100).toFixed(1) : '0.0';
                battingRows.push({ values: [matchLabel, format, String(runs), String(balls), String(fours), String(sixes), sr] });
            }
            if (bowled) {
                totalWickets += wickets;
                const overs = `${Math.floor(bowlBalls / 6)}.${bowlBalls % 6}`;
                const econ = bowlBalls > 0 ? (bowlRuns / (bowlBalls / 6)).toFixed(2) : '0.00';
                bowlingRows.push({ values: [matchLabel, format, overs, String(bowlRuns), String(wickets), econ] });
            }
        });

        if (participated) matchesCount++;
    });

    if (matchesCount === 0) return null;

    return {
        id: idOrName,
        name: matchedName,
        intlTeam: Array.from(teamsSet).join(', '),
        teamNameIds: Array.from(teamsSet).map(t => ({ teamName: t })),
        bio: `<p><strong>${matchedName}</strong> — Recorded in <strong>${matchesCount}</strong> historical matches in the CricZone archive (${totalRuns} runs, ${totalWickets} wickets).</p>`,
        recentBatting: battingRows.length > 0 ? {
            headers: ['Match', 'Format', 'Runs', 'Balls', '4s', '6s', 'SR'],
            rows: battingRows.slice(0, 15)
        } : null,
        recentBowling: bowlingRows.length > 0 ? {
            headers: ['Match', 'Format', 'Overs', 'Runs', 'Wickets', 'Econ'],
            rows: bowlingRows.slice(0, 15)
        } : null
    };
}

const wikiPlayerCache = new Map();

async function fetchWikidataDetails(wikibaseItem, headers) {
    if (!wikibaseItem || !/^Q\d+$/i.test(wikibaseItem)) return {};
    try {
        const entityUrl = `https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${encodeURIComponent(wikibaseItem)}&props=claims&format=json`;
        const resp = await fetch(entityUrl, { headers });
        if (!resp.ok) return {};
        const data = await resp.json();
        const claims = data?.entities?.[wikibaseItem]?.claims || {};

        let dob = null;
        const dobRaw = claims.P569?.[0]?.mainsnak?.datavalue?.value?.time;
        if (dobRaw) {
            const m = String(dobRaw).match(/^\+?(\d{4})-(\d{2})-(\d{2})/);
            if (m) {
                const year = parseInt(m[1], 10);
                const month = parseInt(m[2], 10);
                const day = parseInt(m[3], 10);
                const d = new Date(Date.UTC(year, month - 1, day));
                if (!isNaN(d.getTime())) {
                    const now = new Date();
                    let age = now.getUTCFullYear() - year;
                    const monthDiff = now.getUTCMonth() - (month - 1);
                    if (monthDiff < 0 || (monthDiff === 0 && now.getUTCDate() < day)) {
                        age -= 1;
                    }
                    const formatted = d.toLocaleDateString('en-US', {
                        month: 'short',
                        day: 'numeric',
                        year: 'numeric',
                        timeZone: 'UTC'
                    });
                    dob = age > 0 && age < 120 ? `${formatted} (${age} years)` : formatted;
                }
            }
        }

        const birthPlaceId = claims.P19?.[0]?.mainsnak?.datavalue?.value?.id;
        const countryId = claims.P27?.[0]?.mainsnak?.datavalue?.value?.id;
        const bowlingId = claims.P2545?.[0]?.mainsnak?.datavalue?.value?.id;

        const labelIds = [birthPlaceId, countryId, bowlingId].filter(Boolean);
        let labelsMap = {};
        if (labelIds.length > 0) {
            const lblUrl = `https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${encodeURIComponent(labelIds.join('|'))}&props=labels&languages=en&format=json`;
            const lblResp = await fetch(lblUrl, { headers });
            if (lblResp.ok) {
                const lblData = await lblResp.json();
                for (const id of labelIds) {
                    const val = lblData?.entities?.[id]?.labels?.en?.value;
                    if (val) labelsMap[id] = val;
                }
            }
        }

        return {
            DoBFormat: dob,
            birthPlace: birthPlaceId ? (labelsMap[birthPlaceId] || null) : null,
            country: countryId ? (labelsMap[countryId] || null) : null,
            bowlingStyle: bowlingId ? (labelsMap[bowlingId] || null) : null
        };
    } catch (err) {
        console.warn(`[Wikidata] Failed for ${wikibaseItem}:`, err.message);
        return {};
    }
}

async function fetchPlayerWikiInfo(playerName, fallbackName = '') {
    const queryTarget = (fallbackName || playerName || '').trim();
    if (!queryTarget) return { imageUrl: null, bio: null, fullName: null };

    const cacheKey = queryTarget.toLowerCase();
    if (wikiPlayerCache.has(cacheKey)) {
        return wikiPlayerCache.get(cacheKey);
    }

    const headers = { 'User-Agent': 'CricZone/1.0 (https://www.criczone.space)' };
    const fetchSummary = async (title) => {
        const url = `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title.replace(/\s+/g, '_'))}`;
        const r = await fetch(url, { headers });
        if (!r.ok) return null;
        const d = await r.json();
        if (!d || d.type === 'disambiguation') return null;
        return d;
    };

    try {
        let summary = await fetchSummary(queryTarget);
        const targetParts = queryTarget.toLowerCase().split(/\s+/).filter(Boolean);
        const lastName = targetParts[targetParts.length - 1] || '';

        if (!summary || (!summary.thumbnail?.source && !(summary.extract || '').toLowerCase().includes('cricket'))) {
            const searchWikiTitle = async (qStr) => {
                const searchUrl = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(qStr)}&srlimit=3&format=json`;
                const sr = await fetch(searchUrl, { headers });
                if (!sr.ok) return null;
                const sd = await sr.json();
                const hits = sd?.query?.search || [];
                const matchedHit = hits.find(h => !lastName || h.title.toLowerCase().includes(lastName));
                return matchedHit ? matchedHit.title : null;
            };

            let resolvedTitle = await searchWikiTitle(`${queryTarget} cricketer`);
            if (!resolvedTitle && lastName && targetParts.length > 1) {
                resolvedTitle = await searchWikiTitle(`${lastName} cricketer`);
            }
            if (resolvedTitle) {
                const resolvedSummary = await fetchSummary(resolvedTitle);
                if (resolvedSummary) summary = resolvedSummary;
            }
        }

        const wikidata = await fetchWikidataDetails(summary?.wikibase_item, headers);

        const result = {
            imageUrl: summary?.thumbnail?.source || null,
            bio: summary?.extract_html || (summary?.extract ? `<p>${summary.extract}</p>` : null),
            fullName: summary?.title ? summary.title.replace(/\s*\(cricketer\)$/i, '') : null,
            DoBFormat: wikidata.DoBFormat || null,
            birthPlace: wikidata.birthPlace || null,
            country: wikidata.country || null,
            bowlingStyle: wikidata.bowlingStyle || null,
            description: summary?.description || null
        };
        wikiPlayerCache.set(cacheKey, result);
        return result;
    } catch (err) {
        console.warn(`[Wiki] Failed to fetch info for ${queryTarget}:`, err.message);
        return { imageUrl: null, bio: null, fullName: null };
    }
}

router.get('/players/sync', async (req, res) => {
    const { id, name: queryName } = req.query;
    if (!id) return res.status(400).json({ message: "Player ID is required" });

    try {
        const cleanName = typeof queryName === 'string' ? queryName.trim() : '';
        const nameRegex = cleanName
            ? new RegExp(`^${cleanName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i')
            : null;

        // 1. Check MongoDB Player collection by ID first, then by exact player name so
        //    clicking the same player from Rankings and Teams always opens the same profile.
        let cached = await Player.findOne({ id: id.toString() }).lean();
        if (nameRegex) {
            const byName = await Player.findOne({
                name: nameRegex,
                stats: { $exists: true, $ne: null },
                imageId: { $regex: /^https?:\/\//i }
            }).lean();
            if (byName) {
                cached = byName;
            } else if (!cached || !cached.stats || !cached.bio) {
                const byNameAny = await Player.findOne({ name: nameRegex, stats: { $exists: true, $ne: null } }).lean();
                if (byNameAny) cached = byNameAny;
            }
        }
        // Only serve from cache immediately if it already has DOB (Wikidata-enriched)
        if (
            cached &&
            cached.stats &&
            cached.bio &&
            cached.stats.DoBFormat &&
            !String(cached.stats?.bio || '').includes('stable data fallback')
        ) {
            return res.json({ data: cached.stats || cached, source: 'local-db' });
        }

        // 2. Check historical matches archive in MongoDB for real player stats (canonical by name/id)
        const historicalProfile = await getHistoricalPlayerProfile(id, cleanName);
        if (historicalProfile) {
            const wiki = await fetchPlayerWikiInfo(historicalProfile.name, cleanName);
            const enriched = {
                ...historicalProfile,
                name: wiki.fullName || historicalProfile.name,
                faceImageId: wiki.imageUrl || (cached?.imageId && String(cached.imageId).startsWith('http') ? cached.imageId : null),
                imageId: wiki.imageUrl || (cached?.imageId && String(cached.imageId).startsWith('http') ? cached.imageId : null),
                DoBFormat: wiki.DoBFormat || historicalProfile.DoBFormat || cached?.stats?.DoBFormat || null,
                birthPlace: wiki.birthPlace || historicalProfile.birthPlace || cached?.stats?.birthPlace || null,
                intlTeam: historicalProfile.intlTeam || wiki.country || null,
                bowl: historicalProfile.bowl || wiki.bowlingStyle || null,
                role: historicalProfile.role || wiki.description || null,
                bio: [wiki.bio, historicalProfile.bio].filter(Boolean).join('')
            };

            await Player.findOneAndUpdate(
                { id: id.toString() },
                {
                    id: id.toString(),
                    name: enriched.name,
                    imageId: enriched.imageId,
                    intlTeam: enriched.intlTeam,
                    bio: enriched.bio,
                    stats: enriched,
                    lastUpdated: new Date()
                },
                { upsert: true }
            ).catch(() => {});

            return res.json({ data: enriched, source: 'historical-archive' });
        }

        // 3. If not in historical archive, try Wikipedia + Wikidata profile for ranked/known players
        if (cleanName) {
            const wiki = await fetchPlayerWikiInfo(cleanName);
            if (wiki.imageUrl || wiki.bio || wiki.DoBFormat) {
                const wikiProfile = {
                    id: id.toString(),
                    name: wiki.fullName || cleanName,
                    faceImageId: wiki.imageUrl || null,
                    imageId: wiki.imageUrl || null,
                    DoBFormat: wiki.DoBFormat || null,
                    birthPlace: wiki.birthPlace || null,
                    intlTeam: wiki.country || null,
                    bowl: wiki.bowlingStyle || null,
                    role: wiki.description || null,
                    bio: wiki.bio || 'No biography available.'
                };
                await Player.findOneAndUpdate(
                    { id: id.toString() },
                    {
                        id: id.toString(),
                        name: wikiProfile.name,
                        imageId: wikiProfile.imageId,
                        intlTeam: wikiProfile.intlTeam,
                        bio: wikiProfile.bio,
                        stats: wikiProfile,
                        lastUpdated: new Date()
                    },
                    { upsert: true }
                ).catch(() => {});
                return res.json({ data: wikiProfile, source: 'wikipedia-wikidata' });
            }
        }

        // 4. Only call RapidAPI if configured on backend
        const apiKey = getApiKey(req);
        if (!process.env.RAPIDAPI_HOST || !apiKey) {
            return res.status(404).json({
                message: "Player profile details are not provided by SportScore for cricket and were not found in the local archive.",
                unavailable: true
            });
        }

        console.log(`[Sync] Fetching player stats for ID: ${id}`);
        const url = `https://${process.env.RAPIDAPI_HOST}/stats/v1/player/${id}`;
        const response = await fetch(url, {
            headers: {
                'x-rapidapi-key': apiKey,
                'x-rapidapi-host': process.env.RAPIDAPI_HOST
            }
        });

        if (!response.ok) {
            return res.status(404).json({
                message: "Player profile details are currently unavailable.",
                unavailable: true
            });
        }

        const data = await response.json();

        // Cache the player data in MongoDB
        if (data && data.id) {
            const playerData = {
                id: data.id.toString(),
                name: data.name,
                imageId: data.faceImageId || data.imageId,
                role: data.role,
                battingStyle: data.bat,
                bowlingStyle: data.bowl,
                intlTeam: data.intlTeam,
                bio: data.bio,
                stats: data,
                lastUpdated: new Date()
            };
            await Player.findOneAndUpdate({ id: playerData.id }, playerData, { upsert: true });
        }

        res.json({ data, source: 'backend-proxy' });
    } catch (err) {
        console.warn(`[Sync] Player details request failed for ID ${id}:`, err.message);
        res.status(404).json({
            message: "Player profile details are not available.",
            unavailable: true
        });
    }
});

// ==========================================
//                 RANKINGS API
// ==========================================

async function enrichRankingsWithPhotos(rankList = []) {
    return Promise.all(rankList.map(async (item) => {
        const cleanName = String(item.name || '').trim();
        if (!cleanName) return { ...item, faceImageId: null };
        const nameRegex = new RegExp('^' + cleanName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$', 'i');

        // Match strictly by exact player name and prefer verified HTTPS portraits
        const cachedHttps = await Player.findOne({
            name: nameRegex,
            imageId: { $regex: /^https?:\/\//i }
        }).lean();
        if (cachedHttps && cachedHttps.imageId) {
            return { ...item, faceImageId: cachedHttps.imageId };
        }

        const wiki = await fetchPlayerWikiInfo(cleanName);
        if (wiki && wiki.imageUrl) {
            return { ...item, faceImageId: wiki.imageUrl };
        }

        // Do not fall back to mismatched numeric IDs that can show wrong player photos
        return { ...item, faceImageId: null };
    }));
}

router.get('/rankings/sync', async (req, res) => {
    const { category, formatType } = req.query;
    if (!category || !formatType) return res.status(400).json({ message: "category and formatType are required" });

    try {
        console.log(`[Sync] Fetching ${formatType} rankings for ${category} from cache/scraper`);
        let cached = null;
        try {
            const { getRankingsCache } = require("../scraper/rankingsScraper");
            cached = getRankingsCache(category, formatType);
        } catch (scraperErr) {
            console.warn("[Sync] Rankings scraper unavailable, using fallback list:", scraperErr.message);
        }
        
        if (cached && cached.length > 0) {
            const enhancedRankings = await enrichRankingsWithPhotos(cached);
            return res.json({ data: { rank: enhancedRankings }, source: 'scraper-cache-enhanced' });
        }

        console.log(`[Sync] Cache not ready for ${category}/${formatType}. Returning fallback with Wikipedia photos...`);
        const fallback = getFallbackRankings(category, formatType);
        if (Array.isArray(fallback.rank)) {
            fallback.rank = await enrichRankingsWithPhotos(fallback.rank);
        }
        res.json({ data: fallback, source: 'fallback-local' });
    } catch (err) {
        console.error("[Sync] Error fetching rankings, using fallback:", err.message);
        const fallback = getFallbackRankings(category, formatType);
        if (Array.isArray(fallback.rank)) {
            fallback.rank = await enrichRankingsWithPhotos(fallback.rank).catch(() => fallback.rank);
        }
        res.json({ data: fallback, source: 'fallback-error' });
    }
});

function getFallbackRankings(category, formatType) {
    const list = {
        batsmen: {
            test: [
                { rank: 1, id: "1413", name: "Joe Root", country: "England", rating: 897 },
                { rank: 2, id: "1450", name: "Kane Williamson", country: "New Zealand", rating: 859 },
                { rank: 3, id: "2250", name: "Steve Smith", country: "Australia", rating: 818 },
                { rank: 4, id: "1850", name: "Babar Azam", country: "Pakistan", rating: 797 },
                { rank: 5, id: "1650", name: "Rohit Sharma", country: "India", rating: 751 },
                { rank: 6, id: "1550", name: "Virat Kohli", country: "India", rating: 746 }
            ],
            odi: [
                { rank: 1, id: "1850", name: "Babar Azam", country: "Pakistan", rating: 824 },
                { rank: 2, id: "1550", name: "Virat Kohli", country: "India", rating: 775 },
                { rank: 3, id: "1650", name: "Rohit Sharma", country: "India", rating: 752 },
                { rank: 4, id: "2150", name: "Shubman Gill", country: "India", rating: 733 },
                { rank: 5, id: "2350", name: "Travis Head", country: "Australia", rating: 728 }
            ],
            t20: [
                { rank: 1, id: "2450", name: "Travis Head", country: "Australia", rating: 844 },
                { rank: 2, id: "2550", name: "Suryakumar Yadav", country: "India", rating: 821 },
                { rank: 3, id: "2650", name: "Phil Salt", country: "England", rating: 798 },
                { rank: 4, id: "2750", name: "Yashasvi Jaiswal", country: "India", rating: 757 },
                { rank: 5, id: "1850", name: "Babar Azam", country: "Pakistan", rating: 755 }
            ]
        },
        bowlers: {
            test: [
                { rank: 1, id: "2850", name: "Jasprit Bumrah", country: "India", rating: 870 },
                { rank: 2, id: "2950", name: "Ravichandran Ashwin", country: "India", rating: 859 },
                { rank: 3, id: "3050", name: "Pat Cummins", country: "Australia", rating: 841 },
                { rank: 4, id: "3150", name: "Kagiso Rabada", country: "South Africa", rating: 834 },
                { rank: 5, id: "3250", name: "Josh Hazlewood", country: "Australia", rating: 826 }
            ],
            odi: [
                { rank: 1, id: "3350", name: "Keshav Maharaj", country: "South Africa", rating: 716 },
                { rank: 2, id: "3250", name: "Josh Hazlewood", country: "Australia", rating: 688 },
                { rank: 3, id: "3450", name: "Adam Zampa", country: "Australia", rating: 686 },
                { rank: 4, id: "2850", name: "Jasprit Bumrah", country: "India", rating: 685 },
                { rank: 5, id: "3550", name: "Shaheen Afridi", country: "Pakistan", rating: 650 }
            ],
            t20: [
                { rank: 1, id: "3650", name: "Adil Rashid", country: "England", rating: 726 },
                { rank: 2, id: "3750", name: "Wanindu Hasaranga", country: "Sri Lanka", rating: 687 },
                { rank: 3, id: "3850", name: "Akeal Hosein", country: "West Indies", rating: 664 },
                { rank: 4, id: "3950", name: "Rashid Khan", country: "Afghanistan", rating: 660 },
                { rank: 5, id: "2850", name: "Jasprit Bumrah", country: "India", rating: 654 }
            ]
        },
        allrounders: {
            test: [
                { rank: 1, id: "4050", name: "Ravindra Jadeja", country: "India", rating: 468 },
                { rank: 2, id: "2950", name: "Ravichandran Ashwin", country: "India", rating: 344 },
                { rank: 3, id: "4150", name: "Shakib Al Hasan", country: "Bangladesh", rating: 310 },
                { rank: 4, id: "4250", name: "Jason Holder", country: "West Indies", rating: 270 },
                { rank: 5, id: "4350", name: "Axar Patel", country: "India", rating: 269 }
            ],
            odi: [
                { rank: 1, id: "4450", name: "Mohammad Nabi", country: "Afghanistan", rating: 320 },
                { rank: 2, id: "4150", name: "Shakib Al Hasan", country: "Bangladesh", rating: 292 },
                { rank: 3, id: "4550", name: "Sikandar Raza", country: "Zimbabwe", rating: 288 },
                { rank: 4, id: "3950", name: "Rashid Khan", country: "Afghanistan", rating: 255 },
                { rank: 5, id: "4650", name: "Mitchell Santner", country: "New Zealand", rating: 247 }
            ],
            t20: [
                { rank: 1, id: "4750", name: "Hardik Pandya", country: "India", rating: 228 },
                { rank: 2, id: "3750", name: "Wanindu Hasaranga", country: "Sri Lanka", rating: 222 },
                { rank: 3, id: "4850", name: "Marcus Stoinis", country: "Australia", rating: 211 },
                { rank: 4, id: "4150", name: "Shakib Al Hasan", country: "Bangladesh", rating: 206 },
                { rank: 5, id: "4550", name: "Sikandar Raza", country: "Zimbabwe", rating: 204 }
            ]
        }
    };

    const catData = list[category] || list.batsmen;
    const formatData = catData[formatType] || catData.test;

    return { rank: formatData };
}

// ==========================================
//                 FAVORITES API
// ==========================================

const ALLOWED_FAV_TYPES = new Set(['player', 'video', 'scorecard']);

// Toggle a favorite item (add if not exists, remove if exists)
router.post('/favorites/toggle', async (req, res) => {
    try {
        const { uid, type, itemId, title, imageUrl, extraData } = req.body;
        if (!uid || typeof uid !== 'string' || uid.trim().length < 3 || uid.trim().toLowerCase().startsWith('guest')) {
            return res.status(401).json({ message: "Please sign in to save favorites" });
        }
        if (!ALLOWED_FAV_TYPES.has(type)) {
            return res.status(400).json({ message: "Invalid favorite type" });
        }
        if (!itemId || String(itemId).trim().length === 0 || String(itemId).length > 128) {
            return res.status(400).json({ message: "Valid itemId is required" });
        }

        const safeUid = uid.trim();
        const safeItemId = String(itemId).trim();
        const safeTitle = typeof title === 'string' ? title.trim().slice(0, 200) : '';
        const safeImage = typeof imageUrl === 'string' ? imageUrl.trim().slice(0, 500) : '';

        const existingFav = await Favorite.findOne({ uid: safeUid, type, itemId: safeItemId });
        if (existingFav) {
            // Un-favorite
            await Favorite.deleteOne({ _id: existingFav._id });
            return res.json({ message: "Removed from favorites", status: "removed" });
        } else {
            // Favorite
            const newFav = new Favorite({ uid: safeUid, type, itemId: safeItemId, title: safeTitle, imageUrl: safeImage, extraData });
            await newFav.save();
            return res.status(201).json({ message: "Added to favorites", status: "added", data: newFav });
        }
    } catch (err) {
        console.error("Favorite Toggle Error:", err.message);
        res.status(500).json({ message: err.message });
    }
});

// Get all favorites for a user grouped by type
router.get('/favorites', async (req, res) => {
    try {
        const { uid } = req.query;
        if (!uid) return res.status(400).json({ message: "uid is required" });

        const favorites = await Favorite.find({ uid }).sort({ addedAt: -1 });

        // Group by type
        const grouped = {
            players: favorites.filter(f => f.type === 'player'),
            videos: favorites.filter(f => f.type === 'video'),
            scorecards: favorites.filter(f => f.type === 'scorecard')
        };

        res.json(grouped);
    } catch (err) {
        console.error("Get Favorites Error:", err.message);
        res.status(500).json({ message: err.message });
    }
});

// Admin: Delete a specific favorite by its ID
router.delete('/favorites/admin/:id', async (req, res) => {
    try {
        const { id } = req.params;
        const result = await Favorite.findByIdAndDelete(id);
        if (!result) return res.status(404).json({ message: "Favorite not found" });
        res.json({ message: "Favorite deleted successfully" });
    } catch (err) {
        console.error("Admin Delete Favorite Error:", err.message);
        res.status(500).json({ message: "Failed to delete favorite" });
    }
});

// ==========================================
//                 TEAMS API
// ==========================================

router.get('/teams/sync', async (req, res) => {
    try {
        console.log(`[Sync] Fetching international teams from RapidAPI...`);
        const url = `https://${process.env.RAPIDAPI_HOST}/teams/v1/international`;
        const response = await fetch(url, {
            headers: {
                'x-rapidapi-key': getApiKey(req),
                'x-rapidapi-host': process.env.RAPIDAPI_HOST
            }
        });

        if (!response.ok) {
            console.error(`[Sync] External API failed for teams: ${response.status}. Returning empty fallback list.`);
            return res.json({ data: { list: [] }, source: 'fallback-local' });
        }

        const data = await response.json();
        res.json({ data, source: 'backend-proxy' });
    } catch (err) {
        console.warn("[Sync] Teams API request failed (RapidAPI key may be missing). Serving local fallback.");
        res.json({ data: { list: [] }, source: 'fallback-error' });
    }
});


async function enrichPlayersWithPhotos(players = [], maxNewFetches = 30) {
    if (!Array.isArray(players) || players.length === 0) return players;

    const missing = players.filter(p => !p.imageId).slice(0, maxNewFetches);
    const batchSize = 8;
    for (let i = 0; i < missing.length; i += batchSize) {
        const batch = missing.slice(i, i + batchSize);
        await Promise.all(batch.map(async (p) => {
            const wiki = await fetchPlayerWikiInfo(p.name);
            if (wiki.imageUrl) {
                p.imageId = wiki.imageUrl;
                await Player.findOneAndUpdate(
                    { id: String(p.id) },
                    {
                        $setOnInsert: { id: String(p.id), name: p.name, intlTeam: p.intlTeam || '' },
                        $set: { imageId: wiki.imageUrl, lastUpdated: new Date() }
                    },
                    { upsert: true }
                ).catch(() => {});
            }
        }));
    }
    return players;
}

async function getFemalePlayerSets() {
    const archiveIndex = await getArchiveTeamPlayersIndex();
    const femaleNames = new Set();
    const maleNames = new Set();
    for (const entry of archiveIndex.values()) {
        const targetSet = entry.isFemale ? femaleNames : maleNames;
        entry.players.forEach((pName) => {
            if (pName) targetSet.add(pName.trim().toLowerCase());
        });
    }
    return { femaleNames, maleNames };
}

function isPlayerFemale(player, femaleNames, maleNames) {
    if (!player) return false;
    const g = String(player.gender || '').toLowerCase();
    if (g === 'female') return true;
    if (g === 'male') return false;

    const teamStr = String(player.intlTeam || player.teamName || '').toLowerCase();
    if (/\b(women|wpl|wbbl)\b/i.test(teamStr)) return true;

    const bio = String(player.bio || '').toLowerCase();
    if (/\b(women's|woman cricketer|female cricketer|indian women|australia women|england women)\b/i.test(bio)) {
        return true;
    }

    const idKey = String(player.id || '').trim().toLowerCase();
    const nameKey = String(player.name || '').trim().toLowerCase();
    if (femaleNames.has(idKey) || femaleNames.has(nameKey)) {
        // Only treat as female if not explicitly in maleNames
        if (!maleNames.has(idKey) && !maleNames.has(nameKey)) return true;
    }
    return false;
}

router.get('/teams/:teamId/players', async (req, res) => {
    try {
        const { teamId } = req.params;
        const cleanTeam = String(teamId || '').replace(/-/g, ' ').trim();
        const wantsWomen = /\bwomen\b/i.test(cleanTeam);
        const baseTeam = cleanTeam.replace(/\bwomen\b/gi, '').trim() || cleanTeam;
        const escapedBase = baseTeam.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const teamExactRegex = wantsWomen
            ? new RegExp(`^${escapedBase}\\s+women$`, 'i')
            : new RegExp(`^${escapedBase}$`, 'i');

        console.log(`[API] Fetching ${wantsWomen ? 'female' : 'male'} players for team: ${teamId}`);

        const query = {
            $or: [
                { id: teamId },
                { teamId: teamId },
                { intlTeam: teamExactRegex },
                { 'stats.intlTeamId': teamId },
                { 'stats.intlTeam': teamExactRegex }
            ]
        };

        const [dbPlayers, historicalPlayers, { femaleNames, maleNames }] = await Promise.all([
            Player.find(query).lean(),
            getHistoricalPlayersForTeam(teamId),
            getFemalePlayerSets()
        ]);

        const mergedById = new Map();
        const addOrUpgrade = (p) => {
            if (!p || !p.name) return;
            const isFemale = isPlayerFemale(p, femaleNames, maleNames);
            if (wantsWomen !== isFemale) return;

            const key = String(p.id || p.name).trim().toLowerCase();
            const existing = mergedById.get(key);
            if (!existing) {
                mergedById.set(key, p);
            } else {
                // Prefer fuller name (e.g. "Ajinkya Rahane" over "AM Rahane") and keep imageId/role
                const betterName = (p.name.length > existing.name.length) ? p.name : existing.name;
                mergedById.set(key, {
                    ...existing,
                    ...p,
                    name: betterName,
                    imageId: p.imageId || existing.imageId,
                    role: p.role || existing.role || 'Squad Player'
                });
            }
        };

        (historicalPlayers || []).forEach(addOrUpgrade);
        (dbPlayers || []).forEach(addOrUpgrade);

        // Also deduplicate if two entries share the exact same full name (e.g. numeric id vs name id)
        const mergedByName = new Map();
        for (const p of mergedById.values()) {
            const nKey = p.name.trim().toLowerCase();
            const existing = mergedByName.get(nKey);
            if (!existing) {
                mergedByName.set(nKey, p);
            } else {
                mergedByName.set(nKey, {
                    ...existing,
                    ...p,
                    imageId: p.imageId || existing.imageId,
                    role: p.role || existing.role || 'Squad Player'
                });
            }
        }

        const sortedPlayers = Array.from(mergedByName.values()).sort((a, b) => (a.name || '').localeCompare(b.name || ''));
        await enrichPlayersWithPhotos(sortedPlayers, 60);
        res.json(sortedPlayers);
    } catch (err) {
        console.error("Error fetching local team players:", err);
        res.status(500).json({ error: "Internal Server Error" });
    }
});

// ==========================================
//                 PLAYERS GLOBAL API
// ==========================================

router.get('/players/search', async (req, res) => {
    try {
        const { query, gender } = req.query;
        if (!query) {
            return res.status(400).json({ message: "Search query is required" });
        }
        const genderFilter = (gender === 'male' || gender === 'female') ? gender : null;
        const { femaleNames, maleNames } = await getFemalePlayerSets();

        // Search local MongoDB Player collection first
        const regex = new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
        const localPlayersRaw = await Player.find({
            $or: [{ name: regex }, { intlTeam: regex }]
        }).limit(30).lean();

        const localPlayersFiltered = genderFilter
            ? localPlayersRaw.filter((p) => (genderFilter === 'female') === isPlayerFemale(p, femaleNames, maleNames))
            : localPlayersRaw;

        const dedupedLocalMap = new Map();
        for (const p of localPlayersFiltered) {
            const nKey = String(p.name || p.id || '').trim().toLowerCase();
            if (!nKey) continue;
            const existing = dedupedLocalMap.get(nKey);
            if (!existing || (!existing.imageId && p.imageId)) {
                dedupedLocalMap.set(nKey, p);
            }
        }
        const localPlayers = Array.from(dedupedLocalMap.values());

        if (localPlayers.length > 0) {
            return res.json({
                data: {
                    player: localPlayers.slice(0, 20).map(p => ({
                        id: p.id,
                        name: p.name,
                        teamName: p.intlTeam || '',
                        faceImageId: p.imageId || ''
                    }))
                },
                source: 'local-db'
            });
        }

        // Search players across all historical MongoDB matches
        const histDocs = await Score.find({ source: 'historical', 'json.info.players': { $exists: true } })
            .select('json.info.players')
            .lean();

        const matchedPlayers = new Map();
        histDocs.forEach(doc => {
            Object.entries(doc.json?.info?.players || {}).forEach(([teamName, list]) => {
                (Array.isArray(list) ? list : []).forEach(pName => {
                    if (matchesPlayerName(pName, query) && !matchedPlayers.has(pName)) {
                        const candidate = { id: pName, name: pName, teamName, faceImageId: '' };
                        if (!genderFilter || (genderFilter === 'female') === isPlayerFemale(candidate, femaleNames, maleNames)) {
                            matchedPlayers.set(pName, candidate);
                        }
                    }
                });
            });
        });

        const archiveIndex = await getArchiveTeamPlayersIndex();
        archiveIndex.forEach(entry => {
            if (genderFilter && (genderFilter === 'female') !== !!entry.isFemale) return;
            entry.players.forEach(pName => {
                if (matchesPlayerName(pName, query) && !matchedPlayers.has(pName)) {
                    matchedPlayers.set(pName, {
                        id: pName,
                        name: pName,
                        teamName: entry.teamName,
                        faceImageId: ''
                    });
                }
            });
        });

        if (matchedPlayers.size > 0 || !process.env.RAPIDAPI_HOST || !process.env.RAPIDAPI_KEY) {
            const playerList = Array.from(matchedPlayers.values()).slice(0, 20).map(p => ({
                ...p,
                imageId: p.faceImageId || ''
            }));
            await enrichPlayersWithPhotos(playerList, 15);
            return res.json({
                data: {
                    player: playerList.map(p => ({
                        ...p,
                        faceImageId: p.imageId || p.faceImageId || ''
                    }))
                },
                source: 'historical-archive'
            });
        }

        console.log(`[API] Searching players globally for: ${query}`);
        const url = `https://${process.env.RAPIDAPI_HOST}/stats/v1/player/search?plrN=${encodeURIComponent(query)}`;

        const response = await fetch(url, {
            headers: {
                'x-rapidapi-key': getApiKey(req),
                'x-rapidapi-host': process.env.RAPIDAPI_HOST
            }
        });

        if (!response.ok) {
            console.error(`[Search] External API failed: ${response.status}`);
            return res.status(response.status).json({ message: "External API Unavailable." });
        }

        const data = await response.json();
        res.json({ data, source: 'backend-proxy' });
    } catch (err) {
        console.error("Error searching players globally:", err);
        res.status(500).json({ error: "Internal Server Error" });
    }
});

module.exports = router;
