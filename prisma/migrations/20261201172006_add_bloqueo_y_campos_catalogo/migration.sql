-- AlterTable
ALTER TABLE "Ambiente" ADD COLUMN     "capacidad" INTEGER,
ADD COLUMN     "pabellon" TEXT,
ADD COLUMN     "piso" INTEGER,
ADD COLUMN     "sede" TEXT DEFAULT 'Campus Monterrico',
ADD COLUMN     "tipo" TEXT;

-- AlterTable
ALTER TABLE "Categoria" ADD COLUMN     "prioridad" "Prioridad" NOT NULL DEFAULT 'MEDIA',
ADD COLUMN     "tiempoEsperado" INTEGER;

-- AlterTable
ALTER TABLE "Usuario" ADD COLUMN     "bloqueadoHasta" TIMESTAMP(3),
ADD COLUMN     "intentosFallidos" INTEGER NOT NULL DEFAULT 0;
