import express from "express"
import bodyParser from "body-parser"
import cors from "cors"
import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from "./prisma/generated/prisma/index.js"
import "dotenv/config"
import { corsOptions } from "./cors.js"

const PORT = process.env.PORT ?? 3000
const app = express()

app.use(bodyParser.urlencoded({ extended: true }))
app.use(bodyParser.json())
app.use(cors(corsOptions))

const adapter = new PrismaPg({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false }
})

const prisma = new PrismaClient({ adapter })

// ============ Health ============
app.get("/health", function(req, resp) {
  resp.json({ status: "ok" })
})

// ============ Login ============
app.post("/login", async function(req, resp) {
  const { email, password } = req.body
  const usuario = await prisma.usuario.findFirst({
    where: { email, password, activo: true }
  })
  if (usuario == null) {
    resp.status(401).json({ msg: "Credenciales inválidas", usuario: null })
    return
  }
  resp.json({ msg: "", usuario: { id: usuario.id, nombre: usuario.nombre, apellidos: usuario.apellidos, email: usuario.email, rol: usuario.rol } })
})

// ============ Usuarios ============
app.get("/usuarios", async function(req, resp) {
  const usuarios = await prisma.usuario.findMany({
    select: { id: true, nombre: true, apellidos: true, email: true, rol: true, activo: true }
  })
  resp.json(usuarios)
})

// Campos de Usuario que se devuelven al front (nunca password)
const usuarioPublico = {
  id: true, nombre: true, apellidos: true, email: true, telefono: true,
  unidad: true, vinculo: true, ambienteHabitual: true, rol: true, activo: true
}

app.get("/usuarios/:id", async function(req, resp) {
  const usuario = await prisma.usuario.findUnique({
    where: { id: Number(req.params.id) },
    select: usuarioPublico
  })
  if (!usuario) { resp.status(404).json({ msg: "Usuario no encontrado" }); return }
  resp.json(usuario)
})

app.post("/usuarios", async function(req, resp) {
  // Solo se persisten los campos definidos en el schema
  const { nombre, apellidos, email, password, telefono, unidad, vinculo, ambienteHabitual, rol } = req.body
  const existente = await prisma.usuario.findUnique({ where: { email } })
  if (existente) {
    resp.status(400).json({ msg: "El email ya está registrado" })
    return
  }
  const usuario = await prisma.usuario.create({
    data: { nombre, apellidos, email, password, telefono, unidad, vinculo, ambienteHabitual, rol },
    select: usuarioPublico
  })
  resp.json({ msg: "", usuario })
})

app.put("/usuarios/:id", async function(req, resp) {
  const { nombre, apellidos, email, password, telefono, unidad, vinculo, ambienteHabitual } = req.body
  const data = { nombre, apellidos, email, telefono, unidad, vinculo, ambienteHabitual }
  // Si password viene vacío o undefined, no se actualiza
  if (password) data.password = password
  // Si no existe el usuario, Prisma lanza P2025 y el middleware responde 404
  const usuario = await prisma.usuario.update({
    where: { id: Number(req.params.id) },
    data,
    select: usuarioPublico
  })
  resp.json({ msg: "", usuario })
})

// ============ Categorías ============
app.get("/categorias", async function(req, resp) {
  const categorias = await prisma.categoria.findMany({
    include: { tecnicos: { include: { usuario: { select: { id: true, nombre: true, apellidos: true, email: true, rol: true } } } } }
  })
  resp.json(categorias)
})

app.get("/categorias/:id", async function(req, resp) {
  const categoria = await prisma.categoria.findUnique({
    where: { id: Number(req.params.id) },
    include: { tecnicos: { include: { usuario: { select: { id: true, nombre: true, apellidos: true, email: true, rol: true } } } } }
  })
  if (!categoria) { resp.status(404).json({ msg: "Categoría no encontrada" }); return }
  resp.json(categoria)
})

app.post("/categorias", async function(req, resp) {
  const categoria = await prisma.categoria.create({ data: req.body })
  resp.json({ msg: "", categoria })
})

app.put("/categorias/:id", async function(req, resp) {
  const categoria = await prisma.categoria.update({
    where: { id: Number(req.params.id) },
    data: req.body
  })
  resp.json({ msg: "", categoria })
})

app.delete("/categorias/:id", async function(req, resp) {
  await prisma.categoria.update({
    where: { id: Number(req.params.id) },
    data: { activa: false }
  })
  resp.json({ msg: "" })
})

// ============ Ambientes ============
app.get("/ambientes", async function(req, resp) {
  const ambientes = await prisma.ambiente.findMany()
  resp.json(ambientes)
})

app.post("/ambientes", async function(req, resp) {
  const ambiente = await prisma.ambiente.create({ data: req.body })
  resp.json({ msg: "", ambiente })
})

app.put("/ambientes/:id", async function(req, resp) {
  const ambiente = await prisma.ambiente.update({
    where: { id: Number(req.params.id) },
    data: req.body
  })
  resp.json({ msg: "", ambiente })
})

// ============ Tickets ============
app.get("/tickets", async function(req, resp) {
  const { idSolicitante, idTecnico, estado, idCategoria } = req.query
  const where = {}
  if (idSolicitante) where.idSolicitante = Number(idSolicitante)
  if (idTecnico) where.idTecnico = Number(idTecnico)
  if (estado) where.estado = estado
  if (idCategoria) where.idCategoria = Number(idCategoria)

  const tickets = await prisma.ticket.findMany({
    where,
    include: {
      solicitante: { select: { id: true, nombre: true, apellidos: true, email: true, rol: true } },
      tecnico: { select: { id: true, nombre: true, apellidos: true, email: true, rol: true } },
      categoria: true,
      ambiente: true,
    },
    orderBy: { fechaCreacion: "desc" }
  })
  resp.json(tickets)
})

app.get("/tickets/:id", async function(req, resp) {
  const ticket = await prisma.ticket.findUnique({
    where: { id: Number(req.params.id) },
    include: {
      solicitante: { select: { id: true, nombre: true, apellidos: true, email: true, rol: true } },
      tecnico: { select: { id: true, nombre: true, apellidos: true, email: true, rol: true } },
      categoria: true,
      ambiente: true,
      historial: { include: { usuario: { select: { id: true, nombre: true, apellidos: true, email: true, rol: true } } }, orderBy: { fecha: "asc" } },
      comentarios: { include: { usuario: { select: { id: true, nombre: true, apellidos: true, email: true, rol: true } } }, orderBy: { fecha: "asc" } }
    }
  })
  if (!ticket) { resp.status(404).json({ msg: "Ticket no encontrado" }); return }
  resp.json(ticket)
})

app.post("/tickets", async function(req, resp) {
  const { titulo, descripcion, prioridad, idSolicitante, idCategoria, idAmbiente } = req.body
  const ticket = await prisma.ticket.create({
    data: {
      titulo,
      descripcion,
      prioridad: prioridad ?? "MEDIA",
      estado: "EN_COLA",
      idSolicitante: Number(idSolicitante),
      idCategoria: Number(idCategoria),
      idAmbiente: idAmbiente ? Number(idAmbiente) : null,
    }
  })
  await prisma.ticketHistorial.create({
    data: {
      idTicket: ticket.id,
      estadoNuevo: "EN_COLA",
      idUsuario: Number(idSolicitante)
    }
  })
  resp.json({ msg: "", ticket })
})

app.put("/tickets/:id", async function(req, resp) {
  const id = Number(req.params.id)
  const data = req.body
  const actual = await prisma.ticket.findUnique({ where: { id } })
  if (!actual) { resp.status(404).json({ msg: "Ticket no encontrado" }); return }

  const cambios = {}
  if (data.estado) cambios.estado = data.estado
  if (data.prioridad) cambios.prioridad = data.prioridad
  if (data.idTecnico !== undefined) cambios.idTecnico = data.idTecnico ? Number(data.idTecnico) : null
  if (data.estado === "CERRADO") cambios.fechaCierre = new Date()

  const ticket = await prisma.ticket.update({ where: { id }, data: cambios })

  if (data.estado && data.estado !== actual.estado) {
    await prisma.ticketHistorial.create({
      data: {
        idTicket: id,
        estadoAnterior: actual.estado,
        estadoNuevo: data.estado,
        idUsuario: Number(data.idUsuario ?? actual.idSolicitante)
      }
    })
  }
  resp.json({ msg: "", ticket })
})

app.delete("/tickets/:id", async function(req, resp) {
  const id = Number(req.params.id)
  const actual = await prisma.ticket.findUnique({ where: { id } })
  if (!actual) { resp.status(404).json({ msg: "Ticket no encontrado" }); return }
  const ticket = await prisma.ticket.update({ where: { id }, data: { estado: "CANCELADO" } })
  await prisma.ticketHistorial.create({
    data: {
      idTicket: id,
      estadoAnterior: actual.estado,
      estadoNuevo: "CANCELADO",
      idUsuario: Number(req.body.idUsuario ?? actual.idSolicitante)
    }
  })
  resp.json({ msg: "", ticket })
})

// ============ Historial ============
app.get("/tickets/:id/historial", async function(req, resp) {
  const historial = await prisma.ticketHistorial.findMany({
    where: { idTicket: Number(req.params.id) },
    include: { usuario: { select: { id: true, nombre: true, apellidos: true, email: true, rol: true } } },
    orderBy: { fecha: "asc" }
  })
  resp.json(historial)
})

// ============ Comentarios ============
app.post("/tickets/:id/comentarios", async function(req, resp) {
  const { idUsuario, texto } = req.body
  const comentario = await prisma.comentario.create({
    data: {
      idTicket: Number(req.params.id),
      idUsuario: Number(idUsuario),
      texto
    },
    include: { usuario: { select: { id: true, nombre: true, apellidos: true, email: true, rol: true } } }
  })
  resp.json({ msg: "", comentario })
})

// ============ Manejo de errores ============
// Express 5 envía aquí los errores de los handlers async automáticamente
app.use(function(err, req, resp, next) {
  console.error(err)
  if (err.code === "P2025") {
    // Registro no encontrado (update/delete sobre un id inexistente)
    resp.status(404).json({ msg: "Registro no encontrado" })
    return
  }
  if (err.code === "P2002") {
    // Violación de restricción única (ej. email duplicado)
    resp.status(400).json({ msg: "El registro ya existe" })
    return
  }
  resp.status(500).json({ msg: "Error interno del servidor" })
})

app.listen(PORT, "0.0.0.0", function() {
  console.log(`Servidor funcionando en puerto ${PORT}`)
})
