// src/lib/reportes.js
import { supabase } from './supabaseClient.js'
import { formatearRangoFechas, formatearHora } from './formatoFechas.js'

// ---------------------------------------------------------------
// Determina el rango de fechas (mes exacto) según el periodo elegido.
// Los 4 trimestres de capacitación institucional TecNM / ITD
export const MESES_TRIMESTRE = { 1: 1, 2: 6, 3: 8, 4: 10 }
export const NOMBRE_MES = { 1: 'ENERO', 6: 'JUNIO', 8: 'AGOSTO', 10: 'OCTUBRE' }
export const MESES_HASTA_TRIMESTRE = {
  1: [1],
  2: [1, 6],
  3: [1, 6, 8],
  4: [1, 6, 8, 10],
}
const NOMBRES_MESES_TRIMESTRE = {
  1: ['ENERO', 'FEBRERO', 'MARZO'],
  2: ['ABRIL', 'MAYO', 'JUNIO'],
  3: ['JULIO', 'AGOSTO', 'SEPTIEMBRE'],
  4: ['OCTUBRE', 'NOVIEMBRE', 'DICIEMBRE'],
}
const RANGOS_TRIMESTRE_MES = {
  1: { iniMes: 1, finMes: 3 },
  2: { iniMes: 4, finMes: 6 },
  3: { iniMes: 7, finMes: 9 },
  4: { iniMes: 10, finMes: 12 },
}
const TOP_CURSOS_DEMANDADOS = 10
const TOP_DEPARTAMENTOS = 15

export function rangoDelMes(anio, mes) {
  const anioNum = Number(anio) || new Date().getFullYear()
  const mesNum = Number(mes) || 1
  const inicio = `${anioNum}-${String(mesNum).padStart(2, '0')}-01`

  let fin
  try {
    const finDate = new Date(anioNum, mesNum, 0)
    if (isNaN(finDate.getTime())) {
      fin = `${anioNum}-${String(mesNum).padStart(2, '0')}-28`
    } else {
      fin = finDate.toISOString().slice(0, 10)
    }
  } catch {
    fin = `${anioNum}-${String(mesNum).padStart(2, '0')}-28`
  }

  return { inicio, fin }
}

function rangoDelTrimestre(anio, trimestre) {
  const t = Number(trimestre) || 1
  const cfg = RANGOS_TRIMESTRE_MES[t] || RANGOS_TRIMESTRE_MES[1]
  const { inicio } = rangoDelMes(anio, cfg.iniMes)
  const { fin } = rangoDelMes(anio, cfg.finMes)
  return { inicio, fin, mesesNombres: NOMBRES_MESES_TRIMESTRE[t] || [] }
}

// "Actual" = el trimestre más reciente cuyo mes ya inició respecto a hoy.
export function trimestreActual() {
  const hoy = new Date()
  const anio = hoy.getFullYear()
  const mesHoy = hoy.getMonth() + 1
  const mesesOrden = [
    { t: 4, mes: 10 },
    { t: 3, mes: 8 },
    { t: 2, mes: 6 },
    { t: 1, mes: 1 },
  ]
  for (const item of mesesOrden) {
    if (mesHoy >= item.mes) return { anio, mes: item.mes, trimestre: item.t }
  }
  return { anio: anio - 1, mes: 10, trimestre: 4 }
}

/**
 * @param {{ tipo: 'trimestre'|'anio'|'actual'|'acumulado'|'acumulado_trimestre', anio?: number, trimestre?: 1|2|3|4 }} periodo
 */
export function calcularRango(periodo = {}) {
  const anioBase = Number(periodo?.anio) || new Date().getFullYear()

  if (periodo?.tipo === 'anio') {
    return {
      inicio: `${anioBase}-01-01`,
      fin: `${anioBase}-12-31`,
      anio: anioBase,
      mes: undefined,
      trimestre: 4,
      esAcumulado: true,
    }
  }

  if (periodo?.tipo === 'acumulado' || periodo?.tipo === 'acumulado_trimestre') {
    const t = Number(periodo?.trimestre) || 4
    if (t >= 4) {
      return {
        inicio: `${anioBase}-01-01`,
        fin: `${anioBase}-12-31`,
        anio: anioBase,
        mes: undefined,
        trimestre: t,
        esAcumulado: true,
        trimestreAcumulado: t,
      }
    }
    const { fin } = rangoDelTrimestre(anioBase, t)
    const mesesNombres = []
    for (let i = 1; i <= t; i++) {
      mesesNombres.push(...(NOMBRES_MESES_TRIMESTRE[i] || []))
    }
    return {
      inicio: `${anioBase}-01-01`,
      fin,
      anio: anioBase,
      trimestre: t,
      mesesNombres,
      esAcumulado: true,
      trimestreAcumulado: t,
    }
  }

  if (periodo?.tipo === 'actual') {
    const actual = trimestreActual()
    const anioFinal = periodo?.anio ? Number(periodo.anio) : actual.anio
    const { inicio, fin, mesesNombres } = rangoDelTrimestre(anioFinal, actual.trimestre)
    return {
      inicio,
      fin,
      anio: anioFinal,
      mes: actual.mes,
      trimestre: actual.trimestre,
      mesesNombres,
      esAcumulado: false,
    }
  }

  const t = Number(periodo?.trimestre) || 1
  const mes = MESES_TRIMESTRE[t] || 1
  const { inicio, fin, mesesNombres } = rangoDelTrimestre(anioBase, t)
  return {
    inicio,
    fin,
    anio: anioBase,
    mes,
    trimestre: t,
    mesesNombres,
    esAcumulado: false,
  }
}

function normalizar(texto) {
  return (texto || '')
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
}

export const CATALOGO_DEPARTAMENTOS_ITD = [
  'DEPARTAMENTO DE CIENCIAS BÁSICAS',
  'DEPARTAMENTO DE CIENCIAS DE LA TIERRA',
  'DEPARTAMENTO DE CIENCIAS ECONÓMICO ADMINISTRATIVAS',
  'DEPARTAMENTO DE DESARROLLO ACADÉMICO',
  'DEPARTAMENTO DE INGENIERÍA INDUSTRIAL',
  'DEPARTAMENTO DE INGENIERÍAS ELÉCTRICA - ELECTRÓNICA',
  'DEPARTAMENTO DE INGENIERÍAS QUÍMICA-BIOQUÍMICA',
  'DEPARTAMENTO DE METAL-MECÁNICA',
  'DEPARTAMENTO DE SISTEMAS Y COMPUTACION',
  'DIVISION DE ESTUDIOS DE POSGRADO E INVESTIGACION',
]

// Unifica nombres de departamento para evitar duplicados en conteos y rankings
export function canonizarDepartamento(depto) {
  if (!depto) return 'Sin especificar'
  const limpio = String(depto).trim()
  const norm = limpio
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[-_]/g, ' ')
    .replace(/^DEPARTAMENTO\s+DE\s+/i, '')
    .replace(/^DEPTO\.?\s+DE\s+/i, '')
    .replace(/\s+/g, ' ')
    .trim()

  if (norm.includes('ECONOM') && norm.includes('ADMINISTRAT')) {
    return 'DEPARTAMENTO DE CIENCIAS ECONÓMICO ADMINISTRATIVAS'
  }
  if (norm.includes('BASICA') || norm === 'BASICAS') {
    return 'DEPARTAMENTO DE CIENCIAS BÁSICAS'
  }
  if (norm.includes('TIERRA')) {
    return 'DEPARTAMENTO DE CIENCIAS DE LA TIERRA'
  }
  if (norm.includes('INDUSTRIAL')) {
    return 'DEPARTAMENTO DE INGENIERÍA INDUSTRIAL'
  }
  if (norm.includes('QUIMIC') || norm.includes('BIOQUIMIC')) {
    return 'DEPARTAMENTO DE INGENIERÍAS QUÍMICA-BIOQUÍMICA'
  }
  if (norm.includes('ELECTRICA') || norm.includes('ELECTRONICA')) {
    return 'DEPARTAMENTO DE INGENIERÍAS ELÉCTRICA - ELECTRÓNICA'
  }
  if (norm.includes('METAL') || norm.includes('MECANICA')) {
    return 'DEPARTAMENTO DE METAL-MECÁNICA'
  }
  if (norm.includes('SISTEMA') || norm.includes('COMPUTAC')) {
    return 'DEPARTAMENTO DE SISTEMAS Y COMPUTACION'
  }
  if (norm.includes('DESARROLLO ACADEMIC')) {
    return 'DEPARTAMENTO DE DESARROLLO ACADÉMICO'
  }
  if (norm.includes('POSGRADO')) {
    return 'DIVISION DE ESTUDIOS DE POSGRADO E INVESTIGACION'
  }
  return limpio
}

function nivelAgrupado(nivelCrudo) {
  const n = normalizar(nivelCrudo).trim()
  if (!n) return null
  if (n.startsWith('L')) return 'Licenciatura'
  if (n.startsWith('M') || n.startsWith('P')) return 'Posgrado'
  return null
}

function nuevoBucketNivel() {
  return {
    total: 0,
    porGenero: { Hombre: 0, Mujer: 0 },
    porTipo: { Docente: 0, Profesional: 0 },
    habilidadesDigitales: 0,
    saludEmocional: 0,
  }
}

function top(mapa, n) {
  return [...mapa.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, n)
    .map(([nombre, cantidad]) => ({ nombre, cantidad }))
}

function claveCursoNormalizada(folio = '', nombre = '', anio = '') {
  const f = normalizar(folio || '').trim()
  if (f) return `F:${f}`
  const n = normalizar(nombre || '').trim()
  return `N:${n}|||${anio || ''}`
}

function limpiarFolioCursoReal(folioCurso = '') {
  const f = normalizar(folioCurso || '').trim()
  if (!f || f === 'S/F' || f.startsWith('C-') || f.startsWith('H-')) return ''
  return f
}

function clavePersonaDedupe({ curp = '', email = '', nombre = '' }) {
  const c = normalizar(curp || '').replace(/\s+/g, '')
  if (c && c.length >= 10) return `C:${c}`
  const e = String(email || '').toLowerCase().trim()
  if (e && e.includes('@')) return `E:${e}`
  const n = normalizar(nombre || '').replace(/\s+/g, ' ').trim()
  return n ? `N:${n}` : ''
}

function claveDedupeInscripcion({
  curp = '',
  email = '',
  nombre = '',
  folioCurso = '',
  curso = '',
  anio = '',
  estadoGrupo = '',
}) {
  const persona = clavePersonaDedupe({ curp, email, nombre })
  if (!persona) return ''
  const fReal = limpiarFolioCursoReal(folioCurso)
  const cursoKey = fReal
    ? `F:${fReal}|||${anio || ''}`
    : `N:${normalizar(curso || '').replace(/\s+/g, ' ').trim()}|||${anio || ''}`
  return estadoGrupo ? `${persona}|||${cursoKey}|||${estadoGrupo}` : `${persona}|||${cursoKey}`
}

function construirMapasCursosYPreregistros(cursosData = [], preregistrosData = []) {
  const cursoPorId = new Map()
  const cursoPorFolio = new Map()
  const cursoPorNombreAnio = new Map()
  const cursoPorNombre = new Map()

  for (const c of cursosData || []) {
    if (c.id !== undefined && c.id !== null) cursoPorId.set(c.id, c)
    const fNorm = normalizar(c.folio || '').trim()
    if (fNorm) cursoPorFolio.set(fNorm, c)
    const nNorm = normalizar(c.nombre || '').trim()
    if (nNorm) {
      const anioC = c.fecha_inicio ? String(c.fecha_inicio).slice(0, 4) : ''
      if (anioC && !cursoPorNombreAnio.has(`${nNorm}|||${anioC}`)) {
        cursoPorNombreAnio.set(`${nNorm}|||${anioC}`, c)
      }
      if (!cursoPorNombre.has(nNorm)) {
        cursoPorNombre.set(nNorm, c)
      }
    }
  }

  const prereqPorFolio = new Map()
  const prereqPorNombre = new Map()
  for (const p of preregistrosData || []) {
    const dep = String(p.dirigido_a || '').trim()
    if (!dep) continue
    const fNorm = normalizar(p.folio || '').trim()
    const nNorm = normalizar(p.nombre_curso || '').trim()
    if (fNorm && !prereqPorFolio.has(fNorm)) prereqPorFolio.set(fNorm, dep)
    if (nNorm && !prereqPorNombre.has(nNorm)) prereqPorNombre.set(nNorm, dep)
  }

  return {
    cursoPorId,
    cursoPorFolio,
    cursoPorNombreAnio,
    cursoPorNombre,
    prereqPorFolio,
    prereqPorNombre,
  }
}

function buscarCursoHistorico(h, mapas) {
  const { cursoPorId, cursoPorFolio, cursoPorNombreAnio, cursoPorNombre } = mapas
  if (h.curso_id && cursoPorId.has(h.curso_id)) return cursoPorId.get(h.curso_id)
  const fNorm = normalizar(h.folio_curso || '').trim()
  if (fNorm && cursoPorFolio.has(fNorm)) return cursoPorFolio.get(fNorm)
  const nNorm = normalizar(h.curso || '').trim()
  if (nNorm && h.anio && cursoPorNombreAnio.has(`${nNorm}|||${h.anio}`)) {
    return cursoPorNombreAnio.get(`${nNorm}|||${h.anio}`)
  }
  if (nNorm && cursoPorNombre.has(nNorm)) return cursoPorNombre.get(nNorm)
  return {}
}

function calcularDeptoMayoritarioHistorico(histRows = []) {
  const conteosPorCurso = new Map() // clave -> Map<deptoCanon, count>
  for (const h of histRows || []) {
    const depRaw = h.departamento_oferente || h.depto_oferente || h.dirigido_a || h.departamento || ''
    const depCanon = canonizarDepartamento(depRaw)
    if (!depCanon || depCanon === 'Sin especificar' || depCanon.toUpperCase().startsWith('EXTERNO')) continue
    const clave = claveCursoNormalizada(h.folio_curso, h.curso, h.anio)
    if (!conteosPorCurso.has(clave)) conteosPorCurso.set(clave, new Map())
    const mapaDep = conteosPorCurso.get(clave)
    mapaDep.set(depCanon, (mapaDep.get(depCanon) || 0) + 1)
  }

  const ganador = new Map()
  for (const [clave, mapaDep] of conteosPorCurso.entries()) {
    let mejor = 'Sin especificar'
    let max = -1
    for (const [dep, n] of mapaDep.entries()) {
      if (n > max) {
        max = n
        mejor = dep
      }
    }
    ganador.set(clave, mejor)
  }
  return ganador
}

function resolverDeptoOferenteHistorico(h, cur, mapas, deptoMayoritarioMap) {
  if (cur?.departamento) return canonizarDepartamento(cur.departamento)
  const explicito = h.departamento_oferente || h.depto_oferente || h.dirigido_a
  if (explicito) return canonizarDepartamento(explicito)

  const fNorm = normalizar(h.folio_curso || '').trim()
  if (fNorm && mapas.prereqPorFolio.has(fNorm)) {
    return canonizarDepartamento(mapas.prereqPorFolio.get(fNorm))
  }
  const nNorm = normalizar(h.curso || '').trim()
  if (nNorm && mapas.prereqPorNombre.has(nNorm)) {
    return canonizarDepartamento(mapas.prereqPorNombre.get(nNorm))
  }

  const clave = claveCursoNormalizada(h.folio_curso, h.curso, h.anio)
  if (deptoMayoritarioMap.has(clave)) {
    return deptoMayoritarioMap.get(clave)
  }
  return canonizarDepartamento(h.departamento || 'Sin especificar')
}

export async function calcularReporte(periodo) {
  const { inicio, fin, anio, trimestre, esAcumulado, mesesNombres, trimestreAcumulado } = calcularRango(periodo)

  // Palabras clave por categoría (habilidades_digitales / salud_emocional).
  let palabrasPorCategoria = { habilidades_digitales: [], salud_emocional: [] }
  try {
    const { data: palabrasData } = await supabase
      .from('palabras_clave_categorias')
      .select('palabra, categoria')
    for (const p of palabrasData || []) {
      if (!palabrasPorCategoria[p.categoria]) palabrasPorCategoria[p.categoria] = []
      palabrasPorCategoria[p.categoria].push(normalizar(p.palabra))
    }
  } catch (e) {
    console.warn('Palabras clave no disponibles desde Supabase, usando predeterminadas:', e)
  }

  function coincideCategoria(nombreCurso, categoria) {
    const n = normalizar(nombreCurso)
    return (palabrasPorCategoria[categoria] || []).some((palabra) => n.includes(palabra))
  }

  // Catálogos de docentes, cursos y preregistros (para nivel, dedupe y departamento oferente)
  let docentesData = []
  let cursosData = []
  let preregData = []
  try {
    const [resDoc, resCur, resPre] = await Promise.all([
      supabase.from('docentes').select('*'),
      supabase.from('cursos').select('id, folio, nombre, tipo, fecha_inicio, departamento'),
      supabase.from('preregistros').select('folio, nombre_curso, dirigido_a'),
    ])
    docentesData = resDoc.data || []
    cursosData = resCur.data || []
    preregData = resPre.data || []
  } catch (e) {
    console.warn('Catálogos no disponibles desde Supabase:', e)
  }

  const docPorId = new Map(docentesData.map((d) => [d.id, d]))
  const docPorEmail = new Map(
    docentesData
      .filter((d) => d.email)
      .map((d) => [d.email.toLowerCase().trim(), d])
  )
  const docPorCurp = new Map(
    docentesData
      .filter((d) => d.curp)
      .map((d) => [normalizar(d.curp).replace(/\s+/g, ''), d])
  )
  const nivelPorEmail = new Map(
    docentesData
      .filter((d) => d.email)
      .map((d) => [d.email.toLowerCase().trim(), nivelAgrupado(d.nivel)])
  )
  const mapasCursos = construirMapasCursosYPreregistros(cursosData, preregData)

  // Total de plantilla (activos internos ITD) por género
  const totalPlantillaPorGenero = { Hombre: 0, Mujer: 0 }
  let totalPlantilla = 0
  for (const d of docentesData) {
    if (d.activo === false) continue
    if (String(d.departamento || '').toUpperCase().startsWith('EXTERNO')) continue
    totalPlantilla++
    if (d.genero === 'Hombre' || d.genero === 'Mujer') totalPlantillaPorGenero[d.genero]++
  }

  async function traerTodosLosRegistros(consultaBase) {
    let todos = []
    let desde = 0
    const paso = 1000
    while (true) {
      const { data, error } = await consultaBase.range(desde, desde + paso - 1)
      if (error) {
        console.warn('Aviso consulta Supabase:', error.message)
        break
      }
      if (!data || data.length === 0) break
      todos = todos.concat(data)
      if (data.length < paso) break
      desde += paso
    }
    return todos
  }

  // --- Fuente 1: inscripciones activas del ciclo actual ---
  let inscripcionesActuales = []
  try {
    const queryActuales = supabase
      .from('inscripciones')
      .select(`
        docente_id,
        curso_id,
        folio_personal,
        asistencia_aprobada,
        docentes ( curp, email, genero, nivel, departamento, nombre_completo ),
        cursos!inner ( id, folio, nombre, tipo, fecha_inicio, departamento )
      `)
      .eq('estado', 'activo')
      .gte('cursos.fecha_inicio', inicio)
      .lte('cursos.fecha_inicio', fin)

    inscripcionesActuales = await traerTodosLosRegistros(queryActuales)
  } catch (err) {
    console.warn('Consulta inscripciones actuales omitida:', err)
  }

  // --- Fuente 2: histórico 2022-2026 ---
  let todosHistActivos = []
  let historico = []
  try {
    const queryHistorico = supabase
      .from('inscripciones_historial')
      .select('*')
      .eq('anio', anio)

    const todosHist = await traerTodosLosRegistros(queryHistorico)
    todosHistActivos = todosHist.filter((h) => {
      const estadoNorm = String(h.estado || 'activo').toLowerCase().trim()
      return estadoNorm !== 'cancelado' && estadoNorm !== 'baja'
    })
    historico = todosHistActivos.filter((h) => {
      if (mesesNombres && mesesNombres.length > 0) {
        const txt = normalizar(h.fecha_curso_texto || '')
        return mesesNombres.some((nom) => txt.includes(nom))
      }
      return true
    })
  } catch (err) {
    console.warn('Consulta histórico omitida:', err)
  }

  const deptoMayoritarioMap = calcularDeptoMayoritarioHistorico(todosHistActivos)

  // --- Unificar ambas fuentes en un mismo formato sin duplicados ---
  const filas = []
  const clavesVistas = new Set()

  for (const fila of inscripcionesActuales || []) {
    const doc = fila.docentes || docPorId.get(fila.docente_id) || {}
    const cur = fila.cursos || mapasCursos.cursoPorId.get(fila.curso_id) || {}
    const emailKey = (doc.email || '').toLowerCase().trim()
    const nombre = doc.nombre_completo || ''
    const curp = doc.curp || ''
    const folioCurso = cur.folio || (cur.id ? `C-${cur.id}` : 'S/F')
    const cursoNombre = cur.nombre || ''
    const anioFila = cur.fecha_inicio ? Number(String(cur.fecha_inicio).slice(0, 4)) : anio

    const claveDedupe = claveDedupeInscripcion({
      curp,
      email: emailKey,
      nombre,
      folioCurso,
      curso: cursoNombre,
      anio: anioFila,
    })
    if (claveDedupe) {
      if (clavesVistas.has(claveDedupe)) continue
      clavesVistas.add(claveDedupe)
    }

    filas.push({
      emailKey,
      nombre,
      folio: fila.folio_personal || '',
      folioPersonal: fila.folio_personal || '',
      folioCurso,
      asistenciaAprobada: fila.asistencia_aprobada ? 'Aprobada' : 'En proceso',
      genero: doc.genero,
      nivelGrupo: nivelAgrupado(doc.nivel),
      tipoCurso: cur.tipo,
      cursoNombre,
      cursoClave: cur.folio || `C-${cur.id}`,
      departamento: canonizarDepartamento(doc.departamento || cur.departamento || 'Sin especificar'),
      departamentoOferente: canonizarDepartamento(cur.departamento || 'Sin especificar'),
    })
  }

  for (const fila of historico || []) {
    const emailNorm = (fila.email || '').toLowerCase().trim()
    const curpNorm = normalizar(fila.curp || '').replace(/\s+/g, '')
    const doc =
      docPorEmail.get(emailNorm) ||
      (curpNorm ? docPorCurp.get(curpNorm) : null) ||
      docPorId.get(fila.docente_id) ||
      {}
    const cur = buscarCursoHistorico(fila, mapasCursos)

    const emailKey = emailNorm || (doc.email || '').toLowerCase().trim()
    const nombre = fila.nombre_completo || doc.nombre_completo || ''
    const curp = fila.curp || doc.curp || ''
    const cursoNombre = fila.curso || cur?.nombre || ''
    const folioCurso =
      fila.folio_curso || cur?.folio || (cursoNombre ? `H-${cursoNombre.substring(0, 10)}` : 'S/F')
    const anioFila = fila.anio || anio

    const claveDedupe = claveDedupeInscripcion({
      curp,
      email: emailKey,
      nombre,
      folioCurso,
      curso: cursoNombre,
      anio: anioFila,
    })
    if (claveDedupe) {
      if (clavesVistas.has(claveDedupe)) continue
      clavesVistas.add(claveDedupe)
    }

    const deptoOferente = resolverDeptoOferenteHistorico(fila, cur, mapasCursos, deptoMayoritarioMap)

    filas.push({
      emailKey,
      nombre,
      folio: fila.folio_personal || '',
      folioPersonal: fila.folio_personal || '',
      folioCurso,
      asistenciaAprobada: 'Aprobada',
      genero: fila.genero || doc.genero,
      nivelGrupo: nivelPorEmail.get(emailKey) ?? nivelAgrupado(doc.nivel) ?? null,
      tipoCurso: fila.tipo || cur?.tipo,
      cursoNombre,
      cursoClave: fila.folio_curso || cur?.folio || `H-${cursoNombre}`,
      departamento: canonizarDepartamento(
        fila.departamento || doc.departamento || cur?.departamento || 'Sin especificar'
      ),
      departamentoOferente: deptoOferente,
    })
  }

  const reporte = {
    rango: { inicio, fin },
    totalInscripciones: filas.length,
    porGenero: { Hombre: 0, Mujer: 0 },
    porTipo: { Docente: 0, Profesional: 0 },
    licenciatura: nuevoBucketNivel(),
    posgrado: nuevoBucketNivel(),
  }

  const cursosPorDocente = new Map()
  const infoPorDocente = new Map()
  const conteoPorCurso = new Map()
  const conteoPorDepartamento = new Map()
  const generoPorCurso = new Map()
  const cursosDistintosPorTipo = { Docente: new Set(), Profesional: new Set() }
  const generoPorTipo = { Docente: { Hombre: 0, Mujer: 0 }, Profesional: { Hombre: 0, Mujer: 0 } }
  const participantesPorDocente = new Map()
  const detalleParticipantes = []

  // Conjuntos para conteo de DOCENTES ÚNICOS por categoría solicitados en el Oficio Oficial
  const docentesHabDigitales = new Set()
  const docentesSaludMental = new Set()
  const docentesPosgradoHabDigitales = new Set()
  const docentesLicenciaturaHabDigitales = new Set()
  const docentesPosgradoSaludMental = new Set()
  const docentesLicenciaturaSaludMental = new Set()
  const docentesTipoDocente = new Set()
  const docentesTipoProfesional = new Set()
  const docentesMujeres = new Set()
  const docentesHombres = new Set()

  for (const fila of filas) {
    const { genero, tipoCurso, nivelGrupo, cursoNombre, emailKey, cursoClave, departamento, departamentoOferente, nombre, folio, folioPersonal, folioCurso, asistenciaAprobada } = fila
    const esHabilidadDigital = coincideCategoria(cursoNombre, 'habilidades_digitales')
    const esSaludEmocional = coincideCategoria(cursoNombre, 'salud_emocional')

    if (genero === 'Hombre' || genero === 'Mujer') reporte.porGenero[genero]++
    if (tipoCurso === 'Docente' || tipoCurso === 'Profesional') {
      reporte.porTipo[tipoCurso]++
      if (cursoClave) cursosDistintosPorTipo[tipoCurso].add(cursoClave)
      if (genero === 'Hombre' || genero === 'Mujer') generoPorTipo[tipoCurso][genero]++
    }

    if (nivelGrupo) {
      const bucket = nivelGrupo === 'Licenciatura' ? reporte.licenciatura : reporte.posgrado
      bucket.total++
      if (genero === 'Hombre' || genero === 'Mujer') bucket.porGenero[genero]++
      if (tipoCurso === 'Docente' || tipoCurso === 'Profesional') bucket.porTipo[tipoCurso]++
      if (esHabilidadDigital) bucket.habilidadesDigitales++
      if (esSaludEmocional) bucket.saludEmocional++
    }

    if (emailKey) {
      if (!cursosPorDocente.has(emailKey)) cursosPorDocente.set(emailKey, new Set())
      cursosPorDocente.get(emailKey).add(cursoClave)

      if (!infoPorDocente.has(emailKey)) infoPorDocente.set(emailKey, { genero, tipos: new Set() })
      const info = infoPorDocente.get(emailKey)
      if (!info.genero && genero) info.genero = genero
      if (tipoCurso) info.tipos.add(tipoCurso)

      if (!participantesPorDocente.has(emailKey)) {
        participantesPorDocente.set(emailKey, { nombre, departamento, cursos: new Set() })
      }
      if (cursoNombre) participantesPorDocente.get(emailKey).cursos.add(cursoNombre)

      // Conteo de docentes únicos para el Oficio Institucional
      if (genero === 'Mujer') docentesMujeres.add(emailKey)
      if (genero === 'Hombre') docentesHombres.add(emailKey)
      if (tipoCurso === 'Docente') docentesTipoDocente.add(emailKey)
      if (tipoCurso === 'Profesional') docentesTipoProfesional.add(emailKey)
      if (esHabilidadDigital) docentesHabDigitales.add(emailKey)
      if (esSaludEmocional) docentesSaludMental.add(emailKey)
      if (nivelGrupo === 'Posgrado' && esHabilidadDigital) docentesPosgradoHabDigitales.add(emailKey)
      if (nivelGrupo === 'Licenciatura' && esHabilidadDigital) docentesLicenciaturaHabDigitales.add(emailKey)
      if (nivelGrupo === 'Posgrado' && esSaludEmocional) docentesPosgradoSaludMental.add(emailKey)
      if (nivelGrupo === 'Licenciatura' && esSaludEmocional) docentesLicenciaturaSaludMental.add(emailKey)
    }

    if (cursoNombre) {
      const deptoCanon = canonizarDepartamento(departamento)
      detalleParticipantes.push({
        folio: folio || folioPersonal || folioCurso,
        folioPersonal: folioPersonal || folio || '',
        folioCurso: folioCurso || cursoClave || 'S/F',
        nombre,
        curso: cursoNombre,
        departamento,
        departamentoCanon: deptoCanon,
        departamentoOferente,
        asistencia: asistenciaAprobada || 'Aprobada',
      })
      conteoPorCurso.set(cursoNombre, (conteoPorCurso.get(cursoNombre) || 0) + 1)
      if (!generoPorCurso.has(cursoNombre)) generoPorCurso.set(cursoNombre, { Hombre: 0, Mujer: 0 })
      if (genero === 'Hombre' || genero === 'Mujer') generoPorCurso.get(cursoNombre)[genero]++
    }

    const deptoFinal = canonizarDepartamento(departamento)
    conteoPorDepartamento.set(deptoFinal, (conteoPorDepartamento.get(deptoFinal) || 0) + 1)
  }

  const distribucion = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, '6+': 0 }
  for (const setCursos of cursosPorDocente.values()) {
    const n = setCursos.size
    if (n >= 6) distribucion['6+']++
    else if (n >= 1) distribucion[n]++
  }

  const docentesUnicosPorGenero = { Hombre: 0, Mujer: 0 }
  const docentesUnicosPorTipo = { Docente: 0, Profesional: 0 }
  for (const info of infoPorDocente.values()) {
    if (info.genero === 'Hombre' || info.genero === 'Mujer') docentesUnicosPorGenero[info.genero]++
    if (info.tipos.has('Docente')) docentesUnicosPorTipo.Docente++
    if (info.tipos.has('Profesional')) docentesUnicosPorTipo.Profesional++
  }

  const plantillaTotalNum = totalPlantilla || 417
  const sinParticiparPorGenero = {
    Hombre: Math.max(totalPlantillaPorGenero.Hombre - docentesUnicosPorGenero.Hombre, 0),
    Mujer: Math.max(totalPlantillaPorGenero.Mujer - docentesUnicosPorGenero.Mujer, 0),
  }

  reporte.docentesUnicos = cursosPorDocente.size
  reporte.docentesUnicosPorGenero = docentesUnicosPorGenero
  reporte.docentesUnicosPorTipo = docentesUnicosPorTipo
  reporte.totalDocentesInstitucion = plantillaTotalNum
  reporte.porcentajeParticipacion = Number(((cursosPorDocente.size / plantillaTotalNum) * 100).toFixed(1))
  reporte.sinParticipar = {
    total: sinParticiparPorGenero.Hombre + sinParticiparPorGenero.Mujer,
    porGenero: sinParticiparPorGenero,
  }
  reporte.distribucionPorNumeroCursos = distribucion
  reporte.cursosMasDemandados = top(conteoPorCurso, TOP_CURSOS_DEMANDADOS).map((c) => ({
    ...c,
    Hombre: generoPorCurso.get(c.nombre)?.Hombre || 0,
    Mujer: generoPorCurso.get(c.nombre)?.Mujer || 0,
  }))
  reporte.porDepartamento = top(conteoPorDepartamento, TOP_DEPARTAMENTOS)
  const setDeptos = new Set(CATALOGO_DEPARTAMENTOS_ITD)
  for (const nombreDepto of conteoPorDepartamento.keys()) {
    if (nombreDepto && nombreDepto !== 'Sin especificar') setDeptos.add(nombreDepto)
  }
  for (const d of docentesData) {
    if (d.activo === false) continue
    if (String(d.departamento || '').toUpperCase().startsWith('EXTERNO')) continue
    const canon = canonizarDepartamento(d.departamento)
    if (canon && canon !== 'Sin especificar') setDeptos.add(canon)
  }
  reporte.departamentosDisponibles = [...setDeptos].sort((a, b) => a.localeCompare(b, 'es'))
  reporte.cursosDistintosPorTipo = {
    Docente: cursosDistintosPorTipo.Docente.size,
    Profesional: cursosDistintosPorTipo.Profesional.size,
  }
  reporte.generoPorTipo = generoPorTipo
  reporte.participantes = [...participantesPorDocente.values()]
    .map((p) => ({ nombre: p.nombre, departamento: p.departamento, cursos: [...p.cursos] }))
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))
  reporte.detalleParticipantes = detalleParticipantes.sort(
    (a, b) => a.nombre.localeCompare(b.nombre, 'es') || a.curso.localeCompare(b.curso, 'es')
  )

  reporte.esAcumulado = Boolean(esAcumulado)
  reporte.modalidad = esAcumulado ? 'acumulado' : 'trimestre'
  reporte.trimestre = periodo?.trimestre || trimestre || trimestreAcumulado || 4
  reporte.trimestreAcumulado = trimestreAcumulado

  // 14 Indicadores requeridos para el Oficio Oficial Institucional TecNM / ITD
  // Con conteo exacto de DOCENTES ÚNICOS
  const coberturaCalc = Number(((cursosPorDocente.size / plantillaTotalNum) * 100).toFixed(2))
  reporte.indicadoresOficio = {
    totalRegistros: filas.length,
    docentesUnicos: cursosPorDocente.size,
    coberturaPorcentaje: coberturaCalc,
    plantillaTotal: plantillaTotalNum,
    docentesNoParticipan: Math.max(plantillaTotalNum - cursosPorDocente.size, 0),
    tipoDocente: docentesTipoDocente.size,
    tipoProfesional: docentesTipoProfesional.size,
    mujeres: docentesMujeres.size,
    hombres: docentesHombres.size,
    habilidadesDigitales: docentesHabDigitales.size,
    saludMental: docentesSaludMental.size,
    posgradoHabDigitales: docentesPosgradoHabDigitales.size,
    licenciaturaHabDigitales: docentesLicenciaturaHabDigitales.size,
    posgradoSaludMental: docentesPosgradoSaludMental.size,
    licenciaturaSaludMental: docentesLicenciaturaSaludMental.size,
  }

  // Versión alterna por total de registros / inscripciones
  reporte.indicadoresRegistros = {
    totalRegistros: filas.length,
    docentesUnicos: cursosPorDocente.size,
    coberturaPorcentaje: coberturaCalc,
    plantillaTotal: plantillaTotalNum,
    docentesNoParticipan: Math.max(plantillaTotalNum - cursosPorDocente.size, 0),
    tipoDocente: reporte.porTipo?.Docente || 0,
    tipoProfesional: reporte.porTipo?.Profesional || 0,
    mujeres: reporte.porGenero?.Mujer || 0,
    hombres: reporte.porGenero?.Hombre || 0,
    habilidadesDigitales: (reporte.licenciatura?.habilidadesDigitales || 0) + (reporte.posgrado?.habilidadesDigitales || 0),
    saludMental: (reporte.licenciatura?.saludEmocional || 0) + (reporte.posgrado?.saludEmocional || 0),
    posgradoHabDigitales: reporte.posgrado?.habilidadesDigitales || 0,
    licenciaturaHabDigitales: reporte.licenciatura?.habilidadesDigitales || 0,
    posgradoSaludMental: reporte.posgrado?.saludEmocional || 0,
    licenciaturaSaludMental: reporte.licenciatura?.saludEmocional || 0,
  }

  return reporte
}

export async function calcularHistoricoMultianual(anios = [2022, 2023, 2024, 2025, 2026]) {
  const promesas = anios.map(async (anio) => {
    try {
      const rep = await calcularReporte({ tipo: 'anio', anio })
      return {
        anio: String(anio),
        totalInscripciones: rep.totalInscripciones || 0,
        docentesUnicos: rep.docentesUnicos || 0,
        hombres: rep.porGenero?.Hombre || 0,
        mujeres: rep.porGenero?.Mujer || 0,
        tipoDocente: rep.porTipo?.Docente || 0,
        tipoProfesional: rep.porTipo?.Profesional || 0,
        licenciatura: rep.licenciatura?.total || 0,
        posgrado: rep.posgrado?.total || 0,
        sinParticipar: rep.sinParticipar?.total || 0,
        cobertura: rep.porcentajeParticipacion || 0,
      }
    } catch (e) {
      console.warn(`Error al calcular histórico para ${anio}:`, e)
      return {
        anio: String(anio),
        totalInscripciones: 0,
        docentesUnicos: 0,
        hombres: 0,
        mujeres: 0,
        tipoDocente: 0,
        tipoProfesional: 0,
        licenciatura: 0,
        posgrado: 0,
        sinParticipar: 0,
        cobertura: 0,
      }
    }
  })

  const resultados = await Promise.all(promesas)
  resultados.sort((a, b) => Number(a.anio) - Number(b.anio))

  let acumulado = 0
  return resultados.map((r) => {
    acumulado += r.totalInscripciones
    return {
      ...r,
      totalAcumulado: acumulado,
    }
  })
}
export const CAMPOS_PADRON_INSCRITOS = [
  'Folio personal',
  'NombreCompleto',
  'Curp',
  'Email',
  'Genero',
  'Departamento',
  'Id_Curso',
  'Curso',
  'FechaCurso',
  'Lugar',
  'Horario',
  'Horas',
  'tipo',
  'Nivel',
]

function formatearTimestamp(valor) {
  if (!valor) return ''
  try {
    const d = new Date(valor)
    if (isNaN(d.getTime())) return String(valor)
    return d.toLocaleString('es-MX', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })
  } catch {
    return String(valor)
  }
}

function construirFechaCurso(cur, fallbackTexto = '') {
  if (cur?.fecha_inicio && cur?.fecha_fin) {
    return formatearRangoFechas(cur.fecha_inicio, cur.fecha_fin)
  }
  if (cur?.fecha_inicio) return String(cur.fecha_inicio)
  return fallbackTexto || ''
}

function construirHorarioCurso(cur, fallbackHorario = '') {
  const textoCur = String(cur?.horario || '').trim()
  if (textoCur) return textoCur
  const textoFallback = String(fallbackHorario || '').trim()
  if (textoFallback) return textoFallback
  if (cur?.hora_inicio && cur?.hora_fin) {
    return `${formatearHora(cur.hora_inicio)} a ${formatearHora(cur.hora_fin)} hrs`
  }
  return ''
}

function inferirTrimestreDesdeFechaOTexto(fechaIso = '', fechaTexto = '') {
  const f = String(fechaIso || '').trim()
  if (/^\d{4}-\d{2}/.test(f)) {
    const mes = Number(f.slice(5, 7))
    if (mes >= 1 && mes <= 3) return 1
    if (mes >= 4 && mes <= 6) return 2
    if (mes >= 7 && mes <= 9) return 3
    if (mes >= 10 && mes <= 12) return 4
  }
  const txt = normalizar(fechaTexto || '')
  if (txt) {
    for (const [t, nombres] of Object.entries(NOMBRES_MESES_TRIMESTRE)) {
      if (nombres.some((nom) => txt.includes(nom))) return Number(t)
    }
  }
  return null
}

async function traerTodosPaginado(consultaBase) {
  let todos = []
  let desde = 0
  const paso = 1000
  while (true) {
    const { data, error } = await consultaBase.range(desde, desde + paso - 1)
    if (error) {
      console.warn('Aviso consulta Supabase:', error.message)
      break
    }
    if (!data || data.length === 0) break
    todos = todos.concat(data)
    if (data.length < paso) break
    desde += paso
  }
  return todos
}


/**
 * Obtiene catálogos únicos de cursos, folios de curso y departamentos
 * para llenar los selectores del Reporte Personalizado según año/trimestre/departamento oferente.
 */
export async function obtenerCatalogoFiltrosReporte({
  anio = 'todos',
  periodo = 'todos',
  departamento = '',
} = {}) {
  const anioNum = anio !== 'todos' ? Number(anio) : null
  const periodoNum = periodo !== 'todos' ? Number(periodo) : null

  const [{ data: cursosData }, { data: preregData }, histRows] = await Promise.all([
    supabase.from('cursos').select('id, folio, nombre, fecha_inicio, departamento'),
    supabase.from('preregistros').select('folio, nombre_curso, dirigido_a'),
    traerTodosPaginado(
      anioNum
        ? supabase
            .from('inscripciones_historial')
            .select('*')
            .eq('anio', anioNum)
        : supabase
            .from('inscripciones_historial')
            .select('*')
    ),
  ])

  const mapas = construirMapasCursosYPreregistros(cursosData || [], preregData || [])
  const deptoMayoritarioMap = calcularDeptoMayoritarioHistorico(histRows || [])

  const cursosSet = new Set()
  const foliosMap = new Map() // folio -> nombre curso
  const deptosSet = new Set(CATALOGO_DEPARTAMENTOS_ITD)

  for (const c of cursosData || []) {
    if (anioNum && c.fecha_inicio && Number(String(c.fecha_inicio).slice(0, 4)) !== anioNum) continue
    if (periodoNum) {
      const t = inferirTrimestreDesdeFechaOTexto(c.fecha_inicio, '')
      if (t !== periodoNum) continue
    }
    const deptoOferente = canonizarDepartamento(c.departamento || 'Sin especificar')
    if (c.departamento) deptosSet.add(deptoOferente)
    if (departamento && deptoOferente !== departamento) continue

    const nombre = String(c.nombre || '').trim()
    const folio = String(c.folio || '').trim()
    if (nombre) cursosSet.add(nombre)
    if (folio && !foliosMap.has(folio)) foliosMap.set(folio, nombre)
  }

  for (const h of histRows || []) {
    if (periodoNum) {
      const t = inferirTrimestreDesdeFechaOTexto('', h.fecha_curso_texto)
      if (t !== periodoNum) continue
    }
    const cur = buscarCursoHistorico(h, mapas)
    const deptoOferente = resolverDeptoOferenteHistorico(h, cur, mapas, deptoMayoritarioMap)
    if (deptoOferente && deptoOferente !== 'Sin especificar') deptosSet.add(deptoOferente)
    if (departamento && deptoOferente !== departamento) continue

    const nombre = String(h.curso || cur?.nombre || '').trim()
    const folio = String(h.folio_curso || cur?.folio || '').trim()
    if (nombre) cursosSet.add(nombre)
    if (folio && !foliosMap.has(folio)) foliosMap.set(folio, nombre)
  }

  const cursos = [...cursosSet].sort((a, b) => a.localeCompare(b, 'es'))
  const folios = [...foliosMap.entries()]
    .map(([folio, curso]) => ({ folio, curso }))
    .sort((a, b) => a.folio.localeCompare(b.folio, 'es'))
  const departamentos = [...deptosSet].sort((a, b) => a.localeCompare(b, 'es'))

  return { cursos, folios, departamentos }
}

/**
 * Obtiene el padrón de personal inscrito con todos los campos,
 * filtrable por año, periodo (trimestre 1-4 o 'todos'), departamento ('participante' | 'oferente'),
 * curso y folio.
 */
export async function obtenerPadronInscritos({
  anio = 'todos',
  periodo = 'todos',
  departamento = '',
  tipoFiltroDepartamento = 'participante',
  curso = '',
  folioCurso = '',
  incluirCancelados = true,
} = {}) {
  // Catálogos completos para enriquecer datos faltantes en registros históricos
  const [{ data: docentesData }, { data: cursosData }, { data: preregData }] = await Promise.all([
    supabase.from('docentes').select('*'),
    supabase.from('cursos').select('*'),
    supabase.from('preregistros').select('folio, nombre_curso, dirigido_a'),
  ])

  const docPorId = new Map((docentesData || []).map((d) => [d.id, d]))
  const docPorEmail = new Map(
    (docentesData || [])
      .filter((d) => d.email)
      .map((d) => [d.email.toLowerCase().trim(), d])
  )
  const docPorCurp = new Map(
    (docentesData || [])
      .filter((d) => d.curp)
      .map((d) => [normalizar(d.curp).replace(/\s+/g, ''), d])
  )
  const mapasCursos = construirMapasCursosYPreregistros(cursosData || [], preregData || [])

  const anioNum = anio !== 'todos' ? Number(anio) : null
  const periodoNum = periodo !== 'todos' ? Number(periodo) : null
  let rango = null
  if (anioNum) {
    rango = periodoNum
      ? calcularRango({ tipo: 'trimestre', anio: anioNum, trimestre: periodoNum })
      : calcularRango({ tipo: 'anio', anio: anioNum })
  }

  // 1. Inscripciones actuales
  let qAct = supabase
    .from('inscripciones')
    .select('*, docentes(*), cursos!inner(*)')

  if (!incluirCancelados) {
    qAct = qAct.eq('estado', 'activo')
  }
  if (rango) {
    qAct = qAct
      .gte('cursos.fecha_inicio', rango.inicio)
      .lte('cursos.fecha_inicio', rango.fin)
  }

  const actuales = await traerTodosPaginado(qAct)

  // 2. Inscripciones históricas
  let qHist = supabase.from('inscripciones_historial').select('*')
  if (anioNum) {
    qHist = qHist.eq('anio', anioNum)
  }

  const historicas = await traerTodosPaginado(qHist)
  const deptoMayoritarioMap = calcularDeptoMayoritarioHistorico(historicas || [])
  const rangoMesesCfg = periodoNum ? (RANGOS_TRIMESTRE_MES[periodoNum] || null) : null
  const nombresMesesPeriodo = periodoNum ? (NOMBRES_MESES_TRIMESTRE[periodoNum] || []) : []

  const filas = []
  const clavesVistas = new Set()

  for (const r of actuales) {
    const doc = r.docentes || docPorId.get(r.docente_id) || {}
    const cur = r.cursos || mapasCursos.cursoPorId.get(r.curso_id) || {}

    if (!anioNum && rangoMesesCfg && cur.fecha_inicio) {
      const mesCurso = Number(String(cur.fecha_inicio).slice(5, 7))
      if (mesCurso < rangoMesesCfg.iniMes || mesCurso > rangoMesesCfg.finMes) continue
    }

    const estadoActual = String(r.estado || 'activo').toLowerCase().trim()
    const estadoGrupoActual =
      estadoActual === 'cancelado' || estadoActual === 'baja' ? 'cancelado' : 'activo'
    const deptoCanon = canonizarDepartamento(
      doc.departamento || cur.departamento || 'Sin especificar'
    )
    const anioFila = cur.fecha_inicio ? Number(String(cur.fecha_inicio).slice(0, 4)) : ''
    const trimestreFila = inferirTrimestreDesdeFechaOTexto(cur.fecha_inicio, '')
    const idCursoActual = cur.folio || cur.id || r.curso_id || ''
    const cursoActual = cur.nombre || ''
    const curpActual = (doc.curp || '').toUpperCase()
    const emailActual = (doc.email || '').toLowerCase().trim()
    const nombreActual = doc.nombre_completo || ''

    const claveDedupe = claveDedupeInscripcion({
      curp: curpActual,
      email: emailActual,
      nombre: nombreActual,
      folioCurso: idCursoActual,
      curso: cursoActual,
      anio: anioFila,
      estadoGrupo: estadoGrupoActual,
    })
    if (claveDedupe) {
      if (clavesVistas.has(claveDedupe)) continue
      clavesVistas.add(claveDedupe)
    }

    filas.push({
      'Folio personal': r.folio_personal || '',
      Timestamp: formatearTimestamp(r.fecha_inscripcion || r.created_at),
      NombreCompleto: nombreActual,
      Curp: curpActual,
      Email: emailActual,
      Genero: doc.genero || '',
      Departamento: deptoCanon,
      DepartamentoOferente: canonizarDepartamento(cur.departamento || 'Sin especificar'),
      Id_Curso: idCursoActual,
      Curso: cursoActual,
      Anio: anioFila,
      Trimestre: trimestreFila,
      FechaCurso: construirFechaCurso(cur),
      Lugar: cur.lugar || '',
      Horario: construirHorarioCurso(cur),
      Horas: cur.horas ?? '',
      tipo: cur.tipo || '',
      Estado: r.estado || 'activo',
      Asistencia:
        estadoActual === 'cancelado' || estadoActual === 'baja'
          ? 'Cancelado'
          : r.asistencia_aprobada
          ? 'Aprobada'
          : 'En proceso',
      Nivel: doc.nivel || '',
      Telefono: doc.telefono || '',
    })
  }

  for (const h of historicas) {
    const estadoHist = String(h.estado || 'activo').toLowerCase().trim()
    if (!incluirCancelados && (estadoHist === 'cancelado' || estadoHist === 'baja')) continue

    const emailNorm = (h.email || '').toLowerCase().trim()
    const curpHistNorm = normalizar(h.curp || '').replace(/\s+/g, '')
    const doc =
      docPorEmail.get(emailNorm) ||
      (curpHistNorm ? docPorCurp.get(curpHistNorm) : null) ||
      docPorId.get(h.docente_id) ||
      {}
    const cur = buscarCursoHistorico(h, mapasCursos)

    if (nombresMesesPeriodo.length > 0) {
      const txtCurso = normalizar(h.fecha_curso_texto || '')
      if (!nombresMesesPeriodo.some((nom) => txtCurso.includes(nom))) continue
    }

    const deptoCanon = canonizarDepartamento(
      h.departamento || doc.departamento || cur.departamento || 'Sin especificar'
    )
    const deptoOferenteCanon = resolverDeptoOferenteHistorico(h, cur, mapasCursos, deptoMayoritarioMap)
    const anioFila = h.anio || (cur.fecha_inicio ? Number(String(cur.fecha_inicio).slice(0, 4)) : '')
    const trimestreFila = inferirTrimestreDesdeFechaOTexto(cur.fecha_inicio, h.fecha_curso_texto)
    const asistenciaHist =
      estadoHist === 'cancelado' || estadoHist === 'baja'
        ? 'Cancelado'
        : h.asistencia_aprobada === false || String(h.asistencia_aprobada || '').toLowerCase() === 'no'
        ? 'No aprobada'
        : 'Aprobada'

    const estadoGrupoHist =
      estadoHist === 'cancelado' || estadoHist === 'baja' ? 'cancelado' : 'activo'
    const idCursoHist = h.folio_curso || h.id_curso || cur.folio || h.curso_id || ''
    const cursoHist = h.curso || cur.nombre || ''
    const curpHist = (h.curp || doc.curp || '').toUpperCase()
    const emailHist = emailNorm || (doc.email || '').toLowerCase().trim()
    const nombreHist = h.nombre_completo || doc.nombre_completo || ''

    const claveDedupe = claveDedupeInscripcion({
      curp: curpHist,
      email: emailHist,
      nombre: nombreHist,
      folioCurso: idCursoHist,
      curso: cursoHist,
      anio: anioFila,
      estadoGrupo: estadoGrupoHist,
    })
    if (claveDedupe) {
      if (clavesVistas.has(claveDedupe)) continue
      clavesVistas.add(claveDedupe)
    }

    filas.push({
      'Folio personal': h.folio_personal || '',
      Timestamp: formatearTimestamp(h.fecha_inscripcion || h.timestamp || h.created_at),
      NombreCompleto: nombreHist,
      Curp: curpHist,
      Email: emailHist,
      Genero: h.genero || doc.genero || '',
      Departamento: deptoCanon,
      DepartamentoOferente: deptoOferenteCanon,
      Id_Curso: idCursoHist,
      Curso: cursoHist,
      Anio: anioFila,
      Trimestre: trimestreFila,
      FechaCurso: construirFechaCurso(cur, h.fecha_curso_texto),
      Lugar: h.lugar || cur.lugar || '',
      Horario: construirHorarioCurso(cur, h.horario),
      Horas: h.horas ?? cur.horas ?? '',
      tipo: h.tipo || cur.tipo || '',
      Estado: h.estado || 'activo',
      Asistencia: asistenciaHist,
      Nivel: h.nivel || doc.nivel || '',
      Telefono: h.telefono || doc.telefono || '',
    })
  }

  const cursoNorm = normalizar(curso || '').trim()
  const folioNorm = normalizar(folioCurso || '').trim()

  const resultado = filas.filter((f) => {
    if (departamento) {
      const deptoComparar =
        tipoFiltroDepartamento === 'oferente' ? f.DepartamentoOferente : f.Departamento
      if (deptoComparar !== departamento) return false
    }
    if (cursoNorm && normalizar(f.Curso) !== cursoNorm) return false
    if (folioNorm && normalizar(f.Id_Curso) !== folioNorm) return false
    return true
  })

  resultado.sort(
    (a, b) =>
      (a.NombreCompleto || '').localeCompare(b.NombreCompleto || '', 'es') ||
      (a.Curso || '').localeCompare(b.Curso || '', 'es')
  )

  return resultado
}