import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabaseClient'
import { obtenerHistorialDocente, obtenerResumenNoTerminadosGlobal } from '../lib/historial'
import { descargarKardexPDF } from '../lib/kardex'
import { descargarConstancia } from '../lib/constancias'
import { dividirCoInstructores, esInstructorEnCampo } from '../lib/instructores'
import { formatearRangoFechas } from '../lib/formatoFechas'

// Quita acentos y pasa a minúsculas, para que "jose", "José" y "JOSÉ"
// encuentren lo mismo al buscar.
function normalizar(texto) {
  return (texto || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
}

function resumenDeDocente(doc, mapaResumen) {
  if (!mapaResumen) return null
  const porId = mapaResumen.porDocenteId?.[doc.id]
  const porCorreo = doc.email ? mapaResumen.porEmail?.[doc.email.toLowerCase().trim()] : null
  if (!porId && !porCorreo) return null
  return {
    totalInscritos: (porId?.totalInscritos || 0) + (porCorreo?.totalInscritos || 0),
    acreditados: (porId?.acreditados || 0) + (porCorreo?.acreditados || 0),
    noTerminados: (porId?.noTerminados || 0) + (porCorreo?.noTerminados || 0),
    cancelados: (porId?.cancelados || 0) + (porCorreo?.cancelados || 0),
    sinAcreditar: (porId?.sinAcreditar || 0) + (porCorreo?.sinAcreditar || 0),
    enCurso: (porId?.enCurso || 0) + (porCorreo?.enCurso || 0),
  }
}

export default function AdminBuscarDocente({ esSuperAdmin = false }) {
  const [busqueda, setBusqueda] = useState('')
  const [todosDocentes, setTodosDocentes] = useState([])
  const [cargandoLista, setCargandoLista] = useState(true)
  const [mapaResumenGlobal, setMapaResumenGlobal] = useState(null)
  const [cargandoResumenGlobal, setCargandoResumenGlobal] = useState(false)
  const [soloConNoTerminados, setSoloConNoTerminados] = useState(false)

  const [docenteSel, setDocenteSel] = useState(null)
  const [historial, setHistorial] = useState([])
  const [cursosComoInstructor, setCursosComoInstructor] = useState([])
  const [cargandoHistorial, setCargandoHistorial] = useState(false)
  const [filtroHistorial, setFiltroHistorial] = useState('todos') // 'todos' | 'acreditados' | 'no_terminados'
  const [generandoId, setGenerandoId] = useState(null)

  // Trae la lista de docentes una sola vez; la búsqueda después es
  // instantánea, filtrando en el navegador conforme se escribe.
  useEffect(() => {
    supabase
      .from('docentes')
      .select('*')
      .order('nombre_completo')
      .then(({ data }) => {
        setTodosDocentes(data || [])
        setCargandoLista(false)
      })
  }, [])

  // Solo para Superadministrador: carga el mapa global de cursos acreditados vs. no terminados
  useEffect(() => {
    if (!esSuperAdmin) {
      setMapaResumenGlobal(null)
      setSoloConNoTerminados(false)
      return
    }
    let cancelado = false
    setCargandoResumenGlobal(true)
    obtenerResumenNoTerminadosGlobal()
      .then((res) => {
        if (!cancelado) setMapaResumenGlobal(res)
      })
      .finally(() => {
        if (!cancelado) setCargandoResumenGlobal(false)
      })
    return () => {
      cancelado = true
    }
  }, [esSuperAdmin])

  const docentesConNoTerminadosCount = useMemo(() => {
    if (!esSuperAdmin || !mapaResumenGlobal) return 0
    return todosDocentes.reduce((acc, doc) => {
      const r = resumenDeDocente(doc, mapaResumenGlobal)
      return acc + (r && r.noTerminados > 0 ? 1 : 0)
    }, 0)
  }, [esSuperAdmin, mapaResumenGlobal, todosDocentes])

  const q = normalizar(busqueda.trim())
  const resultados = useMemo(() => {
    if (esSuperAdmin && soloConNoTerminados) {
      return todosDocentes
        .filter((doc) => {
          const r = resumenDeDocente(doc, mapaResumenGlobal)
          if (!r || r.noTerminados <= 0) return false
          if (q.length === 0) return true
          return normalizar(doc.nombre_completo).includes(q) || normalizar(doc.email).includes(q)
        })
        .slice(0, 60)
    }

    if (q.length < 2) return []
    return todosDocentes
      .filter((doc) => normalizar(doc.nombre_completo).includes(q) || normalizar(doc.email).includes(q))
      .slice(0, 20)
  }, [esSuperAdmin, soloConNoTerminados, q, todosDocentes, mapaResumenGlobal])

  async function seleccionarDocente(doc) {
    setDocenteSel(doc)
    setFiltroHistorial('todos')
    setCargandoHistorial(true)
    const [datos, { data: cursosData }] = await Promise.all([
      obtenerHistorialDocente(doc.id, doc.email),
      supabase
        .from('cursos')
        .select('id, folio, nombre, instructor, departamento, fecha_inicio, fecha_fin, horas, tipo, status, convocatorias(nombre, mes, anio, fecha_inicio)')
        .not('instructor', 'is', null)
        .order('fecha_inicio', { ascending: false })
        .limit(2000),
    ])
    setHistorial(datos)
    setCursosComoInstructor(
      (cursosData || []).filter(
        (c) => c.status !== 'borrador' && esInstructorEnCampo(c.instructor, doc.nombre_completo)
      )
    )
    setCargandoHistorial(false)
  }

  async function descargarReconocimientoInstructor(curso) {
    const key = `rec_inst_${curso.id}`
    setGenerandoId(key)
    try {
      const conv = curso?.convocatorias
      await descargarConstancia('reconocimiento', {
        docenteId: docenteSel.id,
        cursoId: curso.id,
        nombreCompleto: docenteSel.nombre_completo,
        curso: curso.nombre,
        fechaInicio: curso.fecha_inicio,
        fechaFin: curso.fecha_fin,
        convocatoriaNombre: conv?.nombre,
        convocatoriaMes: conv?.mes,
        convocatoriaAnio: conv?.anio,
        horas: curso.horas,
        departamento: curso.departamento || docenteSel.departamento,
        folioPersonal: curso.folio,
        tipo: curso.tipo,
      })
    } catch (err) {
      console.error(err)
      alert('No se pudo generar el reconocimiento: ' + err.message)
    } finally {
      setGenerandoId(null)
    }
  }

  async function generarConstancia(fila, tipoDocumento) {
    const key = fila.cursoId + tipoDocumento
    setGenerandoId(key)
    try {
      await descargarConstancia(tipoDocumento, {
        docenteId: docenteSel.id,
        cursoId: fila.cursoId,
        nombreCompleto: docenteSel.nombre_completo,
        curso: fila.curso,
        fechaInicio: fila.fechaInicio,
        fechaFin: fila.fechaFin,
        horas: fila.horas,
        departamento: fila.departamento,
        folioPersonal: fila.folio,
        tipo: fila.tipo,
      })
    } catch (err) {
      console.error(err)
      alert('No se pudo generar el documento: ' + err.message)
    }
    setGenerandoId(null)
  }

  const cursosAcreditados = useMemo(
    () => historial.filter((h) => h.terminadoSatisfactoriamente),
    [historial],
  )
  const cursosNoTerminados = useMemo(
    () => historial.filter((h) => h.noTerminado),
    [historial],
  )
  const cursosEnCurso = useMemo(
    () => historial.filter((h) => h.estatusKey === 'en_curso'),
    [historial],
  )

  const historialVisible = useMemo(() => {
    if (!esSuperAdmin) {
      return historial
    }
    if (filtroHistorial === 'acreditados') return cursosAcreditados
    if (filtroHistorial === 'no_terminados') return cursosNoTerminados
    return historial
  }, [esSuperAdmin, filtroHistorial, historial, cursosAcreditados, cursosNoTerminados])

  const conteoSinAcreditar = useMemo(
    () => cursosNoTerminados.filter((c) => c.estatusKey === 'no_acreditado').length,
    [cursosNoTerminados],
  )
  const conteoCancelados = useMemo(
    () => cursosNoTerminados.filter((c) => c.estatusKey === 'cancelado').length,
    [cursosNoTerminados],
  )

  return (
    <div className="bg-white rounded-2xl border border-itd-navy/10 shadow-sm p-6 sm:p-8">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
        <h2 className="font-display text-xl font-semibold text-itd-navy">
          Buscar Docente
        </h2>
        {esSuperAdmin && (
          <span className="inline-flex items-center gap-1 rounded-full bg-itd-guinda/10 border border-itd-guinda/20 px-2.5 py-0.5 text-[11px] font-semibold text-itd-guinda">
            Vista Superadministrador · Seguimiento completo
          </span>
        )}
      </div>
      <p className="text-sm text-itd-navyDark/60 mb-6">
        Busca por nombre o correo para ver el historial de cualquier docente, descargar su
        Kardex, o generarle una constancia directamente (por ejemplo, si viene a la oficina y no
        tiene acceso a su correo).
      </p>

      <div className="mb-6 space-y-3">
        <input
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
          placeholder="Escribe un nombre o correo (sin acentos, en cualquier mayúscula/minúscula)…"
          disabled={cargandoLista}
          className="w-full rounded-lg border border-itd-navy/20 px-3 py-2 text-sm disabled:opacity-50"
        />

        {esSuperAdmin && !docenteSel && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2.5">
            <label className="flex items-center gap-2.5 text-xs sm:text-sm font-medium text-amber-950 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={soloConNoTerminados}
                onChange={(e) => setSoloConNoTerminados(e.target.checked)}
                disabled={cargandoResumenGlobal || !mapaResumenGlobal}
                className="rounded border-amber-400 text-itd-guinda focus:ring-itd-guinda"
              />
              <span>
                Mostrar solo docentes con cursos inscritos que no terminaron satisfactoriamente
              </span>
            </label>
            <span className="text-xs font-semibold text-amber-900">
              {cargandoResumenGlobal
                ? 'Analizando inscripciones…'
                : `${docentesConNoTerminadosCount} docente(s) con cursos sin terminar`}
            </span>
          </div>
        )}

        {cargandoLista && (
          <p className="text-xs text-itd-navyDark/40 mt-1">Cargando lista de docentes…</p>
        )}
      </div>

      {!docenteSel && resultados.length > 0 && (
        <div className="space-y-2 mb-6">
          {resultados.map((doc) => {
            const resumen = esSuperAdmin ? resumenDeDocente(doc, mapaResumenGlobal) : null
            return (
              <button
                key={doc.id}
                onClick={() => seleccionarDocente(doc)}
                className="w-full text-left rounded-lg border border-itd-navy/10 px-4 py-3 hover:border-itd-navy/30 transition-colors"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-medium text-itd-navyDark">{doc.nombre_completo}</p>
                    <p className="text-xs text-itd-navyDark/50">
                      {doc.email} · {doc.departamento}
                    </p>
                  </div>

                  {esSuperAdmin && resumen && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {resumen.acreditados > 0 && (
                        <span className="rounded-md bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[11px] font-medium text-emerald-800">
                          ✓ {resumen.acreditados} acreditado{resumen.acreditados === 1 ? '' : 's'}
                        </span>
                      )}
                      {resumen.noTerminados > 0 ? (
                        <span
                          title={`Sin acreditar: ${resumen.sinAcreditar} · Cancelados: ${resumen.cancelados}`}
                          className="rounded-md bg-rose-50 border border-rose-200 px-2 py-0.5 text-[11px] font-semibold text-itd-guinda"
                        >
                          ⚠ {resumen.noTerminados} sin terminar
                        </span>
                      ) : resumen.totalInscritos > 0 ? (
                        <span className="rounded-md bg-slate-100 border border-slate-200 px-2 py-0.5 text-[11px] text-slate-600">
                          Sin pendientes
                        </span>
                      ) : null}
                    </div>
                  )}
                </div>
              </button>
            )
          })}
        </div>
      )}

      {!docenteSel && esSuperAdmin && soloConNoTerminados && !cargandoResumenGlobal && resultados.length === 0 && (
        <p className="text-center text-sm text-itd-navyDark/50 py-6">
          No se encontraron docentes con cursos sin terminar que coincidan con tu búsqueda.
        </p>
      )}

      {docenteSel && (
        <div>
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 mb-4 rounded-lg bg-itd-navy/5 px-4 py-3">
            <div>
              <p className="text-sm font-semibold text-itd-navyDark">{docenteSel.nombre_completo}</p>
              <p className="text-xs text-itd-navyDark/50">{docenteSel.email}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {esSuperAdmin ? (
                <>
                  <button
                    onClick={() =>
                      descargarKardexPDF(docenteSel, cursosAcreditados, {
                        titulo: 'HISTORIAL DE CURSOS ACREDITADOS',
                        subtitulo: `Cursos terminados satisfactoriamente: ${cursosAcreditados.length}`,
                      })
                    }
                    className="rounded-lg bg-itd-navy text-white px-3 py-2 text-xs font-medium hover:bg-itd-navyDark whitespace-nowrap"
                  >
                    ⬇ Kardex Acreditados (PDF)
                  </button>
                  <button
                    onClick={() =>
                      descargarKardexPDF(docenteSel, cursosNoTerminados, {
                        titulo: 'REPORTE DE CURSOS NO TERMINADOS',
                        subtitulo: `Cursos inscritos que no terminaron satisfactoriamente: ${cursosNoTerminados.length}`,
                        incluirEstatus: true,
                        sufijoArchivo: '_No_Terminados',
                      })
                    }
                    disabled={cursosNoTerminados.length === 0}
                    className="rounded-lg bg-itd-guinda text-white px-3 py-2 text-xs font-medium hover:opacity-90 disabled:opacity-40 whitespace-nowrap"
                  >
                    ⬇ Kardex No Terminados ({cursosNoTerminados.length})
                  </button>
                  <button
                    onClick={() =>
                      descargarKardexPDF(docenteSel, historial, {
                        titulo: 'HISTORIAL COMPLETO DE CURSOS',
                        subtitulo: `Total: ${historial.length} · Acreditados: ${cursosAcreditados.length} · No terminados: ${cursosNoTerminados.length}`,
                        incluirEstatus: true,
                        sufijoArchivo: '_Completo',
                      })
                    }
                    className="rounded-lg border border-itd-navy/30 bg-white text-itd-navy px-3 py-2 text-xs font-medium hover:bg-itd-sand whitespace-nowrap"
                  >
                    ⬇ Kardex Completo c/ Estatus (PDF)
                  </button>
                </>
              ) : (
                <button
                  onClick={() => descargarKardexPDF(docenteSel, cursosAcreditados)}
                  className="rounded-lg bg-itd-navy text-white px-3 py-2 text-xs font-medium hover:bg-itd-navyDark whitespace-nowrap"
                >
                  ⬇ Kardex (PDF)
                </button>
              )}

              <button
                onClick={() => {
                  setDocenteSel(null)
                  setHistorial([])
                  setCursosComoInstructor([])
                  setBusqueda('')
                }}
                className="rounded-lg border border-itd-navy/20 text-itd-navyDark/70 px-3 py-2 text-xs font-medium hover:bg-itd-sand whitespace-nowrap"
              >
                Nueva búsqueda
              </button>
            </div>
          </div>

          {esSuperAdmin && !cargandoHistorial && historial.length > 0 && (
            <div className="mb-4 space-y-3">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="rounded-lg border border-itd-navy/10 bg-slate-50 px-3 py-2">
                  <p className="text-[11px] text-itd-navyDark/60">Total inscritos</p>
                  <p className="text-lg font-bold text-itd-navy">{historial.length}</p>
                </div>
                <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 px-3 py-2">
                  <p className="text-[11px] text-emerald-800">Terminó satisfactoriamente</p>
                  <p className="text-lg font-bold text-emerald-700">{cursosAcreditados.length}</p>
                </div>
                <div className="rounded-lg border border-rose-200 bg-rose-50/70 px-3 py-2">
                  <p className="text-[11px] text-itd-guinda">No terminó satisfactoriamente</p>
                  <p className="text-lg font-bold text-itd-guinda">{cursosNoTerminados.length}</p>
                  {cursosNoTerminados.length > 0 && (
                    <p className="text-[10px] text-itd-guinda/80">
                      {conteoSinAcreditar} sin acreditar · {conteoCancelados} cancelado(s)
                    </p>
                  )}
                </div>
                <div className="rounded-lg border border-amber-200 bg-amber-50/60 px-3 py-2">
                  <p className="text-[11px] text-amber-800">En curso / Pendiente</p>
                  <p className="text-lg font-bold text-amber-700">{cursosEnCurso.length}</p>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setFiltroHistorial('todos')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium border transition-colors ${
                    filtroHistorial === 'todos'
                      ? 'bg-itd-navy text-white border-itd-navy'
                      : 'border-itd-navy/15 text-itd-navyDark/70 hover:bg-slate-50'
                  }`}
                >
                  Todos ({historial.length})
                </button>
                <button
                  type="button"
                  onClick={() => setFiltroHistorial('acreditados')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium border transition-colors ${
                    filtroHistorial === 'acreditados'
                      ? 'bg-emerald-700 text-white border-emerald-700'
                      : 'border-emerald-200 text-emerald-800 hover:bg-emerald-50'
                  }`}
                >
                  ✓ Terminados ({cursosAcreditados.length})
                </button>
                <button
                  type="button"
                  onClick={() => setFiltroHistorial('no_terminados')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium border transition-colors ${
                    filtroHistorial === 'no_terminados'
                      ? 'bg-itd-guinda text-white border-itd-guinda'
                      : 'border-rose-200 text-itd-guinda hover:bg-rose-50'
                  }`}
                >
                  ⚠ No terminados ({cursosNoTerminados.length})
                </button>
              </div>
            </div>
          )}

          {!cargandoHistorial && cursosComoInstructor.length > 0 && (
            <div className="mb-5 rounded-xl border border-purple-200 bg-purple-50/50 p-4 space-y-2.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-purple-900 flex items-center gap-2">
                <span>👨‍🏫</span>
                <span>Reconocimientos como Instructor ({cursosComoInstructor.length})</span>
              </h3>
              <div className="space-y-2">
                {cursosComoInstructor.map((c) => {
                  const key = `rec_inst_${c.id}`
                  const coInstructores = dividirCoInstructores(c.instructor)
                  return (
                    <div
                      key={c.id}
                      className="rounded-lg border border-purple-200 bg-white px-4 py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2"
                    >
                      <div>
                        <p className="text-sm font-medium text-itd-navyDark">{c.nombre}</p>
                        <p className="text-xs text-itd-navyDark/60 mt-0.5">
                          Folio {c.folio} · {c.fecha_inicio && c.fecha_fin ? formatearRangoFechas(c.fecha_inicio, c.fecha_fin) : 'Sin fechas'} · {c.horas || 0} hrs
                          {coInstructores.length > 1 && (
                            <span className="ml-2 text-purple-700 font-medium">
                              · 👥 {coInstructores.length} instructores
                            </span>
                          )}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => descargarReconocimientoInstructor(c)}
                        disabled={generandoId === key}
                        className="shrink-0 rounded-lg bg-purple-700 hover:bg-purple-800 text-white px-3 py-1.5 text-xs font-semibold disabled:opacity-50 cursor-pointer"
                      >
                        {generandoId === key ? 'Generando…' : '⬇ Reconocimiento'}
                      </button>
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          {cargandoHistorial ? (
            <p className="text-center text-itd-navyDark/50 py-8">Cargando historial…</p>
          ) : historialVisible.length === 0 ? (
            <p className="text-center text-itd-navyDark/50 py-8">
              {esSuperAdmin && historial.length > 0
                ? 'No hay cursos en esta categoría.'
                : 'Sin cursos registrados como participante.'}
            </p>
          ) : (
            <div className="space-y-2">
              {historialVisible.map((fila, i) => {
                const esNoTerminado = esSuperAdmin && fila.noTerminado
                return (
                  <div
                    key={`${fila.origen || 'c'}-${fila.cursoId || fila.folio || i}-${i}`}
                    className={`rounded-lg border px-4 py-3 ${
                      esNoTerminado
                        ? 'border-rose-200 bg-rose-50/40'
                        : 'border-itd-navy/10'
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-medium text-itd-navyDark">
                            {fila.curso}
                            {!esSuperAdmin && fila.estado === 'cancelado' && (
                              <span className="ml-2 text-xs text-itd-guinda font-normal">(cancelado)</span>
                            )}
                          </p>

                          {esSuperAdmin && (
                            <>
                              {fila.estatusKey === 'acreditado' && (
                                <span className="rounded-md bg-emerald-100 text-emerald-800 border border-emerald-200 px-2 py-0.5 text-[11px] font-medium">
                                  ✓ Terminó satisfactoriamente
                                </span>
                              )}
                              {fila.estatusKey === 'no_acreditado' && (
                                <span className="rounded-md bg-rose-100 text-itd-guinda border border-rose-300 px-2 py-0.5 text-[11px] font-semibold">
                                  ✕ {fila.estatusEtiqueta}
                                </span>
                              )}
                              {fila.estatusKey === 'cancelado' && (
                                <span className="rounded-md bg-gray-100 text-itd-guinda border border-gray-300 px-2 py-0.5 text-[11px] font-semibold">
                                  🚫 Cancelado / Baja
                                </span>
                              )}
                              {fila.estatusKey === 'en_curso' && (
                                <span className="rounded-md bg-amber-100 text-amber-800 border border-amber-200 px-2 py-0.5 text-[11px] font-medium">
                                  ⏳ En curso / Pendiente
                                </span>
                              )}
                            </>
                          )}
                        </div>
                        <p className="text-xs text-itd-navyDark/50 mt-0.5">
                          {fila.anio || 'S/A'} · Folio {fila.folio || 'S/F'} · {fila.fechas || 'Sin fechas'} · {fila.horas || 0} hrs
                          {esSuperAdmin && fila.fechaCancelacion && (
                            <span className="ml-2 text-itd-guinda">
                              · Baja: {String(fila.fechaCancelacion).slice(0, 10)}
                            </span>
                          )}
                        </p>
                      </div>
                      {fila.cursoId && fila.asistenciaAprobada === true && fila.estado !== 'cancelado' && (
                        <div className="flex gap-2 shrink-0">
                          <button
                            onClick={() => generarConstancia(fila, 'constancia')}
                            disabled={generandoId === fila.cursoId + 'constancia'}
                            className="rounded-lg border border-itd-navy/20 text-itd-navy px-3 py-1.5 text-xs font-medium hover:bg-itd-sand disabled:opacity-50"
                          >
                            {generandoId === fila.cursoId + 'constancia' ? 'Generando…' : 'Constancia'}
                          </button>
                          <button
                            onClick={() => generarConstancia(fila, 'reconocimiento')}
                            disabled={generandoId === fila.cursoId + 'reconocimiento'}
                            className="rounded-lg border border-purple-300 text-purple-700 px-3 py-1.5 text-xs font-medium hover:bg-purple-50 disabled:opacity-50"
                          >
                            {generandoId === fila.cursoId + 'reconocimiento' ? 'Generando…' : 'Reconocimiento'}
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      )}
    </div>
  )
}