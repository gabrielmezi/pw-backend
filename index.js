import express from "express"
import bodyParser from "body-parser"
import cors from "cors"
import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient, Prioridad } from "./prisma/generated/prisma/index.js"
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
const MAX_INTENTOS = 5
const MINUTOS_BLOQUEO = 15

app.post("/login", async function(req, resp) {
  const { email, password } = req.body
  const usuario = await prisma.usuario.findFirst({
    where: { email, activo: true }
  })
  // Correo inexistente: no se revela si existe ni cuántos intentos quedan
  if (usuario == null) {
    resp.status(401).json({ msg: "Credenciales inválidas", usuario: null })
    return
  }
  // Cuenta bloqueada: no se valida la contraseña
  if (usuario.bloqueadoHasta && usuario.bloqueadoHasta > new Date()) {
    resp.status(423).json({ msg: "Cuenta bloqueada", bloqueadoHasta: usuario.bloqueadoHasta })
    return
  }
  if (usuario.password !== password) {
    // Incremento atómico del contador de intentos fallidos
    const actualizado = await prisma.usuario.update({
      where: { id: usuario.id },
      data: { intentosFallidos: { increment: 1 } }
    })
    if (actualizado.intentosFallidos >= MAX_INTENTOS) {
      const bloqueadoHasta = new Date(Date.now() + MINUTOS_BLOQUEO * 60 * 1000)
      await prisma.usuario.update({
        where: { id: usuario.id },
        data: { intentosFallidos: 0, bloqueadoHasta }
      })
      resp.status(423).json({ msg: "Cuenta bloqueada", bloqueadoHasta })
      return
    }
    resp.status(401).json({ msg: "Credenciales inválidas", intentosRestantes: MAX_INTENTOS - actualizado.intentosFallidos })
    return
  }
  // Login correcto: se reinicia el contador y el bloqueo
  if (usuario.intentosFallidos !== 0 || usuario.bloqueadoHasta !== null) {
    await prisma.usuario.update({
      where: { id: usuario.id },
      data: { intentosFallidos: 0, bloqueadoHasta: null }
    })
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

app.put("/usuarios/:id/password", async function(req, resp) {
  const { actual, nueva } = req.body
  const usuario = await prisma.usuario.findUnique({ where: { id: Number(req.params.id) } })
  if (!usuario) { resp.status(404).json({ msg: "Usuario no encontrado" }); return }
  if (usuario.password !== actual) {
    resp.status(401).json({ msg: "La contraseña actual no es correcta" })
    return
  }
  // Mínimo 8 caracteres, al menos una mayúscula y al menos un número
  if (typeof nueva !== "string" || nueva.length < 8 || !/[A-Z]/.test(nueva) || !/[0-9]/.test(nueva)) {
    resp.status(400).json({ msg: "La nueva contraseña debe tener al menos 8 caracteres, una mayúscula y un número" })
    return
  }
  await prisma.usuario.update({ where: { id: usuario.id }, data: { password: nueva } })
  resp.json({ msg: "Contraseña actualizada" })
})

// Recuperación de contraseña SIMULADA (HU 1.5): no envía correo ni valida token,
// actualiza directamente. Solo para la demo del flujo.
app.post("/recuperar-password", async function(req, resp) {
  const { email, nuevaPassword } = req.body
  // Sin email, findUnique lanzaría un error de Prisma (500)
  if (typeof email !== "string" || email === "") {
    resp.status(400).json({ msg: "El email es obligatorio" })
    return
  }
  const usuario = await prisma.usuario.findUnique({ where: { email } })
  if (!usuario) { resp.status(404).json({ msg: "Usuario no encontrado" }); return }
  // Misma regla que en "Mi cuenta": mínimo 8 caracteres, una mayúscula y un número
  if (typeof nuevaPassword !== "string" || nuevaPassword.length < 8 || !/[A-Z]/.test(nuevaPassword) || !/[0-9]/.test(nuevaPassword)) {
    resp.status(400).json({ msg: "La nueva contraseña debe tener al menos 8 caracteres, una mayúscula y un número" })
    return
  }
  // Las contraseñas se guardan en texto plano en este proyecto
  await prisma.usuario.update({ where: { id: usuario.id }, data: { password: nuevaPassword } })
  resp.json({ msg: "Contraseña actualizada" })
})

// Reemplaza las categorías asignadas a un usuario (matriz Técnicos por Categoría)
app.put("/usuarios/:id/categorias", async function(req, resp) {
  const idUsuario = Number(req.params.id)
  const { idsCategorias } = req.body
  if (!Array.isArray(idsCategorias)) {
    resp.status(400).json({ msg: "idsCategorias debe ser un arreglo de IDs" })
    return
  }
  // Se normalizan a números y se quitan duplicados
  const ids = [...new Set(idsCategorias.map(Number))]
  if (ids.some(id => !Number.isInteger(id) || id <= 0)) {
    resp.status(400).json({ msg: "idsCategorias debe contener solo IDs válidos" })
    return
  }
  const usuario = await prisma.usuario.findUnique({ where: { id: idUsuario } })
  if (!usuario) { resp.status(404).json({ msg: "Usuario no encontrado" }); return }
  const existentes = await prisma.categoria.count({ where: { id: { in: ids } } })
  if (existentes !== ids.length) {
    resp.status(400).json({ msg: "Una o más categorías no existen" })
    return
  }
  // Borrar y crear en una sola transacción para no dejar la matriz a medias
  await prisma.$transaction([
    prisma.usuarioCategoria.deleteMany({ where: { idUsuario } }),
    prisma.usuarioCategoria.createMany({
      data: ids.map(idCategoria => ({ idUsuario, idCategoria }))
    })
  ])
  const categorias = await prisma.categoria.findMany({
    where: { tecnicos: { some: { idUsuario } } }
  })
  resp.json({ msg: "Actualizado", categorias })
})

// ============ Categorías ============
const PRIORIDADES = Object.values(Prioridad)

// Arma el data de Categoría solo con campos del schema y los valida.
// Devuelve { data } o { error } con el mensaje para el 400.
function datosCategoria(body) {
  const { nombre, descripcion, activa, prioridad, tiempoEsperado } = body
  const data = { nombre, descripcion, activa }
  if (prioridad !== undefined) {
    if (!PRIORIDADES.includes(prioridad)) {
      return { error: `La prioridad debe ser una de: ${PRIORIDADES.join(", ")}` }
    }
    data.prioridad = prioridad
  }
  if (tiempoEsperado === null || tiempoEsperado === "") {
    data.tiempoEsperado = null
  } else if (tiempoEsperado !== undefined) {
    const horas = Number(tiempoEsperado)
    if (!Number.isInteger(horas) || horas <= 0) {
      return { error: "El tiempo esperado debe ser un número mayor que cero" }
    }
    data.tiempoEsperado = horas
  }
  return { data }
}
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
  const { data, error } = datosCategoria(req.body)
  if (error) { resp.status(400).json({ msg: error }); return }
  const categoria = await prisma.categoria.create({ data })
  resp.json({ msg: "", categoria })
})

app.put("/categorias/:id", async function(req, resp) {
  const { data, error } = datosCategoria(req.body)
  if (error) { resp.status(400).json({ msg: error }); return }
  const categoria = await prisma.categoria.update({
    where: { id: Number(req.params.id) },
    data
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

// Valida un entero >= 0 opcional. Devuelve undefined (no viene), null (vaciar),
// el número, o NaN si es inválido.
function enteroNoNegativo(valor) {
  if (valor === undefined) return undefined
  if (valor === null || valor === "") return null
  const n = Number(valor)
  return Number.isInteger(n) && n >= 0 ? n : NaN
}

// Arma el data de Ambiente solo con campos del schema y los valida.
function datosAmbiente(body) {
  const { nombre, ubicacion, tipo, pabellon, sede, activo } = body
  const piso = enteroNoNegativo(body.piso)
  const capacidad = enteroNoNegativo(body.capacidad)
  if (Number.isNaN(piso)) return { error: "El piso debe ser un número entero mayor o igual a cero" }
  if (Number.isNaN(capacidad)) return { error: "La capacidad debe ser un número entero mayor o igual a cero" }
  return { data: { nombre, ubicacion, tipo, pabellon, piso, sede, capacidad, activo } }
}

app.post("/ambientes", async function(req, resp) {
  const { data, error } = datosAmbiente(req.body)
  if (error) { resp.status(400).json({ msg: error }); return }
  const ambiente = await prisma.ambiente.create({ data })
  resp.json({ msg: "", ambiente })
})

app.put("/ambientes/:id", async function(req, resp) {
  const { data, error } = datosAmbiente(req.body)
  if (error) { resp.status(400).json({ msg: error }); return }
  const ambiente = await prisma.ambiente.update({
    where: { id: Number(req.params.id) },
    data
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
  // Si no llega prioridad, se hereda la de la categoría
  let prioridadFinal = prioridad
  if (!prioridadFinal) {
    const categoria = await prisma.categoria.findUnique({ where: { id: Number(idCategoria) } })
    if (!categoria) { resp.status(404).json({ msg: "Categoría no encontrada" }); return }
    prioridadFinal = categoria.prioridad
  }
  const ticket = await prisma.ticket.create({
    data: {
      titulo,
      descripcion,
      prioridad: prioridadFinal,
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
