// All external cricket API calls are proxied through the Node.js/Express backend.
// No API keys or external API hosts are exposed in the React frontend.
const LOCAL_BASE = process.env.REACT_APP_BACKEND_URL || 'http://localhost:5000/api';


export const searchScores = async (query) => {
    try {
        // Assuming API_BASE_URL refers to the same base URL as 'BASE'
        const response = await fetch(`${LOCAL_BASE}/scores/search?query=${encodeURIComponent(query)}`);
        if (!response.ok) throw new Error('Search failed');
        return await response.json();
    } catch (error) {
        console.error("Error searching scores:", error);
        return [];
    }
};

export const getLocalScore = async (matchId) => {
    try {
        const response = await fetch(`${LOCAL_BASE}/scores/${matchId}`);
        if (!response.ok) throw new Error('Local score not found');
        return await response.json();
    } catch (error) {
        console.error("Error fetching local score:", error);
        return null;
    }
};

export async function getScheduleByType(type = 'international', params = {}) {
    try {
        console.log(`Fetching schedule for ${type} via Backend Proxy...`);
        const data = await localReq(`schedule/sync?type=${type}`);
        return {
            data: data ? data.data : {},
            source: 'backend-proxy'
        };
    } catch (err) {
        console.error("Schedule Fetch Failed", err);
        return { data: {}, source: 'error' };
    }
}

// News
export async function getNews() {
    return getHybridNews();
}

export async function getNewsByTopic(topicId = 349) {
    try {
        console.log("Syncing news via Backend Proxy for topic:", topicId);
        // Call the new backend sync endpoint
        // This endpoint will: Fetch External -> Save to DB -> Return DB Content
        const data = await localReq(`topic-news/sync?topicId=${topicId}`);

        // Return structured data for UI
        return {
            data: data ? data.data : { storyList: [] },
            source: 'backend-sync'
        };
    } catch (err) {
        console.error("Backend Sync Failed, falling back to cached...", err);
        // Fallback to whatever is in local DB if sync fails (e.g. offline)
        return getLocalTopicNews(topicId);
    }
}

// Updated helper to get local news by topic
export async function getLocalTopicNews(topicId) {
    try {
        // If topicId is provided, backend filters by it. If not, gets all.
        const query = topicId ? `?topicId=${topicId}` : '';
        const data = await localReq(`topic-news${query}`);
        // Transform to match structure expected by UI
        return { data: { storyList: data ? data.map(item => ({ story: item })) : [] }, source: 'local-db' };
    } catch (err) {
        console.error("Failed to fetch local topic news", err);
        return { data: { storyList: [] }, source: 'local-db-error' };
    }
}


// Match center / scorecards (proxied through Express backend)
export async function getLiveMatches() {
    return getHybridMatches('live');
}

export async function getMatchCenter(matchId) {
    if (!matchId) throw new Error('matchId required');
    const data = await localReq(`scores/${encodeURIComponent(matchId)}`);
    if (!data) throw new Error('Match not found');
    return { data };
}

export async function getScard(matchId) {
    if (!matchId) throw new Error('matchId required');
    const data = await localReq(`scores/${encodeURIComponent(matchId)}`);
    if (!data) throw new Error('Scorecard not found');
    return { data };
}

// Team and misc (proxied through Express backend + SportScore)
export async function getTeamForMatch(matchId, teamId) {
    if (!matchId || !teamId) throw new Error('matchId and teamId required');
    const players = await localReq(`teams/${encodeURIComponent(teamId)}/players`);
    return { data: { team: { player: players || [] } } };
}

export async function getInternationalTeams() {
    try {
        const proxyData = await localReq('teams/sync');
        if (proxyData && proxyData.data && proxyData.data.list) {
            return { data: proxyData.data, source: 'backend-proxy' };
        }
        return { data: { list: [] }, source: 'backend-proxy' };
    } catch (err) {
        console.error("Error in getInternationalTeams:", err);
        return { data: { list: [] }, source: 'error' };
    }
}

export async function getLeagueSeries() {
    const ssResp = await getSportScoreMatches('all');
    return { data: { matches: ssResp?.matches || [] } };
}

export async function getSeriesSquads(seriesId) {
    if (!seriesId) throw new Error('seriesId required');
    return { data: { squads: [] } };
}

export async function getSportScoreTeam(slugOrName) {
    if (!slugOrName) throw new Error('team slug or name required');
    const res = await fetch(`${LOCAL_BASE}/sportscore/team/${encodeURIComponent(slugOrName)}`);
    if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody.message || `SportScore Team Error: ${res.status}`);
    }
    return await res.json();
}

export async function searchSportScore(query) {
    if (!query) return { matches: [], teams: [], tournaments: [], players: [] };
    const res = await fetch(`${LOCAL_BASE}/sportscore/search?q=${encodeURIComponent(query)}`);
    if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody.message || `SportScore Search Error: ${res.status}`);
    }
    return await res.json();
}

export async function getTeamStats(teamId) {
    if (!teamId) return { data: { stats: [] }, source: 'none' };
    return { data: { stats: [] }, source: 'sportscore' };
}

function groupSportScoreMatchesByDate(matches = [], groupTitle = 'Matches') {
    if (!Array.isArray(matches) || matches.length === 0) return [];
    const grouped = new Map();
    matches.forEach(m => {
        const d = new Date(m.startDate || 0);
        const label = isNaN(d.getTime())
            ? groupTitle
            : d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
        if (!grouped.has(label)) grouped.set(label, []);
        grouped.get(label).push({
            matchId: m.matchId,
            seriesName: m.seriesName,
            matchDesc: m.matchFormat,
            state: m.state,
            status: m.status,
            team1: { teamName: m.team1?.name, shortName: m.team1?.shortName, logo: m.team1?.logo, score: m.team1?.score || '' },
            team2: { teamName: m.team2?.name, shortName: m.team2?.shortName, logo: m.team2?.logo, score: m.team2?.score || '' },
            venueInfo: { ground: m.seriesName, city: m.venue || 'International' }
        });
    });
    return Array.from(grouped.entries()).map(([key, match]) => ({
        matchDetailsMap: { key, match }
    }));
}

function filterMatchesByTeamGender(matches = [], teamId = '') {
    const wantsWomen = /\bwomen\b/i.test(String(teamId));
    return matches.filter((m) => {
        const t1 = (m.team1?.name || '').toLowerCase();
        const t2 = (m.team2?.name || '').toLowerCase();
        const series = (m.seriesName || '').toLowerCase();
        const isWomenMatch = /\b(women|wpl|wbbl)\b/i.test(`${t1} ${t2} ${series}`);
        return wantsWomen ? isWomenMatch : !isWomenMatch;
    });
}

// Team Details Endpoints via SportScore Backend
export async function getTeamSchedule(teamId) {
    try {
        const ssTeam = await getSportScoreTeam(teamId);
        const filtered = filterMatchesByTeamGender(ssTeam.upcoming || [], teamId);
        return {
            data: {
                team: ssTeam.team,
                teamMatchesData: groupSportScoreMatchesByDate(filtered, 'Upcoming Matches')
            },
            source: ssTeam.source,
            attribution: ssTeam.attribution
        };
    } catch (err) {
        console.warn(`SportScore getTeamSchedule failed for team ${teamId}:`, err.message);
        return { data: { teamMatchesData: [] }, error: err.message };
    }
}

export async function getTeamResults(teamId) {
    try {
        const ssTeam = await getSportScoreTeam(teamId);
        const combined = filterMatchesByTeamGender([...(ssTeam.live || []), ...(ssTeam.results || [])], teamId);
        return {
            data: {
                team: ssTeam.team,
                teamMatchesData: groupSportScoreMatchesByDate(combined, 'Recent Results')
            },
            source: ssTeam.source,
            attribution: ssTeam.attribution
        };
    } catch (err) {
        console.warn(`SportScore getTeamResults failed for team ${teamId}:`, err.message);
        return { data: { teamMatchesData: [] }, error: err.message };
    }
}

export async function getTeamNews(teamId) {
    if (!teamId) return { data: { storyList: [] }, source: 'fallback' };
    try {
        const response = await localReq(`news/team/sync?teamId=${teamId}`);
        return {
            data: response ? response.data : { storyList: [] },
            source: response ? response.source : 'backend-proxy'
        };
    } catch (err) {
        console.warn("Team News Proxy Failed, using empty list:", err);
        return { data: { storyList: [] }, source: 'fallback-error' };
    }
}

export async function getTeamPlayers(teamId) {
    try {
        // 1. Try local DB first
        const localPlayers = await localReq(`teams/${encodeURIComponent(teamId)}/players`);
        if (localPlayers && localPlayers.length > 0) {
            return {
                data: { player: localPlayers },
                source: 'local-db'
            };
        }

        // 2. Try SportScore team squad if provided
        const ssTeam = await getSportScoreTeam(teamId);
        return {
            data: { player: ssTeam.squad || [] },
            source: ssTeam.source || 'sportscore'
        };
    } catch (err) {
        console.warn(`getTeamPlayers failed for team ${teamId}:`, err.message);
        return { data: { player: [] }, error: err.message };
    }
}

export async function getRankings(category = 'batsmen', formatType = 'test') {
    try {
        console.log(`Fetching rankings for ${category} (${formatType}) via Backend Proxy...`);
        const data = await localReq(`rankings/sync?category=${category}&formatType=${formatType}`);
        return { data: data ? data.data : null, source: 'backend-proxy' };
    } catch (err) {
        console.error("Rankings Fetch Failed", err);
        return { data: null, source: 'error' };
    }
}

export async function searchPlayers(query, gender = '') {
    if (!query) throw new Error('query required');
    try {
        console.log(`Searching globally for player: ${query}...`);
        const genderParam = (gender === 'male' || gender === 'female') ? `&gender=${gender}` : '';
        const response = await localReq(`players/search?query=${encodeURIComponent(query)}${genderParam}`);
        return { data: response ? response.data : null, source: 'backend-proxy' };
    } catch (err) {
        console.error("Player Search Proxy Failed", err);
        throw err;
    }
}

export function getImageUrl(imageId) {
    if (!imageId) return 'https://via.placeholder.com/150?text=No+Image';
    const str = String(imageId).trim();
    if (str.startsWith('http://') || str.startsWith('https://')) {
        return str;
    }
    // Use local backend to serve cached images
    // The backend ImageController now handles fetching from remote if not found locally
    return `${LOCAL_BASE}/images/${str}`;
}

export async function getPlayerStats(playerId, name = '') {
    try {
        console.log(`Fetching player ${playerId} via Backend Proxy...`);
        const query = name ? `&name=${encodeURIComponent(name)}` : '';
        const res = await fetch(`${LOCAL_BASE}/players/sync?id=${encodeURIComponent(playerId)}${query}`);
        const body = await res.json().catch(() => ({}));

        if (!res.ok || !body || !body.data) {
            throw new Error(body?.message || "Player profile details are not provided by SportScore for cricket.");
        }
        return { data: body.data };
    } catch (e) {
        console.warn("Player fetch unavailable:", e.message);
        throw e;
    }
}



// Helper for Local API calls
async function localReq(endpoint, method = 'GET', body = null) {
    try {
        const opts = {
            method,
            headers: {
                'Content-Type': 'application/json'
            }
        };
        if (body) opts.body = JSON.stringify(body);
        const res = await fetch(`${LOCAL_BASE}/${endpoint}`, opts);
        if (!res.ok) throw new Error(`Local API Error: ${res.status}`);
        return await res.json();
    } catch (err) {
        console.warn('Local Backend Error:', endpoint, err.message);
        return null; // Fail gracefully
    }
}

// --- HYBRID FUNCTIONS ---

// Hybrid News:
// 1. If search is present, Query Local DB.
// 2. If no search, Try External API -> Cache to Local DB -> Return External.
// 3. If External fails, Fallback to Local DB.
export async function getHybridNews(search = '') {
    // Search Mode -> Local DB only
    if (search) {
        console.log("Searching news locally for:", search);
        const localData = await localReq(`news?search=${encodeURIComponent(search)}`);
        return { data: { storyList: localData ? localData.map(item => ({ story: item })) : [] }, source: 'local-search' };
    }

    // Live Mode
    try {
        console.log("Fetching main news via Backend Proxy...");
        const response = await localReq(`news/sync`); // Call Backend Sync

        if (!response || !response.data || !response.data.storyList || response.data.storyList.length === 0) {
            throw new Error("No news returned from backend sync");
        }

        return { ...response, source: 'backend-sync' };

    } catch (err) {
        console.error("News Sync Failed, falling back to Local DB...", err);
        const localData = await localReq('news'); // Get recent cached news
        return { data: { storyList: localData ? localData.map(item => ({ story: item })) : [] }, source: 'local-cache' };
    }
}

// Hybrid News Detail:
// Now strictly uses backend proxy which handles external + caching
export async function getHybridNewsDetail(id) {
    try {
        console.log("Fetching detailed news via Backend Proxy:", id);
        // Call backend sync endpoint
        const data = await localReq(`news/detail/sync?id=${id}`);

        if (!data || !data.data) {
            throw new Error("No data returned from backend sync");
        }

        return { data: data.data, source: 'backend-sync' };

    } catch (err) {
        console.error("News Detail Sync Failed, falling back to Local DB...", err);
        // Fallback: Try to find this specific news in our local DB
        const localData = await localReq(`news/${id}`);
        if (!localData) throw new Error("News not found in cache");

        return { data: localData, source: 'local-cache' };
    }
}

// Hybrid Matches:
// Fetches live, upcoming, and recent scores from SportScore via backend (with MongoDB fallback)
export async function getHybridMatches(type = 'all') {
    try {
        const ssResp = await getSportScoreMatches(type);
        if (ssResp && Array.isArray(ssResp.matches)) {
            return {
                data: ssResp.matches,
                source: ssResp.source || 'sportscore',
                updated: ssResp.updated,
                warning: ssResp.warning,
                attribution: ssResp.attribution
            };
        }
    } catch (ssErr) {
        console.warn("SportScore backend fetch failed, falling back to MongoDB scores:", ssErr.message);
    }

    try {
        const localData = await localReq('scores');
        return { data: localData || [], source: 'local-cache' };
    } catch (err) {
        console.error("Failed to fetch matches from MongoDB:", err);
        return { data: [], source: 'local-cache', error: err.message };
    }
}

export async function getSportScoreMatches(type = 'all', refresh = false) {
    const query = `type=${encodeURIComponent(type)}${refresh ? '&refresh=true' : ''}`;
    const res = await fetch(`${LOCAL_BASE}/sportscore/matches?${query}`);
    if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody.message || `SportScore API Error: ${res.status}`);
    }
    return await res.json();
}

export async function getSportScoreMatchDetail(slugOrId) {
    const slug = String(slugOrId).replace(/^sportscore-/, '');
    const res = await fetch(`${LOCAL_BASE}/sportscore/match/${encodeURIComponent(slug)}`);
    if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody.message || `SportScore Match Detail Error: ${res.status}`);
    }
    return await res.json();
}

// Get All Local Matches (Past/Recent History)
export async function getAllLocalMatches(source = '') {
    try {
        console.log("Fetching all local matches...");
        const query = source ? `?source=${encodeURIComponent(source)}` : '';
        const localData = await localReq(`scores${query}`);
        return localData || [];
    } catch (err) {
        console.error("Failed to fetch local matches", err);
        return [];
    }
}

// Sync Firebase User to MongoDB
export async function syncUserToDB(user) {
    if (!user) return null;
    try {
        const userData = {
            uid: user.uid,
            email: user.email,
            displayName: user.displayName || '',
            photoURL: user.photoURL || ''
        };
        const response = await localReq('users/sync', 'POST', userData);
        console.log("User synced to MongoDB successfully", response);
        return response;
    } catch (err) {
        console.error("Failed to sync user to MongoDB", err);
        return null;
    }
}

// ---------------------- FAVORITES ----------------------
export async function toggleFavorite(uid, type, itemId, title = '', imageUrl = '', extraData = {}) {
    try {
        const payload = { uid, type, itemId, title, imageUrl, extraData };
        return await localReq('favorites/toggle', 'POST', payload);
    } catch (err) {
        console.error("Toggle Favorite Error:", err);
        throw err;
    }
}

export async function getFavorites(uid) {
    try {
        const response = await fetch(`${LOCAL_BASE}/favorites?uid=${encodeURIComponent(uid)}`);
        if (!response.ok) throw new Error("Failed to fetch favorites");
        return await response.json();
    } catch (err) {
        console.error("Get Favorites Error:", err);
        return { players: [], videos: [], scorecards: [] };
    }
}

// ---------------------- ADMIN / USER MANAGEMENT ----------------------
export async function getAllUsers() {
    return await localReq('users');
}

export async function getUserById(uid) {
    try {
        const response = await fetch(`${LOCAL_BASE}/users/${encodeURIComponent(uid)}`);
        if (!response.ok) return null;
        return await response.json();
    } catch (err) {
        console.error("Failed to fetch user by id", err);
        return null;
    }
}

export async function updateUser(uid, data) {
    return await localReq(`users/${uid}`, 'PUT', data);
}

export async function deleteUser(uid) {
    return await localReq(`users/${uid}`, 'DELETE');
}

export async function deleteFavoriteAdmin(favId) {
    return await localReq(`favorites/admin/${favId}`, 'DELETE');
}

// ---------------------- ADMIN / MATCH MANAGEMENT ----------------------
export async function getAllAdminMatches() {
    return await localReq('scores/admin/all');
}

export async function addAdminMatch(data) {
    return await localReq('scores/admin/add', 'POST', data);
}

export async function updateAdminMatch(matchId, data) {
    return await localReq(`scores/admin/${matchId}`, 'PUT', data);
}

export async function deleteAdminMatch(matchId) {
    return await localReq(`scores/admin/${matchId}`, 'DELETE');
}

export async function uploadAdminMatchJson(jsonData) {
    return await localReq('scores/admin/upload-json', 'POST', { jsonData });
}

export async function searchAdminMatches(query) {
    return await localReq(`scores/search?query=${encodeURIComponent(query)}`);
}

// ---------------------- ADMIN / VIDEO MANAGEMENT ----------------------
export async function getAdminVideos({ category = 'all', status = 'all', page = 1, limit = 30 } = {}, adminPassword = '') {
    const params = new URLSearchParams({ category, status, page: String(page), limit: String(limit) });
    const res = await fetch(`${LOCAL_BASE}/videos/admin/list?${params.toString()}`, {
        headers: {
            'x-admin-password': adminPassword
        }
    });
    if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.message || `Failed to load admin videos (${res.status})`);
    }
    return await res.json();
}

export async function updateAdminVideo(videoId, updates, adminPassword = '') {
    const res = await fetch(`${LOCAL_BASE}/videos/admin/${encodeURIComponent(videoId)}`, {
        method: 'PATCH',
        headers: {
            'Content-Type': 'application/json',
            'x-admin-password': adminPassword
        },
        body: JSON.stringify(updates)
    });
    if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.message || `Failed to update video (${res.status})`);
    }
    return await res.json();
}

export async function syncAdminVideos(adminPassword = '') {
    const res = await fetch(`${LOCAL_BASE}/videos/admin/sync`, {
        method: 'POST',
        headers: {
            'x-admin-password': adminPassword
        }
    });
    if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.message || `Video sync failed (${res.status})`);
    }
    return await res.json();
}

const cricapi = {
    getMatchCenter,
    getScard,
    getTeamForMatch,
    getInternationalTeams,
    getTeamStats,
    getNews,
    // New exports
    getHybridNews,
    getHybridMatches,
    getSportScoreMatches,
    getSportScoreMatchDetail,
    getSportScoreTeam,
    searchSportScore,
    getHybridNewsDetail,
    searchScores,
    getAllLocalMatches,
    getVideos: async ({ category = 'all', page = 1, limit = 12, q = '' } = {}) => {
        const params = new URLSearchParams({
            category,
            page: String(page),
            limit: String(limit)
        });
        if (q) params.set('q', q);
        const res = await fetch(`${LOCAL_BASE}/videos?${params.toString()}`);
        if (!res.ok) {
            const body = await res.json().catch(() => ({}));
            throw new Error(body.message || `Failed to fetch videos (${res.status})`);
        }
        return await res.json();
    },
    getVideoById: async (videoId) => {
        const res = await fetch(`${LOCAL_BASE}/videos/${encodeURIComponent(videoId)}`);
        if (!res.ok) throw new Error('Video not found');
        return await res.json();
    },
    importVideosRSS: async (channelId, category) => {
        return await localReq('videos/import/rss', 'POST', { channelId, category });
    },
    importVideosBulk: async (urls, category) => {
        return await localReq('videos/import/bulk', 'POST', { urls, category });
    },
    getLiveFeed: async (channelId) => {
        try {
            return await localReq(`videos/feed?channelId=${channelId}`);
        } catch (e) {
            console.error("Live feed fetch failed", e);
            return [];
        }
    },
    getPlaylistFeed: async (playlistId) => {
        try {
            return await localReq(`videos/feed?playlistId=${playlistId}`);
        } catch (e) {
            console.error("Playlist feed fetch failed", e);
            return [];
        }
    },
    searchRemoteVideos: async (query) => {
        try {
            return await localReq(`videos/search/remote?q=${encodeURIComponent(query)}`);
        } catch (e) {
            console.error("Remote search failed", e);
            return [];
        }
    },
    syncUserToDB,
    getAllUsers,
    getUserById,
    updateUser,
    deleteUser,
    deleteFavoriteAdmin,

    getAllAdminMatches,
    addAdminMatch,
    updateAdminMatch,
    deleteAdminMatch,
    uploadAdminMatchJson,
    searchAdminMatches,

    getNewsByTopic,
    getLocalTopicNews,
    getScheduleByType,
    getTeamSchedule,
    getTeamResults,

    getTeamNews,
    getTeamPlayers,
    getPlayerStats,
    getRankings,
    getImageUrl,
    getLeagueSeries,
    getSeriesSquads,
    toggleFavorite,
    getFavorites
};

export default cricapi;
