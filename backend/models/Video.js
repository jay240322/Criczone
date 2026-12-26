const mongoose = require('mongoose');

const videoSchema = new mongoose.Schema(
    {
        videoId: {
            type: String,
            required: true,
            unique: true,
            trim: true
        },
        title: {
            type: String,
            required: true,
            trim: true
        },
        description: {
            type: String,
            default: ''
        },
        thumbnail: {
            type: String,
            required: true
        },
        channelName: {
            type: String,
            required: true,
            default: 'Official Cricket Channel',
            trim: true
        },
        channelId: {
            type: String,
            required: true,
            trim: true
        },
        category: {
            type: String,
            enum: ['highlights', 'news', 'interviews', 'ipl'],
            default: 'highlights'
        },
        publishedAt: {
            type: Date,
            required: true,
            default: Date.now
        },
        videoUrl: {
            type: String,
            required: true
        },
        isActive: {
            type: Boolean,
            default: true
        },
        adminModified: {
            type: Boolean,
            default: false
        }
    },
    {
        timestamps: true
    }
);

videoSchema.index({ isActive: 1, publishedAt: -1 });
videoSchema.index({ category: 1, isActive: 1, publishedAt: -1 });
videoSchema.index({ title: 'text', description: 'text', channelName: 'text' });

module.exports = mongoose.model('Video', videoSchema);
