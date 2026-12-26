const axios = require('axios');
const Score = require('../models/Score');

const SPORTSCORE_BASE = (process.env.SPORTSCORE_API_BASE || 'https://sportscore.com').replace(/\/+$/, '');
const SPORTSCORE_UA = process.env.SPORTSCORE_UA || 'CricZone/1.0 (+https://sportscore.com/)';

// TTL values in milliseconds
const CACHE_TTL = {
    LIVE: 30 * 1000,        // 30 seconds for live/today matches (respects SportScore 60s edge cache & auto-refresh)
    UPCOMING: 5 * 60 * 1000, // 5 minutes for upcoming fixtures
    RESULTS: 10 * 60 * 1000, // 10 minutes for historical results
    DETAIL: 30 * 1000        // 30 seconds for match detail
};

// Simple in-memory TTL cache: key -> { data, expiresAt, fetchedAt }
const memoryCache = new Map();

function getCached(key) {
    const entry = memoryCache.get(key);
    if (!entry) return null;
    return {
        data: entry.data,
        isFresh: Date.now() < entry.expiresAt,
        fetchedAt: entry.fetchedAt
    };
}

function setCached(key, data, ttlMs) {
    memoryCache.set(key, {
        data,
        expiresAt: Date.now() + ttlMs,
        fetchedAt: new Date().toISOString()
    });
}

function makeShortName(name) {
    if (!name || typeof name !== 'string') return 'TBD';
    const words = name.trim().split(/\s+/);
    if (words.length === 1) {
        return words[0].substring(0, 3).toUpperCase();
    }
    const initials = words.map(w => w[0]).join('').toUpperCase();
    return initials.length >= 2 ? initials.substring(0, 4) : name.substring(0, 3).toUpperCase();
}

function inferFormat(competition = '') {
    const c = competition.toLowerCase();
    if (c.includes('t20') || c.includes('twenty20') || c.includes('big bash') || c.includes('ipl') || c.includes('psl') || c.includes('bbl') || c.includes('cpl')) {
        return 'T20';
    }
    if (c.includes('odi') || c.includes('one day') || c.includes('world cup')) {
        return 'ODI';
    }
    if (c.includes('test') || c.includes('trophy') || c.includes('sheffield') || c.includes('county')) {
        return 'TEST';
    }
    return 'CRICKET';
}

function extractSlug(match) {
    if (match.url) {
        const parts = match.url.split('/').filter(Boolean);
        const last = parts[parts.length - 1];
        if (last) return last;
    }
    if (match.home_slug && match.away_slug) {
        return `${match.home_slug}-vs-${match.away_slug}`;
    }
    return `${makeShortName(match.home).toLowerCase()}-vs-${makeShortName(match.away).toLowerCase()}`;
}

function mapStatusToState(status) {
    if (status === 'live') return 'In Progress';
    if (status === 'upcoming') return 'Upcoming';
    if (status === 'finished') return 'Complete';
    return 'Unknown';
}

function normalizeMatch(rawMatch) {
    const slug = extractSlug(rawMatch);
    const matchId = `sportscore-${slug}`;
    const isLive = rawMatch.status === 'live';
    const homeScore = rawMatch.home_score && rawMatch.home_score !== '-' ? String(rawMatch.home_score) : (isLive ? '-' : '');
    const awayScore = rawMatch.away_score && rawMatch.away_score !== '-' ? String(rawMatch.away_score) : (isLive ? '-' : '');

    return {
        matchId,
        slug,
        seriesName: rawMatch.competition || 'Cricket Series',
        matchDesc: rawMatch.country ? `${rawMatch.country} • ${rawMatch.competition || 'Match'}` : (rawMatch.competition || 'Cricket Match'),
        matchFormat: inferFormat(rawMatch.competition),
        startDate: rawMatch.time || new Date().toISOString(),
        state: mapStatusToState(rawMatch.status),
        status: rawMatch.status_text || rawMatch.status || 'Scheduled',
        sportscoreStatus: rawMatch.status || 'unknown',
        venue: rawMatch.country || 'International',
        source: 'sportscore',
        team1: {
            name: rawMatch.home || 'Home Team',
            shortName: makeShortName(rawMatch.home),
            logo: rawMatch.home_logo || '',
            score: homeScore
        },
        team2: {
            name: rawMatch.away || 'Away Team',
            shortName: makeShortName(rawMatch.away),
            logo: rawMatch.away_logo || '',
            score: awayScore
        },
        competitionLogo: rawMatch.competition_logo || '',
        json: {
            ...rawMatch,
            slug,
            provider: 'sportscore'
        }
    };
}

async function fetchFromSportScore(endpointPath, params = {}) {
    const url = `${SPORTSCORE_BASE}${endpointPath}`;
    const headers = {
        'User-Agent': SPORTSCORE_UA,
        'Accept': 'application/json'
    };
    if (process.env.SPORTSCORE_API_KEY) {
        headers['Authorization'] = `Bearer ${process.env.SPORTSCORE_API_KEY}`;
    }

    const response = await axios.get(url, {
        params,
        headers,
        timeout: 10000
    });

    return response.data;
}

function formatDateUTC(offsetDays = 0) {
    const d = new Date();
    d.setUTCDate(d.getUTCDate() + offsetDays);
    return d.toISOString().split('T')[0];
}

async function persistMatchesToDB(matches) {
    if (!Array.isArray(matches) || matches.length === 0) return;
    try {
        const ops = matches.map(m => ({
            updateOne: {
                filter: { matchId: m.matchId },
                update: { $set: m },
                upsert: true
            }
        }));
        await Score.bulkWrite(ops, { ordered: false });
    } catch (err) {
        console.warn('[SportScore] MongoDB persist warning:', err.message);
    }
}

/**
 * Fetch cricket matches from SportScore with TTL caching and stale/DB fallback.
 * @param {Object} options
 * @param {'all'|'live'|'upcoming'|'results'} [options.type='all']
 * @param {boolean} [options.forceRefresh=false]
 */
async function getMatches({ type = 'all', forceRefresh = false } = {}) {
    const cacheKey = `matches:${type}`;
    const cached = getCached(cacheKey);

    if (cached && cached.isFresh && !forceRefresh) {
        return {
            matches: cached.data.matches,
            updated: cached.data.updated,
            source: 'sportscore-cache',
            cachedAt: cached.fetchedAt
        };
    }

    try {
        let rawMatches = [];
        let updated = new Date().toISOString();

        if (type === 'results') {
            // Fetch today + past 4 days to get a rich set of historical results
            const dates = [0, -1, -2, -3, -4].map(formatDateUTC);
            const responses = await Promise.allSettled(
                dates.map(date => fetchFromSportScore('/api/widget/matches/', { sport: 'cricket', date, limit: 50 }))
            );
            responses.forEach(res => {
                if (res.status === 'fulfilled' && res.value && Array.isArray(res.value.matches)) {
                    rawMatches.push(...res.value.matches.filter(m => m.status === 'finished'));
                    if (res.value.updated) updated = res.value.updated;
                }
            });
        } else if (type === 'upcoming') {
            // Fetch today + next 2 days for upcoming fixtures
            const dates = [0, 1, 2].map(formatDateUTC);
            const responses = await Promise.allSettled(
                dates.map(date => fetchFromSportScore('/api/widget/matches/', { sport: 'cricket', date, limit: 50 }))
            );
            responses.forEach(res => {
                if (res.status === 'fulfilled' && res.value && Array.isArray(res.value.matches)) {
                    rawMatches.push(...res.value.matches.filter(m => m.status === 'upcoming'));
                    if (res.value.updated) updated = res.value.updated;
                }
            });
        } else {
            // 'live' or 'all': fetch current widget feed + yesterday's results for 'all'
            const todayData = await fetchFromSportScore('/api/widget/matches/', { sport: 'cricket', limit: 50 });
            if (todayData && Array.isArray(todayData.matches)) {
                rawMatches.push(...todayData.matches);
                if (todayData.updated) updated = todayData.updated;
            }

            if (type === 'all') {
                try {
                    const yesterdayData = await fetchFromSportScore('/api/widget/matches/', {
                        sport: 'cricket',
                        date: formatDateUTC(-1),
                        limit: 50
                    });
                    if (yesterdayData && Array.isArray(yesterdayData.matches)) {
                        rawMatches.push(...yesterdayData.matches.filter(m => m.status === 'finished'));
                    }
                } catch (histErr) {
                    console.warn('[SportScore] Yesterday results fetch failed:', histErr.message);
                }
            } else if (type === 'live') {
                rawMatches = rawMatches.filter(m => m.status === 'live');
            }
        }

        // Deduplicate by matchId
        const dedupedMap = new Map();
        rawMatches.forEach(raw => {
            const normalized = normalizeMatch(raw);
            if (!dedupedMap.has(normalized.matchId)) {
                dedupedMap.set(normalized.matchId, normalized);
            }
        });

        const matches = Array.from(dedupedMap.values());

        // Sort: live first, then upcoming (earliest first), then finished (newest first)
        matches.sort((a, b) => {
            const rank = { live: 0, upcoming: 1, finished: 2 };
            const rA = rank[a.sportscoreStatus] ?? 3;
            const rB = rank[b.sportscoreStatus] ?? 3;
            if (rA !== rB) return rA - rB;
            const tA = new Date(a.startDate).getTime() || 0;
            const tB = new Date(b.startDate).getTime() || 0;
            return a.sportscoreStatus === 'upcoming' ? tA - tB : tB - tA;
        });

        const ttl = type === 'upcoming' ? CACHE_TTL.UPCOMING : type === 'results' ? CACHE_TTL.RESULTS : CACHE_TTL.LIVE;
        setCached(cacheKey, { matches, updated }, ttl);

        // Persist to MongoDB in background so search & offline fallback stay fresh
        persistMatchesToDB(matches);

        return {
            matches,
            updated,
            source: 'sportscore-live',
            cachedAt: new Date().toISOString()
        };
    } catch (err) {
        console.error(`[SportScore] API error for type=${type}:`, err.message);

        // 1. Return stale in-memory cache if available
        if (cached && cached.data) {
            return {
                matches: cached.data.matches,
                updated: cached.data.updated,
                source: 'sportscore-stale-cache',
                cachedAt: cached.fetchedAt,
                warning: 'Serving cached data due to upstream API error.'
            };
        }

        // 2. Fallback to MongoDB cached SportScore records
        const dbFilter = { source: 'sportscore' };
        if (type === 'live') dbFilter.state = 'In Progress';
        if (type === 'upcoming') dbFilter.state = 'Upcoming';
        if (type === 'results') dbFilter.state = 'Complete';

        const dbMatches = await Score.find(dbFilter).sort({ startDate: -1 }).limit(50).lean();
        if (dbMatches.length > 0) {
            return {
                matches: dbMatches,
                updated: new Date().toISOString(),
                source: 'mongodb-fallback',
                warning: 'Serving database fallback due to upstream API error.'
            };
        }

        throw err;
    }
}

/**
 * Fetch detailed match info for a specific SportScore match slug.
 */
async function getMatchDetail(slugOrId) {
    const slug = slugOrId.startsWith('sportscore-') ? slugOrId.replace(/^sportscore-/, '') : slugOrId;
    const cacheKey = `match:${slug}`;
    const cached = getCached(cacheKey);

    if (cached && cached.isFresh) {
        return { match: cached.data, source: 'sportscore-cache' };
    }

    try {
        const data = await fetchFromSportScore('/api/widget/match/', {
            sport: 'cricket',
            slug
        });

        if (!data || !data.match) {
            return null;
        }

        const normalized = normalizeMatch(data.match);
        normalized.json = {
            ...data.match,
            slug,
            provider: 'sportscore'
        };

        const ttl = data.match.status === 'live' ? CACHE_TTL.LIVE : CACHE_TTL.UPCOMING;
        setCached(cacheKey, normalized, ttl);

        // Update DB record with full detail
        await Score.findOneAndUpdate(
            { matchId: normalized.matchId },
            { $set: normalized },
            { upsert: true }
        ).catch(() => {});

        return { match: normalized, source: 'sportscore-live' };
    } catch (err) {
        console.error(`[SportScore] Match detail error for ${slug}:`, err.message);
        if (cached && cached.data) {
            return { match: cached.data, source: 'sportscore-stale-cache' };
        }
        const dbMatch = await Score.findOne({ matchId: `sportscore-${slug}` }).lean();
        if (dbMatch) {
            return { match: dbMatch, source: 'mongodb-fallback' };
        }
        throw err;
    }
}

/**
 * Build CricZone Schedule-compatible matchScheduleMap from SportScore upcoming fixtures.
 */
async function getScheduleMap() {
    const { matches, source } = await getMatches({ type: 'upcoming' });

    const groupedByDate = new Map();
    matches.forEach(m => {
        const dateObj = new Date(m.startDate);
        const dateLabel = isNaN(dateObj.getTime())
            ? 'Upcoming'
            : dateObj.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });

        if (!groupedByDate.has(dateLabel)) {
            groupedByDate.set(dateLabel, []);
        }

        groupedByDate.get(dateLabel).push({
            matchId: m.matchId,
            seriesName: m.seriesName,
            matchDesc: m.matchFormat,
            team1: { teamName: m.team1.name, shortName: m.team1.shortName, logo: m.team1.logo },
            team2: { teamName: m.team2.name, shortName: m.team2.shortName, logo: m.team2.logo },
            venueInfo: { ground: m.seriesName, city: m.venue || 'International' },
            startDate: String(isNaN(dateObj.getTime()) ? Date.now() : dateObj.getTime()),
            status: m.status
        });
    });

    const matchScheduleMap = Array.from(groupedByDate.entries()).map(([date, matchList]) => ({
        scheduleAdWrapper: {
            date,
            matchScheduleList: [
                {
                    seriesName: 'SportScore Fixtures',
                    matchInfo: matchList
                }
            ]
        }
    }));

    return {
        data: { matchScheduleMap },
        source
    };
}

function toTeamSlug(nameOrSlug) {
    return String(nameOrSlug || '')
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
}

/**
 * Fetch team details, upcoming fixtures, and past results from SportScore /api/widget/team/.
 */
async function getTeamDetail(slugOrName) {
    const slug = toTeamSlug(slugOrName);
    if (!slug) return null;

    const cacheKey = `team:${slug}`;
    const cached = getCached(cacheKey);
    if (cached && cached.isFresh) {
        return { ...cached.data, source: 'sportscore-cache' };
    }

    try {
        const data = await fetchFromSportScore('/api/widget/team/', {
            sport: 'cricket',
            slug
        });

        const rawMatches = Array.isArray(data?.matches) ? data.matches : [];
        const normalized = rawMatches.map(normalizeMatch);

        const upcoming = normalized.filter(m => m.sportscoreStatus === 'upcoming');
        const results = normalized.filter(m => m.sportscoreStatus === 'finished');
        const live = normalized.filter(m => m.sportscoreStatus === 'live');

        const payload = {
            team: data?.team || { name: slugOrName, slug },
            squad: Array.isArray(data?.squad) ? data.squad : [],
            upcoming,
            results,
            live,
            matches: normalized
        };

        setCached(cacheKey, payload, CACHE_TTL.UPCOMING);
        persistMatchesToDB(normalized);

        return { ...payload, source: 'sportscore-live' };
    } catch (err) {
        console.warn(`[SportScore] Team fetch failed for ${slug}:`, err.message);
        if (cached && cached.data) {
            return { ...cached.data, source: 'sportscore-stale-cache' };
        }

        // Fallback to MongoDB matches involving this team
        const regex = new RegExp(slug.replace(/-/g, '.*'), 'i');
        const dbMatches = await Score.find({
            $or: [
                { 'team1.name': regex },
                { 'team2.name': regex }
            ]
        }).sort({ startDate: -1 }).limit(30).lean();

        return {
            team: { name: slugOrName, slug },
            squad: [],
            upcoming: dbMatches.filter(m => m.state === 'Upcoming'),
            results: dbMatches.filter(m => m.state === 'Complete' || m.source === 'historical'),
            live: dbMatches.filter(m => m.state === 'In Progress'),
            matches: dbMatches,
            source: 'mongodb-fallback'
        };
    }
}

/**
 * Search teams, tournaments, matches, and players across cached SportScore data & MongoDB.
 */
async function searchAll(query) {
    const q = String(query || '').trim();
    if (!q) return { matches: [], teams: [], tournaments: [], players: [], source: 'empty' };

    const qLower = q.toLowerCase();
    const cacheKey = `search:${qLower}`;
    const cached = getCached(cacheKey);
    if (cached && cached.isFresh) {
        return { ...cached.data, source: 'sportscore-cache' };
    }

    const { matches: ssMatches } = await getMatches({ type: 'all' });

    const teamMap = new Map();
    const tournamentMap = new Map();
    const matchingMatches = [];

    ssMatches.forEach(m => {
        const t1Name = m.team1?.name || '';
        const t2Name = m.team2?.name || '';
        const comp = m.seriesName || '';

        if (t1Name.toLowerCase().includes(qLower)) {
            const slug = m.json?.home_slug || toTeamSlug(t1Name);
            if (!teamMap.has(slug)) {
                teamMap.set(slug, { name: t1Name, slug, logo: m.team1?.logo || '' });
            }
        }
        if (t2Name.toLowerCase().includes(qLower)) {
            const slug = m.json?.away_slug || toTeamSlug(t2Name);
            if (!teamMap.has(slug)) {
                teamMap.set(slug, { name: t2Name, slug, logo: m.team2?.logo || '' });
            }
        }
        if (comp.toLowerCase().includes(qLower)) {
            const slug = m.json?.competition_slug || toTeamSlug(comp);
            if (!tournamentMap.has(slug)) {
                tournamentMap.set(slug, { name: comp, slug, logo: m.competitionLogo || '' });
            }
        }

        if (
            t1Name.toLowerCase().includes(qLower) ||
            t2Name.toLowerCase().includes(qLower) ||
            comp.toLowerCase().includes(qLower) ||
            (m.venue || '').toLowerCase().includes(qLower)
        ) {
            matchingMatches.push(m);
        }
    });

    // Also search MongoDB Player collection (for players)
    const Player = require('../models/Player');
    const regex = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    const dbPlayers = await Player.find({
        $or: [{ name: regex }, { intlTeam: regex }]
    }).limit(15).lean();

    const payload = {
        matches: matchingMatches,
        teams: Array.from(teamMap.values()),
        tournaments: Array.from(tournamentMap.values()),
        players: dbPlayers.map(p => ({ id: p.id, name: p.name, intlTeam: p.intlTeam, imageId: p.imageId }))
    };

    setCached(cacheKey, payload, CACHE_TTL.LIVE);
    return { ...payload, source: 'sportscore-search' };
}

module.exports = {
    getMatches,
    getMatchDetail,
    getScheduleMap,
    getTeamDetail,
    searchAll,
    ATTRIBUTION: {
        text: 'Powered by SportScore',
        url: 'https://sportscore.com/',
        rel: 'dofollow'
    }
};
