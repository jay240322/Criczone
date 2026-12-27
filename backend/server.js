const path = require("path");
require("dotenv").config({ path: path.join(__dirname, ".env") });

const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");

const startScheduler = require("./jobs/scheduler");

const app = express();
app.disable("x-powered-by");

// Security headers
app.use((req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    next();
});

// Middleware
app.use(cors());
app.use(express.json({ limit: "2mb" }));

// MongoDB Connection (cached for Vercel serverless reuse)
let cached = global.__criczoneMongoose;
if (!cached) {
    cached = global.__criczoneMongoose = { conn: null, promise: null };
}

async function connectDB() {
    if (cached.conn && mongoose.connection.readyState === 1) {
        return cached.conn;
    }

    if (!process.env.MONGO_URI) {
        throw new Error("MONGO_URI environment variable is not set.");
    }

    if (!cached.promise) {
        cached.promise = mongoose
            .connect(process.env.MONGO_URI, {
                dbName: process.env.MONGO_DB_NAME || "criczone",
                serverSelectionTimeoutMS: 8000,
            })
            .then((m) => {
                console.log("MongoDB connected successfully to CricZone database");
                return m;
            })
            .catch((err) => {
                cached.promise = null;
                throw err;
            });
    }

    cached.conn = await cached.promise;
    return cached.conn;
}

// Health check endpoints (do not require DB connection)
app.get("/", (req, res) => {
    res.json({
        service: "criczone-api",
        status: "ok",
        dbState: mongoose.connection.readyState,
    });
});

app.get("/api/health", async (req, res) => {
    if (!process.env.MONGO_URI) {
        return res.status(503).json({
            status: "degraded",
            db: "missing_mongo_uri",
            message: "MONGO_URI is not configured yet.",
        });
    }
    try {
        await connectDB();
        res.json({ status: "ok", db: "connected" });
    } catch (err) {
        res.status(503).json({
            status: "error",
            db: "disconnected",
            message: err.message,
        });
    }
});

// Ensure DB is connected before hitting API routes on serverless cold starts
app.use("/api", async (req, res, next) => {
    try {
        await connectDB();
        next();
    } catch (err) {
        console.error("MongoDB connection error:", err.message);
        res.status(503).json({
            message: "Database connection unavailable.",
            error: err.message,
        });
    }
});

// Routes
const apiRoutes = require("./routes/api");
app.use("/api", apiRoutes);

const playerRoutes = require("./routes/playerRoutes");
app.use("/api/players", playerRoutes);

const imageRoutes = require("./routes/imageRoutes");
app.use("/api/images", imageRoutes);

// Start Express Server & scheduler only in normal Node server
if (!process.env.VERCEL) {
    connectDB()
        .then(() => {
            startScheduler();
        })
        .catch((err) => {
            console.error("MongoDB connection error:", err);
            process.exit(1);
        });

    const PORT = process.env.PORT || 5000;
    app.listen(PORT, "0.0.0.0", () => {
        console.log(`Server running on port ${PORT}`);
    });
}

// Export for Vercel
module.exports = app;
