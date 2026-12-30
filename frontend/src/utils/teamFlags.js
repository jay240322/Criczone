// Shared team flag & crest resolver for Home, LiveScore, and ScorecardDetails

const TEAM_FLAG_URLS = {
    // International Men's & Women's Teams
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
    'ireland': 'https://flagcdn.com/w320/ie.png',
    'ire': 'https://flagcdn.com/w320/ie.png',
    'zimbabwe': 'https://flagcdn.com/w320/zw.png',
    'zim': 'https://flagcdn.com/w320/zw.png',
    'netherlands': 'https://flagcdn.com/w320/nl.png',
    'ned': 'https://flagcdn.com/w320/nl.png',
    'neth': 'https://flagcdn.com/w320/nl.png',
    'scotland': 'https://flagcdn.com/w320/gb-sct.png',
    'sco': 'https://flagcdn.com/w320/gb-sct.png',
    'nepal': 'https://flagcdn.com/w320/np.png',
    'nep': 'https://flagcdn.com/w320/np.png',
    'uae': 'https://flagcdn.com/w320/ae.png',
    'united arab emirates': 'https://flagcdn.com/w320/ae.png',
    'usa': 'https://flagcdn.com/w320/us.png',
    'united states': 'https://flagcdn.com/w320/us.png',
    'united states of america': 'https://flagcdn.com/w320/us.png',
    'canada': 'https://flagcdn.com/w320/ca.png',
    'can': 'https://flagcdn.com/w320/ca.png',
    'oman': 'https://flagcdn.com/w320/om.png',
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
    'afghanistan women': 'https://flagcdn.com/w320/af.png',
    'ireland women': 'https://flagcdn.com/w320/ie.png',
    'zimbabwe women': 'https://flagcdn.com/w320/zw.png',
    'netherlands women': 'https://flagcdn.com/w320/nl.png',
    'scotland women': 'https://flagcdn.com/w320/gb-sct.png',
    'thailand': 'https://flagcdn.com/w320/th.png',
    'thailand women': 'https://flagcdn.com/w320/th.png',
    'united arab emirates women': 'https://flagcdn.com/w320/ae.png',
    'uae women': 'https://flagcdn.com/w320/ae.png',
    'malaysia': 'https://flagcdn.com/w320/my.png',
    'malaysia women': 'https://flagcdn.com/w320/my.png',
    'denmark': 'https://flagcdn.com/w320/dk.png',
    'denmark women': 'https://flagcdn.com/w320/dk.png',
    'qatar': 'https://flagcdn.com/w320/qa.png',
    'qatar women': 'https://flagcdn.com/w320/qa.png',
    'oman women': 'https://flagcdn.com/w320/om.png',
    'uganda': 'https://flagcdn.com/w320/ug.png',
    'uganda women': 'https://flagcdn.com/w320/ug.png',
    'kenya': 'https://flagcdn.com/w320/ke.png',
    'france': 'https://flagcdn.com/w320/fr.png',
    'spain': 'https://flagcdn.com/w320/es.png',
    'germany': 'https://flagcdn.com/w320/de.png',
    'italy': 'https://flagcdn.com/w320/it.png',
    'brazil': 'https://flagcdn.com/w320/br.png',
    'jersey': 'https://flagcdn.com/w320/je.png',

    // IPL Teams (local flags in public/images/flags)
    'csk': '/images/flags/csk.png',
    'chennai super kings': '/images/flags/csk.png',
    'rcb': '/images/flags/rcb.png',
    'royal challengers bangalore': '/images/flags/rcb.png',
    'royal challengers bengaluru': '/images/flags/rcb.png',
    'mi': '/images/flags/mi.png',
    'mumbai indians': '/images/flags/mi.png',
    'kkr': '/images/flags/kkr.png',
    'kolkata knight riders': '/images/flags/kkr.png',
    'srh': '/images/flags/srh.png',
    'sunrisers hyderabad': '/images/flags/srh.png',
    'dc': '/images/flags/dc.png',
    'delhi capitals': '/images/flags/dc.png',
    'pbks': '/images/flags/pbks.png',
    'punjab kings': '/images/flags/pbks.png',
    'rr': '/images/flags/rr.png',
    'rajasthan royals': '/images/flags/rr.png',
    'lsg': '/images/flags/lsg.png',
    'lucknow super giants': '/images/flags/lsg.png',
    'gt': '/images/flags/gt.png',
    'gujarat titans': '/images/flags/gt.png',

    // BBL & Major League Teams (country flag fallback if no logo provided)
    'sydney sixers': 'https://flagcdn.com/w320/au.png',
    'brisbane heat': 'https://flagcdn.com/w320/au.png',
    'perth scorchers': 'https://flagcdn.com/w320/au.png',
    'melbourne stars': 'https://flagcdn.com/w320/au.png',
    'melbourne renegades': 'https://flagcdn.com/w320/au.png',
    'adelaide strikers': 'https://flagcdn.com/w320/au.png',
    'hobart hurricanes': 'https://flagcdn.com/w320/au.png',
    'sydney thunder': 'https://flagcdn.com/w320/au.png'
};

const MAJOR_INTERNATIONAL_TEAMS = [
    'india', 'australia', 'england', 'pakistan', 'new zealand',
    'south africa', 'sri lanka', 'bangladesh', 'afghanistan',
    'west indies', 'ireland', 'zimbabwe', 'netherlands', 'scotland'
];

const MAJOR_LEAGUE_KEYWORDS = [
    'icc', 'world cup', 'champions trophy', 'world test championship', 'wtc',
    'ipl', 'indian premier league', 'wpl', 'women\'s premier league',
    'big bash', 'bbl', 'wbbl', 'psl', 'pakistan super league',
    'cpl', 'caribbean premier league', 'sa20', 'ilt20', 'the hundred',
    'vitality blast', 'major league cricket', 'mlc', 'asia cup',
    'ashes', 'border-gavaskar', 'test series', 'odi series', 't20i', 't20 international',
    'tour of'
];

export function isMajorMatch(match) {
    if (!match) return false;
    const mInfo = match.matchInfo || match;
    const series = (mInfo.seriesName || match.series?.name || '').toLowerCase();
    const desc = (mInfo.matchDesc || match.description || '').toLowerCase();
    const t1 = (mInfo.team1?.name || mInfo.team1?.teamName || '').toLowerCase();
    const t2 = (mInfo.team2?.name || mInfo.team2?.teamName || '').toLowerCase();
    const combined = `${series} ${desc}`;

    if (match.json?.competition_popular === true) return true;
    if (MAJOR_LEAGUE_KEYWORDS.some((kw) => combined.includes(kw))) return true;

    const t1Major = MAJOR_INTERNATIONAL_TEAMS.some((team) => t1.includes(team));
    const t2Major = MAJOR_INTERNATIONAL_TEAMS.some((team) => t2.includes(team));
    return t1Major && t2Major;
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

    for (const key of candidates) {
        if (TEAM_FLAG_URLS[key]) return TEAM_FLAG_URLS[key];
    }

    // Partial match for international squads (e.g., "India A", "England Lions", "South Africa Women")
    for (const candidate of candidates) {
        for (const team of MAJOR_INTERNATIONAL_TEAMS) {
            if (candidate.startsWith(team)) {
                return TEAM_FLAG_URLS[team];
            }
        }
    }

    if (teamObj?.logo) return teamObj.logo;
    if (teamObj?.imageId) return `https://static.cricbuzz.com/a/img/v1/i1/c${teamObj.imageId}/i.jpg`;
    if (teamObj?.image) return teamObj.image;
    return null;
}

export function getTeamInitials(name = '') {
    const cleaned = String(name).trim();
    if (!cleaned) return 'TM';
    const words = cleaned.split(/\s+/);
    if (words.length === 1) return words[0].substring(0, 3).toUpperCase();
    return words.map((w) => w[0]).join('').substring(0, 3).toUpperCase();
}
