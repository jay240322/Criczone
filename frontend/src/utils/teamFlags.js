// Shared team flag & crest resolver for Home, LiveScore, and ScorecardDetails

const COUNTRY_FLAG_URLS = {
    'india': 'https://flagcdn.com/w320/in.png',
    'ind': 'https://flagcdn.com/w320/in.png',
    'india women': 'https://flagcdn.com/w320/in.png',
    'australia': 'https://flagcdn.com/w320/au.png',
    'aus': 'https://flagcdn.com/w320/au.png',
    'australia women': 'https://flagcdn.com/w320/au.png',
    'england': 'https://flagcdn.com/w320/gb-eng.png',
    'eng': 'https://flagcdn.com/w320/gb-eng.png',
    'england women': 'https://flagcdn.com/w320/gb-eng.png',
    'pakistan': 'https://flagcdn.com/w320/pk.png',
    'pak': 'https://flagcdn.com/w320/pk.png',
    'pakistan women': 'https://flagcdn.com/w320/pk.png',
    'new zealand': 'https://flagcdn.com/w320/nz.png',
    'nz': 'https://flagcdn.com/w320/nz.png',
    'new zealand women': 'https://flagcdn.com/w320/nz.png',
    'south africa': 'https://flagcdn.com/w320/za.png',
    'sa': 'https://flagcdn.com/w320/za.png',
    'rsa': 'https://flagcdn.com/w320/za.png',
    'south africa women': 'https://flagcdn.com/w320/za.png',
    'sri lanka': 'https://flagcdn.com/w320/lk.png',
    'sl': 'https://flagcdn.com/w320/lk.png',
    'sri lanka women': 'https://flagcdn.com/w320/lk.png',
    'bangladesh': 'https://flagcdn.com/w320/bd.png',
    'ban': 'https://flagcdn.com/w320/bd.png',
    'bangladesh women': 'https://flagcdn.com/w320/bd.png',
    'afghanistan': 'https://flagcdn.com/w320/af.png',
    'afg': 'https://flagcdn.com/w320/af.png',
    'afghanistan women': 'https://flagcdn.com/w320/af.png',
    'ireland': 'https://flagcdn.com/w320/ie.png',
    'ire': 'https://flagcdn.com/w320/ie.png',
    'ireland women': 'https://flagcdn.com/w320/ie.png',
    'zimbabwe': 'https://flagcdn.com/w320/zw.png',
    'zim': 'https://flagcdn.com/w320/zw.png',
    'zimbabwe women': 'https://flagcdn.com/w320/zw.png',
    'netherlands': 'https://flagcdn.com/w320/nl.png',
    'ned': 'https://flagcdn.com/w320/nl.png',
    'neth': 'https://flagcdn.com/w320/nl.png',
    'netherlands women': 'https://flagcdn.com/w320/nl.png',
    'scotland': 'https://flagcdn.com/w320/gb-sct.png',
    'sco': 'https://flagcdn.com/w320/gb-sct.png',
    'scotland women': 'https://flagcdn.com/w320/gb-sct.png',
    'nepal': 'https://flagcdn.com/w320/np.png',
    'nep': 'https://flagcdn.com/w320/np.png',
    'uae': 'https://flagcdn.com/w320/ae.png',
    'united arab emirates': 'https://flagcdn.com/w320/ae.png',
    'united arab emirates women': 'https://flagcdn.com/w320/ae.png',
    'uae women': 'https://flagcdn.com/w320/ae.png',
    'usa': 'https://flagcdn.com/w320/us.png',
    'united states': 'https://flagcdn.com/w320/us.png',
    'united states of america': 'https://flagcdn.com/w320/us.png',
    'canada': 'https://flagcdn.com/w320/ca.png',
    'can': 'https://flagcdn.com/w320/ca.png',
    'oman': 'https://flagcdn.com/w320/om.png',
    'oman women': 'https://flagcdn.com/w320/om.png',
    'namibia': 'https://flagcdn.com/w320/na.png',
    'nam': 'https://flagcdn.com/w320/na.png',
    'papua new guinea': 'https://flagcdn.com/w320/pg.png',
    'png': 'https://flagcdn.com/w320/pg.png',
    'bhutan': 'https://flagcdn.com/w320/bt.png',
    'maldives': 'https://flagcdn.com/w320/mv.png',
    'hong kong': 'https://flagcdn.com/w320/hk.png',
    'west indies': 'https://flagcdn.com/w320/bb.png',
    'west indies women': 'https://flagcdn.com/w320/bb.png',
    'wi': 'https://flagcdn.com/w320/bb.png',
    'thailand': 'https://flagcdn.com/w320/th.png',
    'thailand women': 'https://flagcdn.com/w320/th.png',
    'malaysia': 'https://flagcdn.com/w320/my.png',
    'malaysia women': 'https://flagcdn.com/w320/my.png',
    'denmark': 'https://flagcdn.com/w320/dk.png',
    'denmark women': 'https://flagcdn.com/w320/dk.png',
    'qatar': 'https://flagcdn.com/w320/qa.png',
    'qatar women': 'https://flagcdn.com/w320/qa.png',
    'uganda': 'https://flagcdn.com/w320/ug.png',
    'uganda women': 'https://flagcdn.com/w320/ug.png',
    'kenya': 'https://flagcdn.com/w320/ke.png',
    'france': 'https://flagcdn.com/w320/fr.png',
    'spain': 'https://flagcdn.com/w320/es.png',
    'germany': 'https://flagcdn.com/w320/de.png',
    'italy': 'https://flagcdn.com/w320/it.png',
    'brazil': 'https://flagcdn.com/w320/br.png',
    'jersey': 'https://flagcdn.com/w320/je.png',
    // BBL fallbacks
    'sydney sixers': 'https://flagcdn.com/w320/au.png',
    'brisbane heat': 'https://flagcdn.com/w320/au.png',
    'perth scorchers': 'https://flagcdn.com/w320/au.png',
    'melbourne stars': 'https://flagcdn.com/w320/au.png',
    'melbourne renegades': 'https://flagcdn.com/w320/au.png',
    'adelaide strikers': 'https://flagcdn.com/w320/au.png',
    'hobart hurricanes': 'https://flagcdn.com/w320/au.png',
    'sydney thunder': 'https://flagcdn.com/w320/au.png'
};

// IPL Team real badge fallbacks (distinct branded colors when SportScore logo is absent)
const IPL_BADGE_URLS = {
    'csk': 'https://placehold.co/96x64/facc15/0f172a?text=CSK',
    'chennai super kings': 'https://placehold.co/96x64/facc15/0f172a?text=CSK',
    'rcb': 'https://placehold.co/96x64/dc2626/ffffff?text=RCB',
    'royal challengers bangalore': 'https://placehold.co/96x64/dc2626/ffffff?text=RCB',
    'royal challengers bengaluru': 'https://placehold.co/96x64/dc2626/ffffff?text=RCB',
    'mi': 'https://placehold.co/96x64/1d4ed8/ffffff?text=MI',
    'mumbai indians': 'https://placehold.co/96x64/1d4ed8/ffffff?text=MI',
    'kkr': 'https://placehold.co/96x64/581c87/facc15?text=KKR',
    'kolkata knight riders': 'https://placehold.co/96x64/581c87/facc15?text=KKR',
    'srh': 'https://placehold.co/96x64/ea580c/0f172a?text=SRH',
    'sunrisers hyderabad': 'https://placehold.co/96x64/ea580c/0f172a?text=SRH',
    'dc': 'https://placehold.co/96x64/1e40af/ef4444?text=DC',
    'delhi capitals': 'https://placehold.co/96x64/1e40af/ef4444?text=DC',
    'pbks': 'https://placehold.co/96x64/b91c1c/fef08a?text=PBKS',
    'punjab kings': 'https://placehold.co/96x64/b91c1c/fef08a?text=PBKS',
    'rr': 'https://placehold.co/96x64/db2777/ffffff?text=RR',
    'rajasthan royals': 'https://placehold.co/96x64/db2777/ffffff?text=RR',
    'lsg': 'https://placehold.co/96x64/0284c7/ffffff?text=LSG',
    'lucknow super giants': 'https://placehold.co/96x64/0284c7/ffffff?text=LSG',
    'gt': 'https://placehold.co/96x64/1e293b/facc15?text=GT',
    'gujarat titans': 'https://placehold.co/96x64/1e293b/facc15?text=GT'
};

const MAJOR_INTERNATIONAL_TEAMS = [
    'india', 'australia', 'england', 'pakistan', 'new zealand',
    'south africa', 'sri lanka', 'bangladesh', 'afghanistan',
    'west indies', 'ireland', 'zimbabwe', 'netherlands', 'scotland',
    'nepal', 'uae', 'united arab emirates', 'usa', 'united states', 'canada', 'namibia', 'oman'
];

const MINOR_MATCH_REGEX = /\b(d[1-5]\b|d[1-5]\s*trophy|div(?:ision)?\s*\d|district|club|academy|corporate|ecs\b|t10\b|u-?19|under-?19|melbourne super league|premier league\s*\(div|amateur|local|masters|legends|veterans|school|college|university| xi\b)/i;

const MAJOR_LEAGUE_KEYWORDS = [
    'icc', 'world cup', 'champions trophy', 'world test championship', 'wtc',
    'indian premier league', 'ipl', 'wpl', 'women\'s premier league',
    'big bash league', 'bbl', 'wbbl', 'pakistan super league', 'psl',
    'caribbean premier league', 'cpl', 'sa20', 'ilt20', 'the hundred',
    'major league cricket', 'mlc', 'asia cup', 'ashes', 'border-gavaskar',
    'test series', 'odi series', 't20 series', 't20i', 't20 international',
    'ranji trophy', 'vijay hazare', 'duleep trophy', 'syed mushtaq ali'
];

export function isMajorMatch(match) {
    if (!match) return false;
    const mInfo = match.matchInfo || match;
    const series = (mInfo.seriesName || match.series?.name || '').toLowerCase();
    const desc = (mInfo.matchDesc || match.description || '').toLowerCase();
    const t1 = (mInfo.team1?.name || mInfo.team1?.teamName || '').toLowerCase();
    const t2 = (mInfo.team2?.name || mInfo.team2?.teamName || '').toLowerCase();
    const combined = `${series} ${desc}`;

    // Strictly reject minor division/club/D3 trophy/T10 noise
    if (MINOR_MATCH_REGEX.test(combined) || MINOR_MATCH_REGEX.test(t1) || MINOR_MATCH_REGEX.test(t2)) {
        return false;
    }

    const t1Major = MAJOR_INTERNATIONAL_TEAMS.some((team) => t1 === team || t1.startsWith(`${team} `));
    const t2Major = MAJOR_INTERNATIONAL_TEAMS.some((team) => t2 === team || t2.startsWith(`${team} `));
    if (t1Major && t2Major) return true;

    return MAJOR_LEAGUE_KEYWORDS.some((kw) => combined.includes(kw));
}

export function getTeamFlagUrl(teamObj, teamName = '') {
    const candidates = [
        teamObj?.name,
        teamObj?.teamName,
        teamName,
        teamObj?.shortName,
        teamObj?.teamSName
    ]
        .filter(Boolean)
        .map((s) => String(s).toLowerCase().trim());

    // 1. Always use crisp country flags for national teams
    for (const key of candidates) {
        if (COUNTRY_FLAG_URLS[key]) return COUNTRY_FLAG_URLS[key];
    }

    // 2. Partial match for international squads (e.g., "India Women", "Australia A")
    for (const candidate of candidates) {
        for (const team of MAJOR_INTERNATIONAL_TEAMS) {
            if (candidate.startsWith(team) && COUNTRY_FLAG_URLS[team]) {
                return COUNTRY_FLAG_URLS[team];
            }
        }
    }

    // 3. Prefer SportScore's real team logo for franchises/leagues (e.g., IPL, BBL, PSL)
    if (teamObj?.logo && String(teamObj.logo).startsWith('http')) return teamObj.logo;
    if (teamObj?.image && String(teamObj.image).startsWith('http')) return teamObj.image;

    // 4. Clean branded IPL team badges (avoiding broken placeholder PNGs)
    for (const key of candidates) {
        if (IPL_BADGE_URLS[key]) return IPL_BADGE_URLS[key];
    }

    if (teamObj?.imageId) return `https://static.cricbuzz.com/a/img/v1/i1/c${teamObj.imageId}/i.jpg`;
    return null;
}

export function getTeamInitials(name = '') {
    const cleaned = String(name).trim();
    if (!cleaned) return 'TM';
    const words = cleaned.split(/\s+/);
    if (words.length === 1) return words[0].substring(0, 3).toUpperCase();
    return words.map((w) => w[0]).join('').substring(0, 3).toUpperCase();
}
