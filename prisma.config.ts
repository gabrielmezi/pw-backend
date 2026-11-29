// Prisma 7 ya no carga .env automáticamente: se carga aquí
import "dotenv/config"
import { defineConfig, env } from "prisma/config"

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "node prisma/seed.js"
  },
  // En Prisma 7 la URL de conexión va en la config, no en schema.prisma
  datasource: {
    url: env("DATABASE_URL")
  }
})
