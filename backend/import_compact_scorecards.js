/**
 * Compact Cricsheet Scorecard Importer
 *
 * Reads historical match JSON files from backend/uploads/all_json(2)/,
 * builds compact team totals, match result status, and full player-by-player
 * batting & bowling scoreCard arrays (WITHOUT huge ball-by-ball deliveries),
 * and bulk-upserts them into MongoDB Atlas (`criczone` database).
 *
 * Usage:
 *   MONGO_URI="mongodb+srv://..." node backend/import_compact_scorecards.js
 *   MONGO_URI="mongodb+srv://..." node backend/import_compact_scorecards.js --all
 *   MONGO_URI="mongodb+srv://..." node backend/import_compact_scorecards.js --limit 1000
 */

const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
require('dotenv').config({ path: path.join(__dirname, '.env') });

const Score = require('./models/Score');

const JSON_DIR = path.join(__dirname, 'uploads', 'all_json(2)');
const BATCH_SIZE = 200;

const MAJOR_TEAMS = new Set([
    'india', 'australia', 'england', 'south africa', 'new zealand',
    'pakistan', 'sri lanka', 'west indies', 'bangladesh', 'afghanistan',
    'ireland', 'zimbabwe', 'netherlands', 'scotland', 'nepal', 'uae',
    'chennai super kings', 'mumbai indians', 'royal challengers bangalore',
    'royal challengers bengaluru', 'kolkata knight riders', 'sunrisers hyderabad',
    'delhi capitals', 'punjab kings', 'rajasthan royals', 'lucknow super giants',
    'gujarat titans'
]);

function buildOutcomeStatus(outcome = {}) {
    if (outcome.winner) {
        if (outcome.by?.runs) return `${outcome.winner} won by ${outcome.by.runs} runs`;
        if (outcome.by?.wickets) return `${outcome.winner} won by ${outcome.by.wickets} wickets`;
        if (outcome.by?.innings) return `${outcome.winner} won by an innings`;
        return `${outcome.winner} won`;
    }
    if (outcome.result) {
        return outcome.result.charAt(0).toUpperCase() + outcome.result.slice(1);
    }
    return 'Result';
}

function summarizeInning(inning) {
    const batStats = {};
    const bowlStats = {};
    let totalRuns = 0;
    let totalWickets = 0;
    let extrasTotal = 0;
    let legalBallsInInning = 0;

    for (const over of inning.overs || []) {
        let overRuns = 0;
        let lastBowler = null;
        for (const ball of over.deliveries || []) {
            const batter = ball.batter;
            const bowler = ball.bowler;
            lastBowler = bowler;

            if (!batStats[batter]) {
                batStats[batter] = { name: batter, runs: 0, balls: 0, fours: 0, sixes: 0, outDesc: '' };
            }
            if (!bowlStats[bowler]) {
                bowlStats[bowler] = { name: bowler, balls: 0, runs: 0, wickets: 0, maidens: 0 };
            }

            const batRuns = ball.runs?.batter || 0;
            const ballTotal = ball.runs?.total || 0;
            const ballExtras = ball.runs?.extras || 0;

            totalRuns += ballTotal;
            extrasTotal += ballExtras;
            batStats[batter].runs += batRuns;

            const isWide = Boolean(ball.extras?.wides);
            const isNoBall = Boolean(ball.extras?.noballs);
            if (!isWide) batStats[batter].balls += 1;
            if (batRuns === 4) batStats[batter].fours += 1;
            if (batRuns === 6) batStats[batter].sixes += 1;

            let bowlerRuns = batRuns + (ball.extras?.wides || 0) + (ball.extras?.noballs || 0);
            bowlStats[bowler].runs += bowlerRuns;
            overRuns += bowlerRuns;

            if (!isWide && !isNoBall) {
                bowlStats[bowler].balls += 1;
                legalBallsInInning += 1;
            }

            if (Array.isArray(ball.wickets)) {
                for (const w of ball.wickets) {
                    totalWickets += 1;
                    const outName = w.player_out;
                    if (outName && batStats[outName]) {
                        batStats[outName].outDesc = w.kind || 'out';
                    }
                    if (['bowled', 'caught', 'lbw', 'stumped', 'caught and bowled', 'hit wicket'].includes(w.kind)) {
                        bowlStats[bowler].wickets += 1;
                    }
                }
            }
        }
        if (overRuns === 0 && lastBowler && bowlStats[lastBowler]) {
            bowlStats[lastBowler].maidens += 1;
        }
    }

    const oversStr = `${Math.floor(legalBallsInInning / 6)}.${legalBallsInInning % 6}`;
    const batsman = Object.values(batStats).map((b) => ({
        name: b.name,
        runs: b.runs,
        balls: b.balls,
        fours: b.fours,
        sixes: b.sixes,
        strikeRate: b.balls > 0 ? ((b.runs / b.balls) * 100).toFixed(2) : '0.00',
        outDesc: b.outDesc || 'not out'
    }));

    const bowler = Object.values(bowlStats).map((b) => ({
        name: b.name,
        overs: `${Math.floor(b.balls / 6)}.${b.balls % 6}`,
        maidens: b.maidens,
        runs: b.runs,
        wickets: b.wickets,
        economy: b.balls > 0 ? (b.runs / (b.balls / 6)).toFixed(2) : '0.00'
    }));

    return {
        team: inning.team || 'Inning',
        runs: totalRuns,
        wickets: totalWickets,
        overs: oversStr,
        extrasTotal,
        batsman,
        bowler
    };
}

function buildCompactDoc(matchId, parsed) {
    const info = parsed.info || {};
    const teams = Array.isArray(info.teams) ? info.teams : [];
    const t1Name = teams[0] || 'Team 1';
    const t2Name = teams[1] || 'Team 2';
    const innings = Array.isArray(parsed.innings) ? parsed.innings : [];

    const scoreCard = [];
    const t1Scores = [];
    const t2Scores = [];

    innings.forEach((inn, idx) => {
        const s = summarizeInning(inn);
        const formatted = `${s.runs}/${s.wickets}`;
        if (s.team.toLowerCase() === t1Name.toLowerCase()) t1Scores.push(formatted);
        else if (s.team.toLowerCase() === t2Name.toLowerCase()) t2Scores.push(formatted);

        scoreCard.push({
            inningsId: idx + 1,
            batTeamDetails: { batTeamName: s.team },
            scoreDetails: { runs: s.runs, wickets: s.wickets, overs: s.overs },
            extras: { total: s.extrasTotal },
            batsman: s.batsman,
            bowler: s.bowler
        });
    });

    const isMajor =
        MAJOR_TEAMS.has(t1Name.toLowerCase()) ||
        MAJOR_TEAMS.has(t2Name.toLowerCase()) ||
        /world cup|ipl|champions trophy|ashes|asia cup/i.test(info.event?.name || '');

    return {
        isMajor,
        doc: {
            matchId: String(matchId),
            seriesName: info.event?.name || `${info.match_type || 'Cricket'} Match`,
            matchDesc: info.event?.match_number
                ? `Match ${info.event.match_number}`
                : (info.match_type || 'Match'),
            matchFormat: info.match_type || 'CRICKET',
            startDate: info.dates?.[0] || null,
            endDate: info.dates?.[info.dates.length - 1] || null,
            state: 'Complete',
            status: buildOutcomeStatus(info.outcome),
            venue: [info.venue, info.city].filter(Boolean).join(', '),
            source: 'historical',
            team1: { name: t1Name, score: t1Scores.join(' & ') },
            team2: { name: t2Name, score: t2Scores.join(' & ') },
            scoreCard
        }
    };
}

async function run() {
    const args = process.argv.slice(2);
    const includeAll = args.includes('--all');
    const limitIdx = args.indexOf('--limit');
    const limit = limitIdx !== -1 ? parseInt(args[limitIdx + 1], 10) : (includeAll ? Infinity : 2000);

    if (!process.env.MONGO_URI) {
        console.error('Error: MONGO_URI is required.');
        process.exit(1);
    }
    if (!fs.existsSync(JSON_DIR)) {
        console.error(`Error: Directory not found: ${JSON_DIR}`);
        process.exit(1);
    }

    await mongoose.connect(process.env.MONGO_URI, { dbName: process.env.MONGO_DB_NAME || 'criczone' });
    console.log('Connected to MongoDB (criczone)');

    const files = fs.readdirSync(JSON_DIR).filter((f) => f.endsWith('.json'));
    console.log(`Found ${files.length} JSON files. Mode: ${includeAll ? 'ALL' : `major up to ${limit}`}`);

    let batch = [];
    let processed = 0;

    for (const file of files) {
        if (processed >= limit) break;
        const matchId = path.basename(file, '.json');
        try {
            const raw = fs.readFileSync(path.join(JSON_DIR, file), 'utf-8');
            const parsed = JSON.parse(raw);
            if (!parsed?.info || !Array.isArray(parsed?.innings)) continue;

            const { isMajor, doc } = buildCompactDoc(matchId, parsed);
            if (!includeAll && !isMajor) continue;

            batch.push({
                updateOne: {
                    filter: { matchId: doc.matchId },
                    update: { $set: doc },
                    upsert: true
                }
            });
            processed += 1;

            if (batch.length >= BATCH_SIZE) {
                await Score.bulkWrite(batch, { ordered: false });
                console.log(`Upserted ${processed} compact scorecards...`);
                batch = [];
            }
        } catch {
            // Skip malformed file
        }
    }

    if (batch.length > 0) {
        await Score.bulkWrite(batch, { ordered: false });
    }

    console.log(`Done. Upserted ${processed} compact scorecards into MongoDB.`);
    await mongoose.disconnect();
}

run().catch((err) => {
    console.error('Import failed:', err);
    process.exit(1);
});
