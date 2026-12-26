const { syncAllOfficialVideos } = require('../services/youtubeVideoService');

async function syncVideos() {
    try {
        console.log('[Video Sync] Starting official cricket video synchronization...');
        const summary = await syncAllOfficialVideos();
        console.log(
            `[Video Sync] Completed (${summary.mode}): ${summary.totalFetched} fetched, ${summary.inserted} inserted, ${summary.updated} updated across ${summary.channelsChecked} channels.`
        );
        if (summary.errors.length > 0) {
            console.warn('[Video Sync] Channel warnings:', summary.errors.join(' | '));
        }
        return summary;
    } catch (err) {
        console.error('[Video Sync] Failed:', err.message);
        return null;
    }
}

module.exports = syncVideos;
