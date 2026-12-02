// src/components/AdminPreregistro.jsx
import { useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabaseClient'
import { descargarCriteriosInstructor } from '../lib/criteriosInstructor'
import { descargarOficioRegistro } from '../lib/oficio'
import { formatearRangoFechas } from '../lib/formatoFechas'
import { buscarCursoAsociado, resolverFechasPreregistro } from '../lib/preregistroCursoMatch'

function etiquetaPeriodo(p) {
  if (p === 'PERIODO_1') return 'Periodo 1'
  if (p === 'PERIODO_2') return 'Periodo 2'
  return p || 'Sin periodo'
}

function esErrorColumnaInexistente(err) {
  if (!err) return false
  const msg = `${err.message || ''} ${err.details || ''} ${err.hint || ''}`.toLowerCase()
  return err.code === '42703' || err.code === 'PGRST204' || msg.includes('column') || msg.includes('schema cache')
}

export default function AdminPreregistro({ onAprobar }) {
  const [lista, setLista] = useState(null)
  const [cursosAsociados, setCursosAsociados] = useState({})
  const [tipoSeleccionado, setTipoSeleccionado] = useState({})
  const [folioSeleccionado, setFolioSeleccionado] = useState({})
  const [anioFolio, setAnioFolio] = useState(new Date().getFullYear())
  const [mostrarAnioFolio, setMostrarAnioFolio] = useState(false)
  const [verAprobados, setVerAprobados] = useState(false)
  const [evaluaciones, setEvaluaciones] = useState({})
  const [convActiva, setConvActiva] = useState(null)
  const [aprobandoId, setAprobandoId] = useState(null)
  const folioCambioAnioRef = useRef(false)

  useEffect(() => {
    const hoy = new Date()
    const enZonaAmbigua = hoy.getMonth() + 1 >= 10
    setMostrarAnioFolio(enZonaAmbigua)
    setAnioFolio(enZonaAmbigua ? hoy.getFullYear() + 1 : hoy.getFullYear())
    cargar()
  }, [])

  useEffect(() => {
    if (lista) {
      sugerirFolios(anioFolio, lista.filter((i) => i.estado !== 'aprobado'), cursosAsociados)
    }
  }, [lista, anioFolio, cursosAsociados])

  async function cargar() {
    // 1. Cargar la convocatoria activa para fechas y folios
    const { data: conv } = await supabase
      .from('convocatorias')
      .select('*')
      .eq('activo', true)
      .order('fecha_inicio', { ascending: true })
      .limit(1)
      .maybeSingle()
    setConvActiva(conv)

    // 2. Cargar preregistros, cursos existentes y evaluaciones en paralelo
    const [{ data }, { data: cursosData }, { data: evalData }] = await Promise.all([
      supabase
        .from('preregistro_cursos')
        .select('*, docentes(nombre_completo, email, departamento)')
        .order('created_at', { ascending: false }),
      supabase
        .from('cursos')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(500),
      supabase.from('evaluaciones_instructores').select('*'),
    ])

    const preregistros = data || []
    const cursosLista = cursosData || []

    const mapaCursos = {}
    preregistros.forEach((item) => {
      const asociado = buscarCursoAsociado(item, cursosLista, conv?.id)
      if (asociado) mapaCursos[item.id] = asociado
    })
    setCursosAsociados(mapaCursos)

    // Pre-poblar tipo para propuestas editadas que ya tenían tipo asignado
    setTipoSeleccionado((prev) => {
      const next = { ...prev }
      preregistros.forEach((item) => {
        const tipoPrevio = item.tipo || mapaCursos[item.id]?.tipo
        if (!next[item.id] && tipoPrevio) {
          next[item.id] = tipoPrevio
        }
      })
      return next
    })

    const mapaEval = {}
    ;(evalData || []).forEach((ev) => { mapaEval[ev.preregistro_id] = ev })
    setEvaluaciones(mapaEval)
    setLista(preregistros)
  }

  async function sugerirFolios(anio, pendientesActuales, mapaCursos = {}) {
    const { data: base } = await supabase.rpc('siguiente_folio_curso', { anio })
    const match = base?.match(/TNM-054-(\d{2})-(\d{4})/)
    let n = match ? parseInt(match[1], 10) : 1

    const nuevos = {}
    pendientesActuales.forEach((item) => {
      const folioExistente = item.folio_asignado || mapaCursos[item.id]?.folio
      if (folioExistente) {
        // Conserva el folio previamente asignado sin gastar folio nuevo
        nuevos[item.id] = folioExistente
      } else if (match) {
        nuevos[item.id] = `TNM-054-${String(n).padStart(2, '0')}-${anio}`
        n += 1
      }
    })

    setFolioSeleccionado((prev) => {
      const resultado = { ...nuevos }
      pendientesActuales.forEach((item) => {
        const folioExistente = item.folio_asignado || mapaCursos[item.id]?.folio
        if (folioExistente) {
          resultado[item.id] = folioExistente
        } else if (prev[item.id] && !folioCambioAnioRef.current) {
          resultado[item.id] = prev[item.id]
        }
      })
      folioCambioAnioRef.current = false
      return resultado
    })
  }

  function cambiarAnioFolio(anio) {
    folioCambioAnioRef.current = true
    setAnioFolio(anio)
  }

  async function borrar(item) {
    if (!confirm(`¿Borrar la propuesta "${item.curso}"?`)) return
    await supabase.from('preregistro_cursos').delete().eq('id', item.id)
    cargar()
  }

  async function devolverARevision(item) {
    if (!confirm(`¿Devolver "${item.curso}" a Pendientes de revisar para permitir edición/re-aprobación?`)) return
    const cursoAsoc = cursosAsociados[item.id]
    const payloadExt = {
      estado: 'pendiente',
      ...(cursoAsoc?.folio ? { folio_asignado: cursoAsoc.folio } : {}),
      ...(cursoAsoc?.id ? { curso_id: cursoAsoc.id } : {}),
    }
    let resp = await supabase.from('preregistro_cursos').update(payloadExt).eq('id', item.id)
    if (resp.error && esErrorColumnaInexistente(resp.error)) {
      resp = await supabase.from('preregistro_cursos').update({ estado: 'pendiente' }).eq('id', item.id)
    }
    if (resp.error) {
      alert('No se pudo devolver a revisión: ' + resp.error.message)
      return
    }
    cargar()
  }

  async function aprobar(item) {
    const tipo = tipoSeleccionado[item.id] || item.tipo || cursosAsociados[item.id]?.tipo
    if (!tipo) {
      alert('Antes de aprobar, elige si es tipo Docente o Profesional.')
      return
    }
    const folio = (folioSeleccionado[item.id] || item.folio_asignado || cursosAsociados[item.id]?.folio || '').trim()
    if (!folio) {
      alert('Antes de aprobar, confirma el folio del curso.')
      return
    }

    if (!convActiva) {
      alert('No hay una convocatoria activa para asignar este curso.')
      return
    }

    setAprobandoId(item.id)

    try {
      // Buscar si ya existe un curso asociado (para re-aprobación conservando el mismo folio)
      let cursoDestino = cursosAsociados[item.id] || null
      let cursoDestinoId = item.curso_id || cursoDestino?.id || null

      if (!cursoDestinoId && folio) {
        const { data: porFolio } = await supabase
          .from('cursos')
          .select('*')
          .eq('folio', folio)
          .maybeSingle()
        if (porFolio) {
          cursoDestino = porFolio
          cursoDestinoId = porFolio.id
        }
      }

      const fechaInicioPeriodo = item.periodo === 'PERIODO_2' ? convActiva.periodo2_inicio : convActiva.periodo1_inicio
      const fechaFinPeriodo = item.periodo === 'PERIODO_2' ? convActiva.periodo2_fin : convActiva.periodo1_fin

      // Prioridad de fechas:
      // 1) Fechas personalizadas guardadas en el preregistro editado
      // 2) Fechas personalizadas que ya tenía el curso en Convocatorias (si conserva el mismo periodo)
      // 3) Fechas del periodo seleccionado en la convocatoria activa
      const fechaInicio =
        item.fecha_inicio ||
        (cursoDestino && cursoDestino.semana === item.periodo ? cursoDestino.fecha_inicio : null) ||
        fechaInicioPeriodo ||
        null
      const fechaFin =
        item.fecha_fin ||
        (cursoDestino && cursoDestino.semana === item.periodo ? cursoDestino.fecha_fin : null) ||
        fechaFinPeriodo ||
        null

      if (cursoDestinoId) {
        // Re-aprobación: actualizar el curso existente conservando su ID, folio, status y cupo
        const { error: errorUpdateCurso } = await supabase
          .from('cursos')
          .update({
            folio,
            semana: item.periodo || '',
            nombre: item.curso,
            objetivo: item.objetivo || '',
            instructor: item.docentes?.nombre_completo || cursoDestino?.instructor || '',
            departamento: item.dirigido_a || item.docentes?.departamento || '',
            fecha_inicio: fechaInicio,
            fecha_fin: fechaFin,
            horas: item.duracion_horas || '',
            horario: item.horario || '',
            tipo,
          })
          .eq('id', cursoDestinoId)

        if (errorUpdateCurso) {
          alert('No se pudo actualizar el curso existente: ' + errorUpdateCurso.message)
          return
        }
      } else {
        // Curso nuevo: insertar registro en `cursos`
        const { data: cursoCreado, error: errorCurso } = await supabase
          .from('cursos')
          .insert({
            convocatoria_id: convActiva.id,
            folio,
            semana: item.periodo || '',
            nombre: item.curso,
            objetivo: item.objetivo || '',
            instructor: item.docentes?.nombre_completo || '',
            departamento: item.dirigido_a || item.docentes?.departamento || '',
            fecha_inicio: fechaInicio,
            fecha_fin: fechaFin,
            horas: item.duracion_horas || '',
            horario: item.horario || '',
            tipo,
            cupo_max: 30,
            status: 'borrador',
          })
          .select()
          .single()

        if (errorCurso) {
          alert('No se pudo crear el curso: ' + errorCurso.message)
          return
        }
        cursoDestinoId = cursoCreado?.id || null
      }

      const updateExt = {
        estado: 'aprobado',
        tipo,
        folio_asignado: folio,
        ...(cursoDestinoId ? { curso_id: cursoDestinoId } : {}),
      }
      let respPrereg = await supabase
        .from('preregistro_cursos')
        .update(updateExt)
        .eq('id', item.id)

      if (respPrereg.error && esErrorColumnaInexistente(respPrereg.error)) {
        respPrereg = await supabase
          .from('preregistro_cursos')
          .update({ estado: 'aprobado', tipo })
          .eq('id', item.id)
      }

      if (respPrereg.error) {
        alert('El curso se actualizó, pero hubo un error al marcar el preregistro como aprobado: ' + respPrereg.error.message)
      }

      cargar()
    } finally {
      setAprobandoId(null)
    }
  }

  // Genera URL pública para abrir PDFs subidos a Storage
  function obtenerUrlArchivo(registroId, nombreArchivo) {
    const { data } = supabase.storage
      .from('documentos_preregistro')
      .getPublicUrl(`${registroId}/${nombreArchivo}`)
    return data.publicUrl
  }

  const pendientes = lista ? lista.filter((i) => i.estado !== 'aprobado') : []
  const aprobados = lista ? lista.filter((i) => i.estado === 'aprobado') : []

  return (
    <div className="bg-white rounded-2xl border border-itd-navy/10 shadow-sm p-6 sm:p-8">
      <h2 className="font-display text-xl font-semibold text-itd-navy mb-1">Revisión de Propuestas (Preregistros)</h2>
      <p className="text-sm text-itd-navyDark/60 mb-6">
        Aquí revisas que los Jefes hayan llenado correctamente la información. Puedes abrir los 4 documentos finales para validar. Si todo está bien, asigna Tipo y aprueba el curso. Si un oficio fue editado tras aprobarse, conservará automáticamente su folio asignado.
      </p>

      <h3 className="text-sm font-semibold text-itd-navyDark/70 mb-3">
        Pendientes de revisar {lista && `(${pendientes.length})`}
      </h3>

      {mostrarAnioFolio && pendientes.length > 0 && (
        <div className="flex items-center gap-2 mb-4 text-xs text-itd-navyDark/60">
          <span>Año del folio para cursos nuevos:</span>
          <select value={anioFolio} onChange={(e) => cambiarAnioFolio(Number(e.target.value))} className="rounded-lg border border-itd-navy/20 px-2 py-1 text-xs">
            <option value={new Date().getFullYear()}>{new Date().getFullYear()}</option>
            <option value={new Date().getFullYear() + 1}>{new Date().getFullYear() + 1}</option>
          </select>
        </div>
      )}

      {!lista ? (
        <p className="text-center text-itd-navyDark/50 py-6">Cargando…</p>
      ) : pendientes.length === 0 ? (
        <p className="text-sm text-itd-navyDark/40 py-2">No hay propuestas pendientes.</p>
      ) : (
        <div className="space-y-3">
          {pendientes.map((item) => {
            const cursoAsociado = cursosAsociados[item.id] || null
            const folioConservado = item.folio_asignado || cursoAsociado?.folio || null
            const esReaprobacion = Boolean(folioConservado)
            const { fechaInicio, fechaFin } = resolverFechasPreregistro(item, cursoAsociado, convActiva)
            const rangoFechas = fechaInicio && fechaFin ? formatearRangoFechas(fechaInicio, fechaFin) : null
            const itemParaOficio = {
              ...item,
              fecha_inicio: fechaInicio,
              fecha_fin: fechaFin,
            }

            return (
              <div key={item.id} className={`rounded-xl border p-4 ${esReaprobacion ? 'border-blue-300 bg-blue-50/20' : 'border-itd-navy/10'}`}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold text-itd-navyDark">{item.curso}</p>
                    <p className="text-xs text-itd-navyDark/60 mt-1 flex flex-wrap items-center gap-2">
                      <span>{etiquetaPeriodo(item.periodo)}</span>
                      {rangoFechas && (
                        <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-medium">
                          📅 {rangoFechas}
                        </span>
                      )}
                      {item.duracion_horas && <span>· {item.duracion_horas} hrs</span>}
                      {item.oficio_no && <span>· Oficio No. {String(item.oficio_no).split('/')[0].trim()}</span>}
                    </p>
                    <p className="text-xs text-itd-navyDark/50 mt-1">
                      Jefe Propuso: <strong>{item.docentes?.nombre_completo}</strong>
                    </p>
                  </div>
                  {esReaprobacion && (
                    <span className="text-[11px] font-bold bg-blue-100 text-blue-800 border border-blue-200 px-2.5 py-1 rounded-full">
                      🔄 Editado · Conserva folio {folioConservado}
                    </span>
                  )}
                </div>

                {/* ===== DOCUMENTOS PARA REVISIÓN DEL ADMIN ===== */}
                <div className="mt-4 p-3 bg-itd-sand/20 rounded-lg border border-itd-navy/5">
                  <p className="text-xs font-semibold text-itd-navyDark/70 mb-2">Documentos del Instructor:</p>
                  
                  <div className="flex flex-wrap gap-2">
                    <a href={obtenerUrlArchivo(item.id, '1_cvu_instructor.pdf')} target="_blank" rel="noreferrer" className="text-xs text-blue-600 bg-blue-50 border border-blue-200 px-3 py-1.5 rounded-lg hover:bg-blue-100 transition">
                      📄 Ver CVU (PDF Subido)
                    </a>
                    <a href={obtenerUrlArchivo(item.id, '2_ficha_tecnica.pdf')} target="_blank" rel="noreferrer" className="text-xs text-blue-600 bg-blue-50 border border-blue-200 px-3 py-1.5 rounded-lg hover:bg-blue-100 transition">
                      📄 Ver Ficha Técnica (PDF Subido)
                    </a>

                    {item.oficio_no && convActiva && (
                      <button onClick={() => descargarOficioRegistro(itemParaOficio, convActiva)} className="text-xs text-purple-700 bg-purple-50 border border-purple-200 px-3 py-1.5 rounded-lg hover:bg-purple-100 transition cursor-pointer">
                        📄 Descargar Oficio Generado
                      </button>
                    )}

                    {evaluaciones[item.id] ? (
                      <button onClick={() => descargarCriteriosInstructor(evaluaciones[item.id])} className="text-xs text-green-700 bg-green-50 border border-green-200 px-3 py-1.5 rounded-lg hover:bg-green-100 transition cursor-pointer">
                        📄 Descargar Criterios Evaluados
                      </button>
                    ) : (
                      <span className="text-xs text-red-500 font-medium px-2 py-1.5 bg-red-50 rounded-lg border border-red-100">
                        ⚠️ El jefe aún no evalúa los criterios
                      </span>
                    )}
                  </div>
                </div>
                {/* ==================================================== */}

                <div className="flex flex-wrap items-center gap-2 mt-4 pt-3 border-t border-itd-navy/10">
                  <select value={tipoSeleccionado[item.id] || ''} onChange={(e) => setTipoSeleccionado({ ...tipoSeleccionado, [item.id]: e.target.value })} className="rounded-lg border border-itd-navy/20 px-2 py-1.5 text-xs">
                    <option value="">Tipo…</option>
                    <option value="Docente">Docente</option>
                    <option value="Profesional">Profesional</option>
                  </select>
                  <input
                    value={folioSeleccionado[item.id] || ''}
                    onChange={(e) => setFolioSeleccionado({ ...folioSeleccionado, [item.id]: e.target.value })}
                    placeholder="Folio…"
                    className={`rounded-lg border px-2 py-1.5 text-xs w-40 font-mono ${
                      esReaprobacion
                        ? 'border-blue-300 bg-blue-50 text-blue-900 font-bold'
                        : 'border-itd-navy/20'
                    }`}
                    title={esReaprobacion ? 'Folio asignado previamente (se conserva al re-aprobar)' : 'Folio asignado al curso'}
                  />
                  
                  <button
                    onClick={() => aprobar(item)}
                    disabled={!evaluaciones[item.id] || aprobandoId === item.id}
                    title={!evaluaciones[item.id] ? 'El jefe debe llenar la evaluación de criterios primero' : ''}
                    className="rounded-lg bg-itd-navy text-white px-3 py-1.5 text-xs font-medium hover:bg-itd-navyDark disabled:opacity-50 cursor-pointer"
                  >
                    {aprobandoId === item.id
                      ? 'Guardando…'
                      : esReaprobacion
                        ? 'Re-aprobar y actualizar curso →'
                        : 'Aprobar y crear curso →'}
                  </button>

                  <button onClick={() => borrar(item)} className="text-xs text-red-600 hover:underline ml-auto cursor-pointer">
                    Borrar
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {aprobados.length > 0 && (
        <div className="mt-8 border-t border-itd-navy/10 pt-4">
          <button onClick={() => setVerAprobados((v) => !v)} className="text-xs text-itd-navyDark/50 hover:underline cursor-pointer">
            {verAprobados ? 'Ocultar' : 'Ver'} ya aprobados ({aprobados.length})
          </button>
          {verAprobados && (
            <div className="mt-3 space-y-1.5">
              {aprobados.map((item) => {
                const folioItem = item.folio_asignado || cursosAsociados[item.id]?.folio
                return (
                  <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 text-xs text-itd-navyDark/60 py-1.5 border-b border-slate-100">
                    <span>
                      <strong className="text-itd-navyDark">{item.curso}</strong> · {item.docentes?.nombre_completo} · {item.tipo}
                      {folioItem && (
                        <span className="ml-2 font-mono text-[11px] bg-slate-100 px-1.5 py-0.5 rounded text-itd-navy">
                          {folioItem}
                        </span>
                      )}
                    </span>
                    <div className="flex items-center gap-3">
                      <button onClick={() => devolverARevision(item)} className="text-blue-700 hover:underline cursor-pointer">
                        Devolver a revisión
                      </button>
                      <button onClick={() => borrar(item)} className="text-red-600 hover:underline cursor-pointer">
                        Borrar
                      </button>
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