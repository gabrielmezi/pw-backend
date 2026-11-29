const origenes = (process.env.CORS_ORIGINS ?? "")
    .split(",")
    .map(function(url) {
        return url.trim()
    }).filter(Boolean)

export const corsOptions = {
    origin : origenes,
    methods : ["GET", "POST", "PUT", "DELETE"],
    allowedHeaders : ["Content-Type", "Authorization"]
}
