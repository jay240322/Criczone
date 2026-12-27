const axios = require('axios');

const CB_HEADERS = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    'Accept-Language': 'en-US,en;q=0.9'
};

const indexCache = { items: [], expiresAt: 0 };
const liveFeedCache = { matches: [], expiresAt: 0 };
const scorecardCache = new Map();
const INDEX_TTL_MS = 60 * 1000;
const LIVE_FEED_TTL_MS = 30 * 1000;
const SCORECARD_TTL_MS = 25 * 1000;

const TEAM_SLUG_ALIASES = {
    'india': ['ind', 'india'],
    'australia': ['aus', 'australia'],
    'england': ['eng', 'england'],
    'south africa': ['rsa', 'sa', 'south-africa'],
    'new zealand': ['nz', 'new-zealand'],
    'sri lanka': ['sl', 'sri-lanka'],
    'pakistan': ['pak', 'pakistan'],
    'bangladesh': ['ban', 'bangladesh'],
    'west indies': ['wi', 'west-indies'],
    'afghanistan': ['afg', 'afghanistan'],
    'ireland': ['ire', 'ireland'],
    'zimbabwe': ['zim', 'zimbabwe'],
    'netherlands': ['ned', 'netherlands'],
    'scotland': ['sco', 'scotland'],
    'sydney sixers': ['sys', 'sixers'],
    'brisbane heat': ['brh', 'heat'],
    'perth scorchers': ['prs', 'scorchers'],
    'melbourne stars': ['mls', 'stars'],
    'melbourne renegades': ['mlr', 'renegades'],
    'adelaide strikers': ['ads', 'strikers'],
    'hobart hurricanes': ['hbh', 'hurricanes'],
    'sydney thunder': ['syt', 'thunder'],
    'central hinds': ['cen', 'central'],
    'wellington blaze': ['wel', 'wellington'],
    'auckland hearts': ['akl', 'auckland'],
    'northern spirit': ['nd', 'northern'],
    'otago sparks': ['otg', 'otago'],
    'canterbury magicians': ['cntbry', 'canterbury']
};

function normalizeTeamTokens(teamObj = {}) {
    const raw = [teamObj.name, teamObj.teamName, teamObj.shortName, teamObj.teamSName]
        .filter(Boolean)
        .map((t) => String(t).toLowerCase().replace(/\bwomen\b/g, '').replace(/[^a-z0-9\s]/g, '').trim())
        .filter((t) => t.length >= 2);

    const tokenSet = new Set(raw);
    for (const r of raw) {
        if (TEAM_SLUG_ALIASES[r]) {
            TEAM_SLUG_ALIASES[r].forEach((a) => tokenSet.add(a));
        }
    }
    return Array.from(tokenSet);
}

async function getCricbuzzMatchIndex() {
    if (Date.now() < indexCache.expiresAt && indexCache.items.length > 0) {
        return indexCache.items;
    }

    const urls = [
        'https://www.cricbuzz.com/cricket-match/live-scores',
        'https://www.cricbuzz.com/cricket-match/live-scores/recent-matches',
        'https://www.cricbuzz.com/cricket-match/live-scores/completed-matches'
    ];

    const foundMap = new Map();
    await Promise.allSettled(
        urls.map(async (url) => {
            const resp = await axios.get(url, { headers: CB_HEADERS, timeout: 6000 });
            const html = typeof resp.data === 'string' ? resp.data : '';
            const regex = /\/(?:live-cricket-scores|live-cricket-scorecard|cricket-scores)\/(\d+)\/([a-z0-9-]+)/gi;
            let m;
            while ((m = regex.exec(html)) !== null) {
                const id = m[1];
                const slug = m[2].toLowerCase();
                if (!foundMap.has(id)) {
                    foundMap.set(id, { id, slug });
                }
            }
        })
    );

    const items = Array.from(foundMap.values());
    indexCache.items = items;
    indexCache.expiresAt = Date.now() + INDEX_TTL_MS;
    return items;
}

function matchSlugMatchesTeams(slug, t1Tokens, t2Tokens) {
    if (!slug || t1Tokens.length === 0 || t2Tokens.length === 0) return false;
    const parts = slug.split('-');
    const slugSpaced = slug.replace(/-/g, ' ');
    const hasToken = (tok) => parts.includes(tok) || slugSpaced.includes(tok);
    return t1Tokens.some(hasToken) && t2Tokens.some(hasToken);
}

function extractBalancedJson(html, marker) {
    const idx = html.indexOf(marker);
    if (idx === -1) return null;

    const start = html.indexOf('{', idx + marker.length);
    if (start === -1) return null;

    let depth = 0;
    let end = -1;
    let inStr = false;

    for (let i = start; i < html.length; i++) {
        const ch = html[i];
        if (ch === '\\' && html[i + 1] === '"' && html[i - 1] !== '\\') {
            inStr = !inStr;
            i++;
            continue;
        }
        if (!inStr) {
            if (ch === '{') depth++;
            else if (ch === '}') {
                depth--;
                if (depth === 0) {
                    end = i + 1;
                    break;
                }
            }
        }
    }

    if (end === -1) return null;
    const rawEscaped = html.slice(start, end);
    return JSON.parse(rawEscaped.replace(/\\"/g, '"').replace(/\\\\/g, '\\'));
}

function normalizeScoreCard(rawScoreCard = []) {
    return rawScoreCard.map((inn) => {
        const batData = inn.batTeamDetails?.batsmenData || {};
        const bowlData = inn.bowlTeamDetails?.bowlersData || {};

        const batsman = Object.values(batData)
            .filter((b) => b && b.batName)
            .map((b) => {
                const hasBatted = (b.balls ?? 0) > 0 || (b.runs ?? 0) > 0 || Boolean(b.outDesc);
                return {
                    id: b.batId ? String(b.batId) : b.batName,
                    name: b.batName,
                    runs: b.runs ?? 0,
                    balls: b.balls ?? 0,
                    fours: b.fours ?? 0,
                    sixes: b.sixes ?? 0,
                    strikeRate: b.strikeRate ?? '0.00',
                    outDesc: b.outDesc ? b.outDesc : (hasBatted ? 'not out' : 'yet to bat')
                };
            });

        const bowler = Object.values(bowlData)
            .filter((b) => b && b.bowlName)
            .map((b) => ({
                id: b.bowlId ? String(b.bowlId) : b.bowlName,
                name: b.bowlName,
                overs: b.overs ?? 0,
                maidens: b.maidens ?? 0,
                runs: b.runs ?? 0,
                wickets: b.wickets ?? 0,
                economy: b.economy ?? 0
            }));

        return {
            inningsId: inn.inningsId,
            batTeamDetails: {
                batTeamName: inn.batTeamDetails?.batTeamName || inn.batTeamDetails?.batTeamShortName || 'Inning',
                batTeamShortName: inn.batTeamDetails?.batTeamShortName || ''
            },
            scoreDetails: {
                runs: inn.scoreDetails?.runs ?? 0,
                wickets: inn.scoreDetails?.wickets ?? 0,
                overs: inn.scoreDetails?.overs ?? 0
            },
            extras: {
                total: inn.extrasData?.total ?? 0
            },
            batsman,
            bowler
        };
    });
}

async function fetchScorecardByCricbuzzId(cbId) {
    const cacheKey = `cb:${cbId}`;
    const cached = scorecardCache.get(cacheKey);
    if (cached && Date.now() < cached.expiresAt) {
        return cached.data;
    }

    const resp = await axios.get(`https://www.cricbuzz.com/live-cricket-scorecard/${cbId}`, {
        headers: CB_HEADERS,
        timeout: 7000
    });
    const html = typeof resp.data === 'string' ? resp.data : '';
    const parsed = extractBalancedJson(html, '\\"scorecardApiData\\":');
    const matchHeader = extractBalancedJson(html, '\\"matchHeader\\":');

    const rawScoreCard = parsed?.scoreCard;
    if (!Array.isArray(rawScoreCard) || rawScoreCard.length === 0) {
        scorecardCache.set(cacheKey, { data: null, expiresAt: Date.now() + SCORECARD_TTL_MS });
        return null;
    }

    const scoreCard = normalizeScoreCard(rawScoreCard);
    const result = {
        cbId: String(cbId),
        scoreCard,
        matchHeader: matchHeader || null
    };
    scorecardCache.set(cacheKey, { data: result, expiresAt: Date.now() + SCORECARD_TTL_MS });
    return result;
}

async function getLivePlayerScorecard(team1, team2) {
    try {
        const t1Tokens = normalizeTeamTokens(team1);
        const t2Tokens = normalizeTeamTokens(team2);
        if (t1Tokens.length === 0 || t2Tokens.length === 0) return null;

        const index = await getCricbuzzMatchIndex();
        const matched = index.find((item) => matchSlugMatchesTeams(item.slug, t1Tokens, t2Tokens));
        if (!matched) return null;

        const data = await fetchScorecardByCricbuzzId(matched.id);
        return data?.scoreCard || null;
    } catch (err) {
        console.warn('[LiveScorecardService] Lookup skipped:', err.message);
        return null;
    }
}

async function getCricbuzzMatchDetail(cbId) {
    try {
        const data = await fetchScorecardByCricbuzzId(cbId);
        if (!data) return null;

        const h = data.matchHeader || {};
        const t1 = h.team1 || {};
        const t2 = h.team2 || {};
        const t1Name = t1.name || data.scoreCard?.[0]?.batTeamDetails?.batTeamName || 'Team 1';
        const t2Name = t2.name || data.scoreCard?.[1]?.batTeamDetails?.batTeamName || 'Team 2';

        const findTeamScore = (name) => {
            const inn = (data.scoreCard || []).filter(
                (s) => (s.batTeamDetails?.batTeamName || '').toLowerCase() === name.toLowerCase()
            );
            if (inn.length === 0) return '';
            return inn
                .map((s) => `${s.scoreDetails.runs}/${s.scoreDetails.wickets} (${s.scoreDetails.overs} ov)`)
                .join(' & ');
        };

        return {
            matchId: `cb-${cbId}`,
            seriesName: h.seriesName || 'Live Cricket Series',
            matchDesc: h.matchDescription || h.matchFormat || 'Match',
            matchFormat: h.matchFormat || 'CRICKET',
            startDate: h.matchStartTimestamp ? new Date(h.matchStartTimestamp).toISOString() : new Date().toISOString(),
            state: h.state || 'In Progress',
            status: h.status || 'Live',
            sportscoreStatus: (h.state || '').toLowerCase().includes('complete') ? 'finished' : 'live',
            venue: h.venue ? `${h.venue.ground || ''}${h.venue.city ? `, ${h.venue.city}` : ''}` : 'International',
            team1: {
                name: t1Name,
                shortName: t1.shortName || t1Name.slice(0, 3).toUpperCase(),
                score: findTeamScore(t1Name)
            },
            team2: {
                name: t2Name,
                shortName: t2.shortName || t2Name.slice(0, 3).toUpperCase(),
                score: findTeamScore(t2Name)
            },
            scoreCard: data.scoreCard
        };
    } catch (err) {
        console.warn('[LiveScorecardService] Detail failed:', err.message);
        return null;
    }
}

async function getLiveMatchFeed() {
    if (Date.now() < liveFeedCache.expiresAt && liveFeedCache.matches.length > 0) {
        return liveFeedCache.matches;
    }

    try {
        const index = await getCricbuzzMatchIndex();
        const majorKeywords = ['test', 't20i', 'odi', 'big-bash', 'ipl', 'psl', 'cpl', 'sa20', 'super-smash', 'ashes'];
        const majorMatches = index.filter((item) => majorKeywords.some((kw) => item.slug.includes(kw))).slice(0, 8);

        const settled = await Promise.allSettled(majorMatches.map((m) => getCricbuzzMatchDetail(m.id)));
        const matches = settled
            .filter((r) => r.status === 'fulfilled' && r.value)
            .map((r) => r.value);

        liveFeedCache.matches = matches;
        liveFeedCache.expiresAt = Date.now() + LIVE_FEED_TTL_MS;
        return matches;
    } catch (err) {
        console.warn('[LiveScorecardService] Live feed skipped:', err.message);
        return [];
    }
}

module.exports = {
    getLivePlayerScorecard,
    getCricbuzzMatchDetail,
    getLiveMatchFeed
};
