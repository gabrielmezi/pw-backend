import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from './generated/prisma/index.js'
import "dotenv/config"

const adapter = new PrismaPg({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false }
})
const prisma = new PrismaClient({ adapter })

async function main() {
  // Limpiar en orden por FKs
  await prisma.comentario.deleteMany()
  await prisma.ticketHistorial.deleteMany()
  await prisma.ticket.deleteMany()
  await prisma.usuarioCategoria.deleteMany()
  await prisma.ambiente.deleteMany()
  await prisma.categoria.deleteMany()
  await prisma.usuario.deleteMany()

  const admin = await prisma.usuario.create({
    data: { nombre: "Admin Ulima", email: "admin@ulima.edu.pe", password: "admin123", rol: "ADMIN",
      apellidos: "Ulima", telefono: "999111222", unidad: "Dirección de Infraestructura", vinculo: "Supervisor", ambienteHabitual: null }
  })
  const tecnico1 = await prisma.usuario.create({
    data: { nombre: "Carlos Técnico", email: "carlos@ulima.edu.pe", password: "tecnico123", rol: "TECNICO",
      apellidos: "Técnico", telefono: "999333444", unidad: "Redes", vinculo: "Técnico", ambienteHabitual: "Laboratorio A" }
  })
  const tecnico2 = await prisma.usuario.create({
    data: { nombre: "María Técnica", email: "maria@ulima.edu.pe", password: "tecnico123", rol: "TECNICO",
      apellidos: "Técnica", telefono: "999555666", unidad: "Software", vinculo: "Técnico", ambienteHabitual: "Aula 305" }
  })
  const sol1 = await prisma.usuario.create({
    data: { nombre: "Juan Solicitante", email: "juan@ulima.edu.pe", password: "user123", rol: "SOLICITANTE",
      apellidos: "Solicitante", telefono: "999777888", unidad: "Ingeniería de Sistemas", vinculo: "Alumno", ambienteHabitual: null }
  })
  const sol2 = await prisma.usuario.create({
    data: { nombre: "Ana Solicitante", email: "ana@ulima.edu.pe", password: "user123", rol: "SOLICITANTE",
      apellidos: "Solicitante", telefono: "999999000", unidad: "Ingeniería Industrial", vinculo: "Alumno", ambienteHabitual: null }
  })

  const catRedes = await prisma.categoria.create({
    data: { nombre: "Redes", descripcion: "Problemas de conectividad", prioridad: "ALTA", tiempoEsperado: 8 }
  })
  const catHardware = await prisma.categoria.create({
    data: { nombre: "Hardware", descripcion: "Equipos y periféricos", prioridad: "MEDIA", tiempoEsperado: 24 }
  })
  const catSoftware = await prisma.categoria.create({
    data: { nombre: "Software", descripcion: "Aplicaciones y licencias", prioridad: "BAJA", tiempoEsperado: 72 }
  })
  await prisma.categoria.create({
    data: { nombre: "Electricidad", descripcion: "Cortes de energía y tableros eléctricos", prioridad: "CRITICA", tiempoEsperado: 2 }
  })

  await prisma.usuarioCategoria.createMany({
    data: [
      { idUsuario: tecnico1.id, idCategoria: catRedes.id },
      { idUsuario: tecnico1.id, idCategoria: catHardware.id },
      { idUsuario: tecnico2.id, idCategoria: catSoftware.id },
    ]
  })

  // nombre = código del ambiente
  const amb1 = await prisma.ambiente.create({
    data: { nombre: "H-210", ubicacion: "Pabellón H - piso 2", tipo: "Laboratorio de redes", pabellon: "H", piso: 2, capacidad: 30 }
  })
  const amb2 = await prisma.ambiente.create({
    data: { nombre: "E-305", ubicacion: "Pabellón E - piso 3", tipo: "Aula", pabellon: "E", piso: 3, capacidad: 45 }
  })
  const amb3 = await prisma.ambiente.create({
    data: { nombre: "B-101", ubicacion: "Pabellón B - piso 1", tipo: "Biblioteca", pabellon: "B", piso: 1, capacidad: 120 }
  })
  await prisma.ambiente.create({
    data: { nombre: "A-201", ubicacion: "Pabellón A - piso 2", tipo: "Aula", pabellon: "A", piso: 2, capacidad: 40 }
  })

  const t1 = await prisma.ticket.create({
    data: {
      titulo: "No hay internet en el laboratorio",
      descripcion: "Desde ayer el laboratorio A no tiene conexión a internet.",
      estado: "EN_COLA",
      prioridad: "ALTA",
      idSolicitante: sol1.id,
      idCategoria: catRedes.id,
      idAmbiente: amb1.id,
    }
  })
  const t2 = await prisma.ticket.create({
    data: {
      titulo: "Teclado roto",
      descripcion: "El teclado de la computadora 12 no funciona.",
      estado: "ASIGNADO",
      prioridad: "MEDIA",
      idSolicitante: sol2.id,
      idTecnico: tecnico1.id,
      idCategoria: catHardware.id,
      idAmbiente: amb2.id,
    }
  })
  const t3 = await prisma.ticket.create({
    data: {
      titulo: "Instalar Office",
      descripcion: "Necesito que instalen Microsoft Office en mi laptop.",
      estado: "CERRADO",
      prioridad: "BAJA",
      idSolicitante: sol1.id,
      idTecnico: tecnico2.id,
      idCategoria: catSoftware.id,
      idAmbiente: amb3.id,
      fechaCierre: new Date(),
    }
  })
  const t4 = await prisma.ticket.create({
    data: {
      titulo: "Proyector no enciende",
      descripcion: "El proyector del aula 305 no enciende.",
      estado: "ABIERTO",
      prioridad: "CRITICA",
      idSolicitante: sol2.id,
      idCategoria: catHardware.id,
      idAmbiente: amb2.id,
    }
  })

  await prisma.ticketHistorial.createMany({
    data: [
      { idTicket: t1.id, estadoNuevo: "ABIERTO", idUsuario: sol1.id },
      { idTicket: t1.id, estadoAnterior: "ABIERTO", estadoNuevo: "EN_COLA", idUsuario: admin.id },
      { idTicket: t2.id, estadoNuevo: "ABIERTO", idUsuario: sol2.id },
      { idTicket: t2.id, estadoAnterior: "ABIERTO", estadoNuevo: "EN_COLA", idUsuario: admin.id },
      { idTicket: t2.id, estadoAnterior: "EN_COLA", estadoNuevo: "ASIGNADO", idUsuario: admin.id },
      { idTicket: t3.id, estadoNuevo: "ABIERTO", idUsuario: sol1.id },
      { idTicket: t3.id, estadoAnterior: "ABIERTO", estadoNuevo: "ASIGNADO", idUsuario: admin.id },
      { idTicket: t3.id, estadoAnterior: "ASIGNADO", estadoNuevo: "EN_ATENCION", idUsuario: tecnico2.id },
      { idTicket: t3.id, estadoAnterior: "EN_ATENCION", estadoNuevo: "CERRADO", idUsuario: tecnico2.id },
      { idTicket: t4.id, estadoNuevo: "ABIERTO", idUsuario: sol2.id },
    ]
  })

  await prisma.comentario.createMany({
    data: [
      { idTicket: t2.id, idUsuario: tecnico1.id, texto: "Voy a revisar el teclado en la tarde." },
      { idTicket: t3.id, idUsuario: tecnico2.id, texto: "Office instalado y activado correctamente." },
    ]
  })

  console.log("Seed ejecutado correctamente")
}

main()
  .catch((e) => { console.error(e); process.exit(1) })
  .finally(async () => { await prisma.$disconnect() })
