import { supabase } from './supabaseClient'

const PREFIJO_PORTAL_ASISTENCIA = 'asistencia_curso_'

function esErrorEstructuraPendiente(err) {
  if (!err) return false
  const msg = `${err.message || ''} ${err.details || ''} ${err.hint || ''}`.toLowerCase()
  return (
    err.code === '42883' ||
    err.code === '42P01' ||
    err.code === '42703' ||
    err.code === 'PGRST202' ||
    err.code === 'PGRST204' ||
    err.code === 'PGRST205' ||
    msg.includes('schema cache') ||
    msg.includes('asistencia_actualizada') ||
    msg.includes('obtener_asistencia_cursos_instructor') ||
    msg.includes('configuracion_portal')
  )
}

export function clavePortalAsistenciaCurso(cursoId) {
  return `${PREFIJO_PORTAL_ASISTENCIA}${cursoId}`
}

/**
 * Consulta si la Coordinación ya actualizó la lista de asistencia de cada curso.
 * Combina (en orden de prioridad):
 *  1. RPC SECURITY DEFINER `obtener_asistencia_cursos_instructor` (que revisa bandera
 *     explícita en `cursos`, `configuracion_portal` e `inscripciones` acreditadas).
 *  2. Respaldo directo en `cursos.asistencia_actualizada` y `configuracion_portal`
 *     por si aún no se ejecuta `supabase/asistencia_instructores.sql`.
 */
export async function obtenerEstadoAsistenciaCursos(cursos = []) {
  const mapa = {}
  const lista = (cursos || []).filter((c) => c?.id)
  if (lista.length === 0) return mapa

  const ids = lista.map((c) => c.id)

  // 1. Intentar vía RPC (tiene acceso seguro al conteo real de `inscripciones`)
  try {
    const { data, error } = await supabase.rpc('obtener_asistencia_cursos_instructor', {
      p_curso_ids: ids,
    })
    if (!error && data && typeof data === 'object') {
      for (const id of ids) {
        const info = data[id]
        mapa[id] = {
          actualizada: Boolean(info?.actualizada),
          explicita: Boolean(info?.explicita),
          totalActivos: Number(info?.total_activos || 0),
          evaluados: Number(info?.evaluados || 0),
          tieneAprobados: Boolean(info?.tiene_aprobados),
        }
      }
      return mapa
    }
  } catch {
    // Continúa con respaldo directo
  }

  // 2. Respaldo directo (funciona de inmediato sin requerir nueva migración si
  //    `configuracion_portal` ya existe desde `registro_externo.sql`)
  let portalPorCurso = {}
  try {
    const claves = ids.map((id) => clavePortalAsistenciaCurso(id))
    const { data: portalRows } = await supabase
      .from('configuracion_portal')
      .select('clave, valor_bool')
      .in('clave', claves)

    for (const row of portalRows || []) {
      const cid = String(row.clave || '').replace(PREFIJO_PORTAL_ASISTENCIA, '')
      if (cid) portalPorCurso[cid] = Boolean(row.valor_bool)
    }
  } catch {
    // Si tampoco existe configuracion_portal, continúa con valor en `cursos`
  }

  for (const curso of lista) {
    const flagCurso =
      typeof curso.asistencia_actualizada === 'boolean' ? curso.asistencia_actualizada : null
    const flagPortal =
      typeof portalPorCurso[curso.id] === 'boolean' ? portalPorCurso[curso.id] : null
    const explicita = flagCurso !== null || flagPortal !== null
    const actualizada = flagCurso !== null ? flagCurso : flagPortal !== null ? flagPortal : false

    mapa[curso.id] = {
      actualizada,
      explicita,
      totalActivos: 0,
      evaluados: 0,
      tieneAprobados: false,
    }
  }

  return mapa
}

/**
 * Guarda en Supabase el estado de lista de asistencia actualizada para un curso.
 * Escribe en `cursos.asistencia_actualizada` (si existe la columna) y en
 * `configuracion_portal` (`asistencia_curso_<id>`), de modo que funcione tanto con
 * `supabase/asistencia_instructores.sql` como de inmediato sobre `configuracion_portal`.
 */
export async function guardarEstadoAsistenciaCurso(cursoId, actualizada) {
  if (!cursoId) return { ok: false, errorMsg: 'Curso inválido.' }

  const ahora = new Date().toISOString()
  let guardoEnCursos = false
  let guardoEnPortal = false
  let ultimoError = null

  const { error: errCurso } = await supabase
    .from('cursos')
    .update({
      asistencia_actualizada: Boolean(actualizada),
      asistencia_actualizada_en: actualizada ? ahora : null,
    })
    .eq('id', cursoId)

  if (!errCurso) {
    guardoEnCursos = true
  } else if (!esErrorEstructuraPendiente(errCurso)) {
    ultimoError = errCurso
  }

  const { error: errPortal } = await supabase
    .from('configuracion_portal')
    .upsert(
      {
        clave: clavePortalAsistenciaCurso(cursoId),
        valor_bool: Boolean(actualizada),
        actualizado_en: ahora,
      },
      { onConflict: 'clave' }
    )

  if (!errPortal) {
    guardoEnPortal = true
  } else if (!esErrorEstructuraPendiente(errPortal)) {
    ultimoError = ultimoError || errPortal
  }

  if (guardoEnCursos || guardoEnPortal) {
    return { ok: true, guardoEnCursos, guardoEnPortal }
  }

  return {
    ok: false,
    requiereMigracion: esErrorEstructuraPendiente(errCurso) || esErrorEstructuraPendiente(errPortal),
    errorMsg:
      ultimoError?.message ||
      'Ejecuta supabase/asistencia_instructores.sql en Supabase para habilitar el guardado del estado de asistencia.',
  }
}
