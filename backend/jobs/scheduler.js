const cron = require("node-cron");
const syncScores = require("./syncScores");
const syncVideos = require("./syncVideos");

let isScoreSyncRunning = false;
let isVideoSyncRunning = false;

async function runScoreSync() {
    if (isScoreSyncRunning) {
        console.log("⏳ Previous score sync still running. Skipping...");
        return;
    }

    try {
        isScoreSyncRunning = true;
        await syncScores();
    } catch (err) {
        console.error(err);
    } finally {
        isScoreSyncRunning = false;
    }
}

async function runVideoSync() {
    if (isVideoSyncRunning) {
        console.log("⏳ Previous video sync still running. Skipping...");
        return;
    }

    try {
        isVideoSyncRunning = true;
        await syncVideos();
    } catch (err) {
        console.error("[Video Scheduler] Error:", err.message);
    } finally {
        isVideoSyncRunning = false;
    }
}

function startScheduler() {
    console.log("🕒 Live Score Scheduler Started");

    // First score sync
    runScoreSync();

    // Every 30 seconds
    cron.schedule("*/30 * * * * *", runScoreSync);

    // Automatic Cricket Video Synchronization (default: every 3 hours in Asia/Kolkata)
    const videoSyncEnabled = (process.env.VIDEO_SYNC_ENABLED || "true").toLowerCase() !== "false";
    if (videoSyncEnabled) {
        const videoCron = process.env.VIDEO_SYNC_CRON || "0 */3 * * *";
        const videoTz = process.env.VIDEO_SYNC_TIMEZONE || "Asia/Kolkata";

        if (!cron.validate(videoCron)) {
            console.error(`[Video Scheduler] Invalid VIDEO_SYNC_CRON expression "${videoCron}". Skipping video schedule.`);
            return;
        }

        console.log(`🎬 Video Sync Scheduler Started (${videoCron}, ${videoTz})`);

        // Non-blocking initial sync after MongoDB connects
        setTimeout(() => {
            runVideoSync().catch((err) => {
                console.warn("[Video Scheduler] Initial sync failed:", err.message);
            });
        }, 1500);

        cron.schedule(videoCron, runVideoSync, { timezone: videoTz });
    } else {
        console.log("🎬 Video Sync Scheduler Disabled (VIDEO_SYNC_ENABLED=false)");
    }
}

module.exports = startScheduler;
