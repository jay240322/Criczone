const Video = require('../models/Video');
const { VALID_CATEGORIES, syncAllOfficialVideos } = require('../services/youtubeVideoService');

// Short in-memory TTL cache for public video listing
const listCache = new Map();
const LIST_CACHE_TTL_MS = 60 * 1000;
let autoSyncPromise = null;
let lastAutoSyncAttempt = 0;
const AUTO_SYNC_COOLDOWN_MS = 5 * 60 * 1000;

async function ensureVideosSeeded() {
    const activeCount = await Video.countDocuments({ isActive: true });
    if (activeCount > 0) return;
    if (Date.now() - lastAutoSyncAttempt < AUTO_SYNC_COOLDOWN_MS) return;
    if (!autoSyncPromise) {
        lastAutoSyncAttempt = Date.now();
        autoSyncPromise = syncAllOfficialVideos()
            .then(() => {
                clearVideoCache();
            })
            .catch((err) => {
                console.warn('[Video Controller] Auto-sync failed:', err.message);
            })
            .finally(() => {
                autoSyncPromise = null;
            });
    }
    await autoSyncPromise;
}

function clearVideoCache() {
    listCache.clear();
}

function requireAdmin(req, res, next) {
    const expected = (process.env.ADMIN_PASSWORD || '').trim();
    if (!expected) {
        return res.status(503).json({ message: 'Admin password is not configured on the server.' });
    }

    const headerPass = req.headers['x-admin-password'] || '';
    const authHeader = req.headers['authorization'] || '';
    const bearerPass = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const provided = String(headerPass || bearerPass).trim();

    if (!provided || provided !== expected) {
        return res.status(401).json({ message: 'Unauthorized admin request.' });
    }

    return next();
}

/**
 * GET /api/videos
 * Query params: category (all|highlights|news|interviews|ipl), page (>=1), limit (1..50), q (search)
 */
async function getVideos(req, res) {
    try {
        const rawCategory = String(req.query.category || 'all').toLowerCase().trim();
        if (rawCategory !== 'all' && !VALID_CATEGORIES.includes(rawCategory)) {
            return res.status(400).json({
                message: `Invalid category. Allowed values: all, ${VALID_CATEGORIES.join(', ')}`
            });
        }

        const page = Math.max(1, parseInt(req.query.page, 10) || 1);
        const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 12));
        const searchQuery = String(req.query.q || '').trim();

        const cacheKey = `${rawCategory}:${page}:${limit}:${searchQuery}`;
        const cached = listCache.get(cacheKey);
        if (cached && Date.now() < cached.expiresAt) {
            return res.json(cached.payload);
        }

        const filter = { isActive: true };
        if (rawCategory !== 'all') {
            filter.category = rawCategory;
        }
        if (searchQuery) {
            const escaped = searchQuery.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            const regex = new RegExp(escaped, 'i');
            filter.$or = [{ title: regex }, { channelName: regex }, { description: regex }];
        }

        const skip = (page - 1) * limit;
        await ensureVideosSeeded();
        const [videos, total] = await Promise.all([
            Video.find(filter)
                .sort({ publishedAt: -1 })
                .skip(skip)
                .limit(limit)
                .select('-__v')
                .lean(),
            Video.countDocuments(filter)
        ]);

        const payload = {
            videos,
            pagination: {
                page,
                limit,
                total,
                totalPages: Math.ceil(total / limit) || 1,
                hasMore: skip + videos.length < total
            }
        };

        listCache.set(cacheKey, { payload, expiresAt: Date.now() + LIST_CACHE_TTL_MS });
        return res.json(payload);
    } catch (err) {
        console.error('[Video Controller] getVideos error:', err.message);
        return res.status(500).json({ message: 'Unable to load cricket videos right now.' });
    }
}

/**
 * GET /api/videos/:videoId
 */
async function getVideoById(req, res) {
    try {
        const videoId = String(req.params.videoId || '').trim();
        if (!videoId || videoId.length > 64) {
            return res.status(400).json({ message: 'Invalid video ID.' });
        }

        const video = await Video.findOne({ videoId, isActive: true }).select('-__v').lean();
        if (!video) {
            return res.status(404).json({ message: 'Video not found.' });
        }

        return res.json({ video });
    } catch (err) {
        console.error('[Video Controller] getVideoById error:', err.message);
        return res.status(500).json({ message: 'Unable to load video details.' });
    }
}

/**
 * GET /api/videos/admin/list
 */
async function getAdminVideos(req, res) {
    try {
        const rawCategory = String(req.query.category || 'all').toLowerCase().trim();
        const statusFilter = String(req.query.status || 'all').toLowerCase().trim();
        const page = Math.max(1, parseInt(req.query.page, 10) || 1);
        const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 30));

        const filter = {};
        if (rawCategory !== 'all' && VALID_CATEGORIES.includes(rawCategory)) {
            filter.category = rawCategory;
        }
        if (statusFilter === 'active') filter.isActive = true;
        if (statusFilter === 'hidden') filter.isActive = false;

        const skip = (page - 1) * limit;
        await ensureVideosSeeded();
        const [videos, total] = await Promise.all([
            Video.find(filter).sort({ publishedAt: -1 }).skip(skip).limit(limit).select('-__v').lean(),
            Video.countDocuments(filter)
        ]);

        return res.json({
            videos,
            pagination: {
                page,
                limit,
                total,
                hasMore: skip + videos.length < total
            }
        });
    } catch (err) {
        console.error('[Video Controller] getAdminVideos error:', err.message);
        return res.status(500).json({ message: 'Unable to load admin videos.' });
    }
}

/**
 * PATCH /api/videos/admin/:videoId
 * Body: { category?, isActive? }
 */
async function updateAdminVideo(req, res) {
    try {
        const videoId = String(req.params.videoId || '').trim();
        if (!videoId) {
            return res.status(400).json({ message: 'Video ID is required.' });
        }

        const updates = { adminModified: true };
        if (req.body.category !== undefined) {
            const cat = String(req.body.category).toLowerCase().trim();
            if (!VALID_CATEGORIES.includes(cat)) {
                return res.status(400).json({
                    message: `Invalid category. Allowed: ${VALID_CATEGORIES.join(', ')}`
                });
            }
            updates.category = cat;
        }

        if (req.body.isActive !== undefined) {
            updates.isActive = Boolean(req.body.isActive);
        }

        const updated = await Video.findOneAndUpdate(
            { videoId },
            { $set: updates },
            { new: true }
        ).lean();

        if (!updated) {
            return res.status(404).json({ message: 'Video not found.' });
        }

        clearVideoCache();
        return res.json({ video: updated });
    } catch (err) {
        console.error('[Video Controller] updateAdminVideo error:', err.message);
        return res.status(500).json({ message: 'Unable to update video.' });
    }
}

/**
 * POST /api/videos/admin/sync
 */
async function triggerAdminVideoSync(req, res) {
    try {
        const summary = await syncAllOfficialVideos();
        clearVideoCache();
        return res.json({ summary });
    } catch (err) {
        console.error('[Video Controller] triggerAdminVideoSync error:', err.message);
        return res.status(500).json({ message: 'Video synchronization failed.' });
    }
}

module.exports = {
    requireAdmin,
    clearVideoCache,
    getVideos,
    getVideoById,
    getAdminVideos,
    updateAdminVideo,
    triggerAdminVideoSync
};
