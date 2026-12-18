import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabaseClient'
import { formatearRangoFechas } from '../lib/formatoFechas'
import { guardarEstadoAsistenciaCurso, obtenerEstadoAsistenciaCursos } from '../lib/asistenciaCursos'

export default function AdminAsistencia({ esSuperAdmin = true, miDepartamento = '' }) {
  const [convocatorias, setConvocatorias] = useState([])
  const [convocatoriaId, setConvocatoriaId] = useState('')
  const [cursos, setCursos] = useState([])
  const [cursoId, setCursoId] = useState('')
  const [inscritos, setInscritos] = useState([])
  const [cargando, setCargando] = useState(false)
  const [guardandoId, setGuardandoId] = useState(null)
  const [listaActualizada, setListaActualizada] = useState(false)
  const [guardandoListaEstado, setGuardandoListaEstado] = useState(false)
  const [corrigiendoFolios, setCorrigiendoFolios] = useState(false)
  const [avisoFolios, setAvisoFolios] = useState(null)
  const [errorMsg, setErrorMsg] = useState('')

  useEffect(() => {
    cargarConvocatorias()
  }, [])

  useEffect(() => {
    if (convocatoriaId) cargarCursos(convocatoriaId)
    else setCursos([])
    setCursoId('')
    setInscritos([])
    setAvisoFolios(null)
    setErrorMsg('')
  }, [convocatoriaId])

  useEffect(() => {
    setAvisoFolios(null)
    setErrorMsg('')
    setListaActualizada(false)
    if (cursoId) cargarInscritos(cursoId)
    else setInscritos([])
  }, [cursoId])

  async function cargarConvocatorias() {
    const { data, error } = await supabase
      .from('convocatorias')
      .select('*')
      .eq('activo', true)
      .order('fecha_inicio', { ascending: false })
    if (error) setErrorMsg('No se pudieron cargar las convocatorias: ' + error.message)
    setConvocatorias(data || [])
    if (data && data.length === 1) setConvocatoriaId(data[0].id)
  }

  async function cargarCursos(convId) {
    let query = supabase.from('cursos').select('*').eq('convocatoria_id', convId)
    // Un administrador normal (no súper admin) solo ve los cursos de su
    // propio departamento.
    if (!esSuperAdmin && miDepartamento) {
      query = query.eq('departamento', miDepartamento)
    }
    const { data, error } = await query.order('folio')
    if (error) setErrorMsg('No se pudieron cargar los cursos: ' + error.message)
    setCursos(data || [])
  }

  async function cargarInscritos(cId) {
    setCargando(true)
    setErrorMsg('')
    const cursoObj = cursos.find((c) => c.id === cId) || { id: cId }
    const [{ data, error }, mapaEstado] = await Promise.all([
      supabase
        .from('inscripciones')
        .select('id, estado, docente_id, folio_personal, asistencia_aprobada, fecha_inscripcion, docentes(nombre_completo, email, departamento)')
        .eq('curso_id', cId)
        .order('fecha_inscripcion', { ascending: true }),
      obtenerEstadoAsistenciaCursos([cursoObj]).catch(() => ({})),
    ])

    if (error) {
      console.error('Error al cargar inscritos:', error)
      setErrorMsg('No se pudo cargar la lista de inscritos: ' + error.message)
      setInscritos([])
      setCargando(false)
      return
    }

    const ordenados = [...(data || [])].sort((a, b) =>
      (a.docentes?.nombre_completo || '').localeCompare(b.docentes?.nombre_completo || '', 'es')
    )
    setInscritos(ordenados)
    setListaActualizada(Boolean(mapaEstado?.[cId]?.actualizada))
    setCargando(false)
  }

  async function cambiarEstadoListaCurso(valor, silencioso = false) {
    if (!cursoId) return
    setGuardandoListaEstado(true)
    if (!silencioso) setErrorMsg('')
    const res = await guardarEstadoAsistenciaCurso(cursoId, valor)
    if (res.ok) {
      setListaActualizada(Boolean(valor))
      setCursos((prev) =>
        prev.map((c) => (c.id === cursoId ? { ...c, asistencia_actualizada: Boolean(valor) } : c))
      )
    } else if (!silencioso) {
      setErrorMsg(res.errorMsg || 'No se pudo guardar el estado de la lista de asistencia.')
    }
    setGuardandoListaEstado(false)
  }

  async function marcarAsistencia(insId, valor) {
    setGuardandoId(insId)
    setErrorMsg('')
    const { error } = await supabase
      .from('inscripciones')
      .update({ asistencia_aprobada: valor })
      .eq('id', insId)
    if (error) {
      setErrorMsg('No se pudo actualizar la asistencia: ' + error.message)
    } else {
      const siguienteLista = inscritos.map((i) => (i.id === insId ? { ...i, asistencia_aprobada: valor } : i))
      setInscritos(siguienteLista)

      // Si todos los participantes activos ya fueron evaluados (Activo / No Activo),
      // marcamos automáticamente la lista de asistencia del curso como actualizada.
      const activosSig = siguienteLista.filter((i) => i.estado === 'activo')
      const sinRevisarSig = activosSig.filter(
        (i) => i.asistencia_aprobada !== true && i.asistencia_aprobada !== false
      ).length
      if (activosSig.length > 0 && sinRevisarSig === 0 && !listaActualizada) {
        await cambiarEstadoListaCurso(true, true)
      }
    }
    setGuardandoId(null)
  }

  async function cancelarInscripcion(ins) {
    if (!confirm(`¿Cancelar la inscripción de ${ins.docentes?.nombre_completo} en este curso?`)) return
    setGuardandoId(ins.id)
    setErrorMsg('')
    const { error } = await supabase
      .from('inscripciones')
      .update({ estado: 'cancelado', fecha_cancelacion: new Date().toISOString() })
      .eq('id', ins.id)
    if (error) {
      setErrorMsg('No se pudo cancelar la inscripción: ' + error.message)
    } else {
      setInscritos((prev) => prev.map((i) => (i.id === ins.id ? { ...i, estado: 'cancelado' } : i)))
    }
    setGuardandoId(null)
  }

  const cursoSeleccionado = cursos.find((c) => c.id === cursoId)
  const inscritosActivos = inscritos.filter((i) => i.estado === 'activo')
  const aprobadosCount = inscritosActivos.filter((i) => i.asistencia_aprobada === true).length
  const evaluadosCount = inscritosActivos.filter(
    (i) => i.asistencia_aprobada === true || i.asistencia_aprobada === false
  ).length

  const conteoFolios = {}
  inscritos.forEach((i) => {
    const f = String(i.folio_personal || '').trim()
    if (f) conteoFolios[f] = (conteoFolios[f] || 0) + 1
  })
  const hayFoliosDuplicadosOFaltantes =
    inscritos.length > 0 &&
    inscritos.some((i) => {
      const f = String(i.folio_personal || '').trim()
      return (i.estado === 'activo' && !f) || (f && conteoFolios[f] > 1)
    })

  async function corregirFoliosConsecutivos() {
    if (!cursoId || !cursoSeleccionado?.folio) return
    if (
      !confirm(
        `Se reasignarán folios consecutivos (${cursoSeleccionado.folio}-01 en adelante) a las inscripciones de "${cursoSeleccionado.nombre}".\n\n¿Continuar?`
      )
    ) {
      return
    }
    setCorrigiendoFolios(true)
    setAvisoFolios(null)

    const { data, error } = await supabase.rpc('corregir_folios_curso', {
      p_curso_id: cursoId,
      p_solo_si_hay_duplicados: false,
    })

    if (!error && data?.ok) {
      await cargarInscritos(cursoId)
      setCorrigiendoFolios(false)
      setAvisoFolios({
        ok: true,
        texto: `✅ Se asignaron folios consecutivos del 01 al ${String(data.actualizados).padStart(2, '0')} correctamente.`,
      })
      return
    }

    // Respaldo directo si aún no se ejecuta supabase/fix_folios_inscripciones.sql
    const ordenados = [...inscritos].sort((a, b) => {
      const estA = a.estado === 'activo' ? 0 : 1
      const estB = b.estado === 'activo' ? 0 : 1
      if (estA !== estB) return estA - estB
      const fA = a.fecha_inscripcion || ''
      const fB = b.fecha_inscripcion || ''
      if (fA !== fB) return fA < fB ? -1 : 1
      return String(a.id).localeCompare(String(b.id))
    })

    for (let idx = 0; idx < ordenados.length; idx += 1) {
      const nuevoFolio = `${cursoSeleccionado.folio}-${String(idx + 1).padStart(2, '0')}`
      const { error: errUpd } = await supabase
        .from('inscripciones')
        .update({ folio_personal: nuevoFolio })
        .eq('id', ordenados[idx].id)
      if (errUpd) {
        setCorrigiendoFolios(false)
        setAvisoFolios({
          ok: false,
          texto: `No se pudieron actualizar los folios automáticamente (${errUpd.message}). Ejecuta supabase/fix_folios_inscripciones.sql en Supabase.`,
        })
        return
      }
    }

    await cargarInscritos(cursoId)
    setCorrigiendoFolios(false)
    setAvisoFolios({
      ok: true,
      texto: `✅ Folios actualizados del 01 al ${String(ordenados.length).padStart(2, '0')}. Recuerda ejecutar supabase/fix_folios_inscripciones.sql en Supabase para evitar nuevos -01 duplicados en futuras inscripciones.`,
    })
  }

  return (
    <div className="bg-white rounded-2xl border border-itd-navy/10 shadow-sm p-6 sm:p-8">
      <div className="flex items-center gap-2 mb-1">
        <h2 className="font-display text-xl font-semibold text-itd-navy">
          Revisión de Asistencia
        </h2>
        {!esSuperAdmin && miDepartamento && (
          <span className="bg-emerald-100 text-emerald-800 text-[11px] font-bold px-2.5 py-0.5 rounded-full border border-emerald-300">
            {miDepartamento}
          </span>
        )}
      </div>
      <p className="text-sm text-itd-navyDark/60 mb-6">
        Marca qué docentes acreditaron el curso según tu lista de asistencia. Esto habilita su
        constancia y se contabiliza en las estadísticas.
      </p>

      <div className="grid sm:grid-cols-2 gap-4 mb-6">
        <div>
          <label className="block text-sm font-medium text-itd-navyDark/80 mb-1">Convocatoria</label>
          <select
            value={convocatoriaId}
            onChange={(e) => setConvocatoriaId(e.target.value)}
            className="w-full rounded-lg border border-itd-navy/20 px-3 py-2 text-sm bg-white"
          >
            <option value="">-- Selecciona --</option>
            {convocatorias.map((c) => (
              <option key={c.id} value={c.id}>{c.nombre}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-sm font-medium text-itd-navyDark/80 mb-1">Curso</label>
          <select
            value={cursoId}
            onChange={(e) => setCursoId(e.target.value)}
            disabled={!convocatoriaId}
            className="w-full rounded-lg border border-itd-navy/20 px-3 py-2 text-sm bg-white disabled:opacity-50"
          >
            <option value="">-- Selecciona --</option>
            {cursos.map((c) => (
              <option key={c.id} value={c.id}>{c.folio} · {c.nombre}</option>
            ))}
          </select>
          {!esSuperAdmin && convocatoriaId && cursos.length === 0 && (
            <p className="text-xs text-itd-navyDark/40 mt-1">
              No hay cursos de tu departamento en esta convocatoria.
            </p>
          )}
        </div>
      </div>

      {cursoSeleccionado && (
        <div className="mb-4 space-y-3">
          <p className="text-xs text-itd-navyDark/50">
            {formatearRangoFechas(cursoSeleccionado.fecha_inicio, cursoSeleccionado.fecha_fin)} ·{' '}
            {cursoSeleccionado.semana}
          </p>

          {!cargando && (
            <div
              className={`rounded-xl border px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 ${
                listaActualizada
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-950'
                  : 'border-amber-200 bg-amber-50 text-amber-950'
              }`}
            >
              <div className="text-xs sm:text-sm">
                <p className="font-semibold">
                  {listaActualizada
                    ? '✅ Lista de asistencia actualizada para el instructor'
                    : '⏳ Lista de asistencia pendiente de confirmar para el instructor'}
                </p>
                <p className="text-xs opacity-80 mt-0.5">
                  {inscritosActivos.length === 0
                    ? 'Sin participantes activos registrados.'
                    : `${evaluadosCount} de ${inscritosActivos.length} participante(s) revisado(s) (${aprobadosCount} acreditado(s)). `}
                  {listaActualizada
                    ? 'El instructor ya cumple el candado de asistencia para descargar su reconocimiento (además debe subir sus evidencias).'
                    : 'Al terminar de pasar asistencia (o haciendo clic en el botón), se desbloquea el candado de asistencia del instructor.'}
                </p>
              </div>
              <div className="shrink-0">
                {listaActualizada ? (
                  <button
                    type="button"
                    onClick={() => cambiarEstadoListaCurso(false)}
                    disabled={guardandoListaEstado}
                    className="rounded-lg border border-emerald-400 bg-white hover:bg-emerald-100 text-emerald-900 px-3 py-1.5 text-xs font-semibold disabled:opacity-50 cursor-pointer"
                  >
                    {guardandoListaEstado ? 'Guardando…' : '🔒 Marcar como pendiente'}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => cambiarEstadoListaCurso(true)}
                    disabled={guardandoListaEstado}
                    className="rounded-lg bg-itd-navy hover:bg-itd-navyDark text-white px-3.5 py-2 text-xs font-semibold disabled:opacity-50 cursor-pointer"
                  >
                    {guardandoListaEstado ? 'Guardando…' : '✅ Confirmar lista de asistencia actualizada'}
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {errorMsg && (
        <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs sm:text-sm text-red-800">
          {errorMsg}
        </div>
      )}

      {avisoFolios && (
        <div
          className={`mb-4 rounded-xl border px-4 py-3 text-xs sm:text-sm ${
            avisoFolios.ok
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-red-200 bg-red-50 text-red-800'
          }`}
        >
          {avisoFolios.texto}
        </div>
      )}

      {hayFoliosDuplicadosOFaltantes && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3">
          <div className="text-xs sm:text-sm text-amber-950">
            <strong>⚠️ Se detectaron folios repetidos o pendientes</strong> en este curso. Puedes
            asignar números consecutivos del <strong>01</strong> en adelante.
          </div>
          <button
            type="button"
            onClick={corregirFoliosConsecutivos}
            disabled={corrigiendoFolios}
            className="rounded-lg bg-itd-navy px-3.5 py-2 text-xs font-semibold text-white hover:bg-itd-navyDark disabled:opacity-50"
          >
            {corrigiendoFolios ? 'Reasignando…' : '🔢 Asignar folios consecutivos (01..N)'}
          </button>
        </div>
      )}

      {cargando ? (
        <p className="text-center text-itd-navyDark/50 py-8">Cargando…</p>
      ) : cursoId && !errorMsg && inscritos.length === 0 ? (
        <p className="text-center text-itd-navyDark/50 py-8">
          Nadie se ha inscrito a este curso todavía.
        </p>
      ) : (
        <div className="space-y-2">
          {inscritos.map((ins) => {
            const folioTrim = String(ins.folio_personal || '').trim()
            const folioDuplicado = folioTrim && conteoFolios[folioTrim] > 1
            return (
              <div
                key={ins.id}
                className={`flex items-center justify-between rounded-lg border px-4 py-3 ${
                  ins.estado === 'cancelado'
                    ? 'border-gray-100 bg-gray-50 opacity-50'
                    : folioDuplicado
                      ? 'border-amber-300 bg-amber-50/40'
                      : 'border-itd-navy/10'
                }`}
              >
                <div>
                  <p className="text-sm font-medium text-itd-navyDark">
                    {ins.docentes?.nombre_completo}
                    {ins.estado === 'cancelado' && (
                      <span className="ml-2 text-xs text-itd-guinda font-normal">(canceló)</span>
                    )}
                  </p>
                  <p className="text-xs text-itd-navyDark/50">
                    {ins.docentes?.departamento} ·{' '}
                    <span className={folioDuplicado ? 'font-semibold text-amber-800' : ''}>
                      Folio {ins.folio_personal || 'Sin asignar'}
                    </span>
                  </p>
                </div>

              {ins.estado === 'activo' && (
                <div className="flex gap-2">
                  <button
                    onClick={() => marcarAsistencia(ins.id, true)}
                    disabled={guardandoId === ins.id}
                    className={`rounded-lg px-3 py-1.5 text-xs font-medium border transition-colors ${
                      ins.asistencia_aprobada
                        ? 'bg-green-600 text-white border-green-600'
                        : 'border-green-600/30 text-green-700 hover:bg-green-50'
                    }`}
                  >
                    Activo
                  </button>
                  <button
                    onClick={() => marcarAsistencia(ins.id, false)}
                    disabled={guardandoId === ins.id}
                    className={`rounded-lg px-3 py-1.5 text-xs font-medium border transition-colors ${
                      ins.asistencia_aprobada === false
                        ? 'bg-itd-guinda text-white border-itd-guinda'
                        : 'border-itd-guinda/30 text-itd-guinda hover:bg-itd-guinda/5'
                    }`}
                  >
                    No Activo
                  </button>
                  <button
                    onClick={() => cancelarInscripcion(ins)}
                    disabled={guardandoId === ins.id}
                    className="rounded-lg px-3 py-1.5 text-xs font-medium border border-gray-300 text-gray-500 hover:bg-gray-50"
                  >
                    Cancelar
                  </button>
                </div>
              )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}