import { supabase } from './supabaseClient'
import { formatearRangoFechas } from './formatoFechas'

function hoyISO() {
  const ahora = new Date()
  const y = ahora.getFullYear()
  const m = String(ahora.getMonth() + 1).padStart(2, '0')
  const d = String(ahora.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

/**
 * Clasifica si un registro actual (`inscripciones`) terminó satisfactoriamente o no.
 */
export function clasificarInscripcionActual(inscripcion, fechaHoy = hoyISO()) {
  const estadoNorm = String(inscripcion?.estado || 'activo').toLowerCase().trim()
  const fechaFin = inscripcion?.cursos?.fecha_fin || null

  if (estadoNorm === 'cancelado' || estadoNorm === 'baja') {
    return {
      estatusKey: 'cancelado',
      estatusEtiqueta: 'Cancelado / Baja',
      terminadoSatisfactoriamente: false,
      noTerminado: true,
    }
  }

  if (inscripcion?.asistencia_aprobada === true) {
    return {
      estatusKey: 'acreditado',
      estatusEtiqueta: 'Terminó satisfactoriamente',
      terminadoSatisfactoriamente: true,
      noTerminado: false,
    }
  }

  if (inscripcion?.asistencia_aprobada === false) {
    return {
      estatusKey: 'no_acreditado',
      estatusEtiqueta: 'No terminó satisfactoriamente',
      terminadoSatisfactoriamente: false,
      noTerminado: true,
    }
  }

  // asistencia_aprobada === null / undefined:
  // Si el curso ya concluyó en fechas y nunca se aprobó la asistencia, se marca como no terminado.
  if (fechaFin && String(fechaFin).slice(0, 10) < fechaHoy) {
    return {
      estatusKey: 'no_acreditado',
      estatusEtiqueta: 'No terminó / Sin acreditar',
      terminadoSatisfactoriamente: false,
      noTerminado: true,
    }
  }

  return {
    estatusKey: 'en_curso',
    estatusEtiqueta: 'En curso / Pendiente',
    terminadoSatisfactoriamente: false,
    noTerminado: false,
  }
}

/**
 * Clasifica si un registro histórico (`inscripciones_historial`) terminó satisfactoriamente o no.
 */
export function clasificarInscripcionHistorica(h) {
  const estadoNorm = String(h?.estado || 'activo').toLowerCase().trim()
  if (estadoNorm === 'cancelado' || estadoNorm === 'baja') {
    return {
      estatusKey: 'cancelado',
      estatusEtiqueta: 'Cancelado / Baja',
      terminadoSatisfactoriamente: false,
      noTerminado: true,
    }
  }

  const val = h?.asistencia_aprobada
  if (val === false) {
    return {
      estatusKey: 'no_acreditado',
      estatusEtiqueta: 'No terminó satisfactoriamente',
      terminadoSatisfactoriamente: false,
      noTerminado: true,
    }
  }

  const s = val === null || val === undefined ? '' : String(val).toLowerCase().trim()
  if (s === 'no' || s === 'false' || s === '0' || s === 'cancelado' || s === 'reprobado' || s === 'baja') {
    return {
      estatusKey: 'no_acreditado',
      estatusEtiqueta: 'No terminó satisfactoriamente',
      terminadoSatisfactoriamente: false,
      noTerminado: true,
    }
  }

  return {
    estatusKey: 'acreditado',
    estatusEtiqueta: 'Terminó satisfactoriamente',
    terminadoSatisfactoriamente: true,
    noTerminado: false,
  }
}

/**
 * Obtiene el historial combinado (cursos actuales + histórico 2022-2026)
 * de un docente cualquiera -- se usa tanto para "Mi historial" como para
 * la búsqueda de administrador.
 */
export async function obtenerHistorialDocente(docenteId, email) {
  const [{ data: actuales }, { data: historicos }] = await Promise.all([
    supabase
      .from('inscripciones')
      .select(
        'folio_personal, estado, asistencia_aprobada, fecha_cancelacion, cursos(id, nombre, fecha_inicio, fecha_fin, horas, tipo, departamento, folio)',
      )
      .eq('docente_id', docenteId),
    supabase
      .from('inscripciones_historial')
      .select('folio_personal, curso, fecha_curso_texto, horas, tipo, departamento, anio, estado, asistencia_aprobada')
      .ilike('email', email || ''),
  ])

  const fechaHoy = hoyISO()

  const filasActuales = (actuales || []).map((i) => {
    const clasif = clasificarInscripcionActual(i, fechaHoy)
    return {
      origen: 'actual',
      anio: i.cursos?.fecha_inicio ? Number(i.cursos.fecha_inicio.slice(0, 4)) : '',
      folio: i.folio_personal || '',
      curso: i.cursos?.nombre || '',
      fechas:
        i.cursos?.fecha_inicio && i.cursos?.fecha_fin
          ? formatearRangoFechas(i.cursos.fecha_inicio, i.cursos.fecha_fin)
          : '',
      horas: i.cursos?.horas || '',
      tipo: i.cursos?.tipo || '',
      departamento: i.cursos?.departamento || '',
      estado: i.estado || 'activo',
      fechaCancelacion: i.fecha_cancelacion || null,
      // Datos crudos, solo presentes en registros actuales -- permiten generar
      // constancias directamente desde la búsqueda de administrador.
      cursoId: i.cursos?.id || null,
      fechaInicio: i.cursos?.fecha_inicio || null,
      fechaFin: i.cursos?.fecha_fin || null,
      asistenciaAprobada: i.asistencia_aprobada,
      ...clasif,
    }
  })

  const filasHistoricas = (historicos || []).map((h) => {
    const clasif = clasificarInscripcionHistorica(h)
    return {
      origen: 'historico',
      anio: h.anio,
      folio: h.folio_personal || '',
      curso: h.curso || '',
      fechas: h.fecha_curso_texto || '',
      horas: h.horas || '',
      tipo: h.tipo || '',
      departamento: h.departamento || '',
      estado: String(h.estado || 'activo').toLowerCase(),
      fechaCancelacion: null,
      cursoId: null,
      fechaInicio: null,
      fechaFin: null,
      asistenciaAprobada: clasif.terminadoSatisfactoriamente,
      ...clasif,
    }
  })

  return [...filasActuales, ...filasHistoricas].sort((a, b) => (b.anio || 0) - (a.anio || 0))
}

async function traerPaginado(crearQuery) {
  const TAM = 1000
  let desde = 0
  const acumulado = []
  while (true) {
    const { data, error } = await crearQuery().range(desde, desde + TAM - 1)
    if (error) throw error
    if (!data || data.length === 0) break
    acumulado.push(...data)
    if (data.length < TAM) break
    desde += TAM
  }
  return acumulado
}

/**
 * Solo para Superadministrador: obtiene un resumen ligero por docente de cuántos
 * cursos inscritos tiene acreditados vs. no terminados satisfactoriamente (o cancelados),
 * para mostrar marcadores directamente en la lista de búsqueda de docentes.
 */
export async function obtenerResumenNoTerminadosGlobal() {
  const fechaHoy = hoyISO()
  const porDocenteId = {}
  const porEmail = {}

  const asegurar = (mapa, clave) => {
    if (!mapa[clave]) {
      mapa[clave] = {
        totalInscritos: 0,
        acreditados: 0,
        noTerminados: 0,
        cancelados: 0,
        sinAcreditar: 0,
        enCurso: 0,
      }
    }
    return mapa[clave]
  }

  const [actuales, historicos] = await Promise.all([
    traerPaginado(() =>
      supabase
        .from('inscripciones')
        .select('docente_id, estado, asistencia_aprobada, cursos(fecha_fin)'),
    ).catch(() => []),
    traerPaginado(() =>
      supabase
        .from('inscripciones_historial')
        .select('email, estado, asistencia_aprobada'),
    ).catch(() => []),
  ])

  for (const row of actuales) {
    if (!row.docente_id) continue
    const stats = asegurar(porDocenteId, row.docente_id)
    const clasif = clasificarInscripcionActual(row, fechaHoy)
    stats.totalInscritos += 1
    if (clasif.terminadoSatisfactoriamente) {
      stats.acreditados += 1
    } else if (clasif.estatusKey === 'cancelado') {
      stats.noTerminados += 1
      stats.cancelados += 1
    } else if (clasif.estatusKey === 'no_acreditado') {
      stats.noTerminados += 1
      stats.sinAcreditar += 1
    } else {
      stats.enCurso += 1
    }
  }

  for (const row of historicos) {
    const emailKey = String(row.email || '').toLowerCase().trim()
    if (!emailKey) continue
    const stats = asegurar(porEmail, emailKey)
    const clasif = clasificarInscripcionHistorica(row)
    stats.totalInscritos += 1
    if (clasif.terminadoSatisfactoriamente) {
      stats.acreditados += 1
    } else if (clasif.estatusKey === 'cancelado') {
      stats.noTerminados += 1
      stats.cancelados += 1
    } else if (clasif.estatusKey === 'no_acreditado') {
      stats.noTerminados += 1
      stats.sinAcreditar += 1
    }
  }

  return { porDocenteId, porEmail }
}
