import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabaseClient'
import {
  buscarCursoAsociado,
  buscarPreregistroPorCurso,
  calcularFoliosLibres,
  esConvocatoriaExtemporanea,
  esPeriodoExtemporaneo,
  etiquetaPeriodoCorto,
  inferirPeriodoPorFechas,
  normalizarSemanaPeriodo,
  resolverFechasPreregistro,
  seleccionarConvocatoriaPrincipal,
} from '../lib/preregistroCursoMatch'
import { formatearRangoFechas } from '../lib/formatoFechas'
import { descargarOficioRegistro } from '../lib/oficio'
import { descargarCriteriosInstructor } from '../lib/criteriosInstructor'
import { imprimirExpedienteCompletoPDF } from '../lib/expedientePreregistro'
import {
  alternarCursoExternoAdmin,
  esErrorMigracionRegistroExterno,
  guardarConfigRegistroExternoAdmin,
  obtenerConfigRegistroExternoAdmin,
} from '../lib/registroExterno'
import EvaluacionInstructor from './EvaluacionInstructor'
import GestionInscritosCurso from './GestionInscritosCurso'
import ModalExpedientePDF from './ModalExpedientePDF'
import MultiInstructorInput from './MultiInstructorInput'
import RegistroExternoModal from './RegistroExternoModal'
import EvidenciasDrivePanel from './EvidenciasDrivePanel'
import { cargarCatalogoDocentesNombres, separarInstructores } from '../lib/instructores'

const STORAGE_UNDO_KEY = 'itd_ultimo_curso_eliminado'

function esErrorColumnaInexistente(err) {
  if (!err) return false
  const msg = `${err.message || ''} ${err.details || ''} ${err.hint || ''}`.toLowerCase()
  return err.code === '42703' || err.code === 'PGRST204' || msg.includes('column') || msg.includes('schema cache')
}

function leerUndoGuardado() {
  try {
    const raw = sessionStorage.getItem(STORAGE_UNDO_KEY)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

function guardarUndoStorage(data) {
  try {
    if (data) sessionStorage.setItem(STORAGE_UNDO_KEY, JSON.stringify(data))
    else sessionStorage.removeItem(STORAGE_UNDO_KEY)
  } catch {}
}

const TIPOS_CURSO = ['Docente', 'Profesional']

function formVacioConvocatoria() {
  return {
    nombre: '', anio: new Date().getFullYear(), mes: 1, fecha_inicio: '', fecha_fin: '',
    periodo1_inicio: '', periodo1_fin: '', periodo2_inicio: '', periodo2_fin: '',
  }
}

function formVacioConvocatoriaExtemporanea() {
  const hoy = new Date()
  const anioActual = hoy.getFullYear()
  const mesActual = hoy.getMonth() + 1
  const anioDestino = mesActual >= 10 ? anioActual + 1 : anioActual
  const inicioDefault = `${anioActual}-${String(mesActual).padStart(2, '0')}-01`
  const finDefault = mesActual >= 10 ? `${anioDestino}-01-31` : `${anioActual}-${String(mesActual).padStart(2, '0')}-28`
  return {
    nombre: mesActual >= 10
      ? `EXTEMPORÁNEA NOV-DIC ${anioActual} (PERIODO ENERO ${anioDestino})`
      : `EXTEMPORÁNEA ${anioActual}`,
    anio: anioDestino,
    mes: 1,
    fecha_inicio: inicioDefault,
    fecha_fin: finDefault,
    periodo1_inicio: '',
    periodo1_fin: '',
    periodo2_inicio: '',
    periodo2_fin: '',
  }
}

function formVacioCurso(convocatoriaId) {
  return {
    convocatoria_id: convocatoriaId,
    folio: '',
    semana: '',
    nombre: '',
    instructor: '',
    departamento: '',
    fecha_inicio: '',
    fecha_fin: '',
    horas: '',
    horario: '',
    tipo: 'Docente',
    cupo_max: 30,
    status: 'borrador', // 'borrador' = aprobado pero no visible para inscripción; 'activo' = publicado
    registro_externo_activo: false,
  }
}

const HORARIOS = ['09:00 A 15:00 HRS', '15:00 A 20:00 HRS']

export default function AdminConvocatorias({ prefill, onPrefillConsumido, esSuperAdmin = false }) {
  const [convocatorias, setConvocatorias] = useState([])
  const [cargando, setCargando] = useState(true)
  const [expandidaId, setExpandidaId] = useState(null)
  const [verInactivas, setVerInactivas] = useState(false)
  const [cursosPorConvocatoria, setCursosPorConvocatoria] = useState({})

  const [formConvocatoria, setFormConvocatoria] = useState(null) // null = cerrado; objeto = editando/creando
  const [formCurso, setFormCurso] = useState(null)
  const [gestionInscritosCursoId, setGestionInscritosCursoId] = useState(null)
  const [documentosCursoId, setDocumentosCursoId] = useState(null)
  const [preregistrosLista, setPreregistrosLista] = useState([])
  const [todosLosCursos, setTodosLosCursos] = useState([])
  const [evaluacionesPorPreregistro, setEvaluacionesPorPreregistro] = useState({})
  const [imprimiendoCursoId, setImprimiendoCursoId] = useState(null)
  const [expedienteModal, setExpedienteModal] = useState(null)
  const [ultimoCursoEliminado, setUltimoCursoEliminado] = useState(() => leerUndoGuardado())
  const [recuperandoCurso, setRecuperandoCurso] = useState(false)
  const [guardando, setGuardando] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')
  const [avisoMsg, setAvisoMsg] = useState('')
  const [anioFolio, setAnioFolio] = useState(new Date().getFullYear())
  const [mostrarAnioFolio, setMostrarAnioFolio] = useState(false)
  const [registroExternoHabilitado, setRegistroExternoHabilitado] = useState(false)
  const [migracionExternoPendiente, setMigracionExternoPendiente] = useState(false)
  const [guardandoConfigExterno, setGuardandoConfigExterno] = useState(false)
  const [actualizandoExternoCursoId, setActualizandoExternoCursoId] = useState(null)
  const [horarioPersonalizadoCurso, setHorarioPersonalizadoCurso] = useState(false)
  const [modalExternoPreviewAbierto, setModalExternoPreviewAbierto] = useState(false)
  const [enlaceExternoCopiado, setEnlaceExternoCopiado] = useState(false)
  const [editandoCupoExterno, setEditandoCupoExterno] = useState(null)
  const [editandoCupoCurso, setEditandoCupoCurso] = useState(null)
  const [editandoCriterios, setEditandoCriterios] = useState(null)
  const [docentesNombres, setDocentesNombres] = useState([])

  // Octubre a diciembre se lanza la convocatoria de enero del año siguiente,
  // así que en esos meses hay que poder elegir el año del folio. El resto
  // del año se usa el año actual sin preguntar.
  async function folioSugeridoPara(anio) {
    const { data } = await supabase.rpc('siguiente_folio_curso', { anio })
    return data || ''
  }

  async function regenerarFolio(anio) {
    const folio = await folioSugeridoPara(anio)
    setAnioFolio(anio)
    setFormCurso((prev) => (prev ? { ...prev, folio: folio || prev.folio } : prev))
  }

  useEffect(() => {
    cargarConvocatorias()
    cargarDocumentosVinculados()
    cargarConfigExterno()
    cargarCatalogoDocentesNombres().then(setDocentesNombres)
  }, [])

  async function cargarConfigExterno() {
    const cfg = await obtenerConfigRegistroExternoAdmin()
    setRegistroExternoHabilitado(cfg.habilitado)
    setMigracionExternoPendiente(cfg.migracionPendiente)
  }

  async function cargarDocumentosVinculados() {
    const [{ data: preregData }, { data: evalData }, { data: cursosData }] = await Promise.all([
      supabase
        .from('preregistro_cursos')
        .select('*, docentes(nombre_completo, email, departamento)')
        .order('created_at', { ascending: false }),
      supabase.from('evaluaciones_instructores').select('*'),
      supabase
        .from('cursos')
        .select('*')
        .limit(2000),
    ])
    setPreregistrosLista(preregData || [])
    setTodosLosCursos(cursosData || [])
    const mapaEval = {}
    ;(evalData || []).forEach((ev) => {
      mapaEval[ev.preregistro_id] = ev
    })
    setEvaluacionesPorPreregistro(mapaEval)

    // Sincronizar automáticamente el instructor real desde Criterios de Evaluación
    // cuando un curso aún tiene vacío el campo o conserva el nombre de quien registró el oficio
    const correcciones = []
    for (const c of cursosData || []) {
      const prereg = buscarPreregistroPorCurso(c, preregData || [])
      const ev = prereg ? mapaEval[prereg.id] : null
      const instructorEvaluacion = (ev?.instructor_nombre || '').trim()
      if (!instructorEvaluacion) continue
      const instructorActual = (c.instructor || '').trim().toUpperCase()
      const quienDioDeAlta = (prereg?.docentes?.nombre_completo || '').trim().toUpperCase()
      if (
        instructorEvaluacion.toUpperCase() !== instructorActual &&
        (!instructorActual || (quienDioDeAlta && instructorActual === quienDioDeAlta))
      ) {
        correcciones.push({ id: c.id, instructor: instructorEvaluacion })
      }
    }

    if (correcciones.length > 0) {
      await Promise.all(
        correcciones.map((item) =>
          supabase.from('cursos').update({ instructor: item.instructor }).eq('id', item.id)
        )
      )
      const mapaCorr = Object.fromEntries(correcciones.map((i) => [i.id, i.instructor]))
      setTodosLosCursos((prev) =>
        prev.map((c) => (mapaCorr[c.id] ? { ...c, instructor: mapaCorr[c.id] } : c))
      )
      setCursosPorConvocatoria((prev) => {
        const next = { ...prev }
        for (const convId of Object.keys(next)) {
          next[convId] = (next[convId] || []).map((c) =>
            mapaCorr[c.id] ? { ...c, instructor: mapaCorr[c.id] } : c
          )
        }
        return next
      })
    }
  }

  function obtenerUrlArchivo(registroId, nombreArchivo) {
    const { data } = supabase.storage
      .from('documentos_preregistro')
      .getPublicUrl(`${registroId}/${nombreArchivo}`)
    return data.publicUrl
  }

  function cerrarExpedienteModal() {
    if (expedienteModal?.blobUrl) {
      URL.revokeObjectURL(expedienteModal.blobUrl)
    }
    setExpedienteModal(null)
  }

  async function manejarImprimirTodosCurso(cursoId, itemParaOficio, evaluacion, folio) {
    setImprimiendoCursoId(cursoId)
    setErrorMsg('')
    try {
      const res = await imprimirExpedienteCompletoPDF({
        item: itemParaOficio,
        evaluacion,
        convocatoria: convocatorias.find((c) => c.id === itemParaOficio.convocatoria_id) || null,
        folio,
        modo: 'modal',
      })
      if (expedienteModal?.blobUrl) {
        URL.revokeObjectURL(expedienteModal.blobUrl)
      }
      setExpedienteModal(res)
    } catch (e) {
      setErrorMsg('No se pudo imprimir el expediente completo: ' + e.message)
    } finally {
      setImprimiendoCursoId(null)
    }
  }

  function construirItemParaOficio(curso, conv, preregistro, enEdicion = false) {
    const { fechaInicio, fechaFin } = resolverFechasPreregistro(preregistro, curso, conv)
    return {
      ...preregistro,
      convocatoria_id: conv?.id || curso.convocatoria_id,
      curso: curso.nombre || preregistro.curso,
      objetivo: curso.objetivo || preregistro.objetivo,
      duracion_horas: curso.horas || preregistro.duracion_horas,
      periodo: normalizarSemanaPeriodo(curso.semana || preregistro.periodo),
      fecha_inicio: curso.fecha_inicio || fechaInicio,
      fecha_fin: curso.fecha_fin || fechaFin,
      ...(enEdicion ? { updated_at: new Date().toISOString() } : {}),
    }
  }

  function renderExpedienteCurso(curso, conv, preregistro, enEdicion = false) {
    if (!preregistro && !curso?.id) return null
    if (!preregistro) {
      return (
        <div className={`rounded-xl border border-itd-navy/10 bg-itd-sand/20 p-3 space-y-2.5 ${enEdicion ? 'sm:col-span-2' : 'mt-1'}`}>
          <EvidenciasDrivePanel
            item={null}
            cursoAsociado={curso}
            convocatoria={conv}
            compact
          />
        </div>
      )
    }
    const ev = evaluacionesPorPreregistro[preregistro.id] || null
    const itemParaOficio = construirItemParaOficio(curso, conv, preregistro, enEdicion)
    const cursoClave = curso.id || preregistro.id

    return (
      <div className={`rounded-xl border border-itd-navy/10 bg-itd-sand/20 p-3 space-y-2.5 ${enEdicion ? 'sm:col-span-2' : 'mt-1'}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-semibold text-itd-navyDark/80">
            {enEdicion
              ? '🖨️ Documentos de este curso (con los datos actuales del formulario):'
              : 'Expediente del Curso (4 Documentos):'}
          </p>
          <button
            type="button"
            disabled={imprimiendoCursoId === cursoClave}
            onClick={() => manejarImprimirTodosCurso(cursoClave, itemParaOficio, ev, curso.folio || preregistro.folio_asignado)}
            className="text-xs font-bold text-white bg-[#1B396A] hover:bg-[#152e55] px-3 py-1.5 rounded-lg shadow-2xs transition-colors cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
          >
            <span>🖨️</span>
            <span>{imprimiendoCursoId === cursoClave ? 'Preparando PDF…' : 'Imprimir todos (4 docs)'}</span>
          </button>
        </div>

        <div className="flex flex-wrap gap-2">
          {preregistro.oficio_no && (
            <button
              type="button"
              onClick={() => descargarOficioRegistro(itemParaOficio, conv)}
              className="text-xs text-purple-700 bg-purple-50 border border-purple-200 px-3 py-1.5 rounded-lg hover:bg-purple-100 transition cursor-pointer"
            >
              📄 1. Oficio de Registro
            </button>
          )}
          {ev ? (
            <div className="inline-flex items-center rounded-lg border border-green-200 bg-green-50 overflow-hidden">
              <button
                type="button"
                onClick={() =>
                  descargarCriteriosInstructor({
                    ...ev,
                    curso_nombre: itemParaOficio.curso || ev.curso_nombre,
                    instructor_nombre: ev.instructor_nombre || curso.instructor || preregistro.docentes?.nombre_completo,
                    jefe_departamento: ev.jefe_departamento || preregistro.nombre_jefe,
                    cargo_evaluador: ev.cargo_evaluador || preregistro.jefatura_cargo,
                  })
                }
                className="text-xs text-green-700 px-3 py-1.5 hover:bg-green-100 transition cursor-pointer"
              >
                📄 2. Criterios Evaluados
              </button>
              {esSuperAdmin && (
                <button
                  type="button"
                  onClick={() =>
                    setEditandoCriterios({
                      preregistro,
                      evaluacion: ev,
                      convocatoriaId: curso.convocatoria_id,
                    })
                  }
                  className="text-[11px] font-semibold text-green-800 border-l border-green-200 px-2.5 py-1.5 hover:bg-green-100 transition cursor-pointer"
                  title="Editar criterios evaluados (Superadministrador)"
                >
                  ✏️ Editar
                </button>
              )}
            </div>
          ) : (
            <div className="inline-flex items-center gap-1.5">
              <span className="text-xs text-amber-700 font-medium px-2.5 py-1.5 bg-amber-50 rounded-lg border border-amber-200">
                ⚠️ Sin evaluación de criterios registrada
              </span>
              {esSuperAdmin && (
                <button
                  type="button"
                  onClick={() =>
                    setEditandoCriterios({
                      preregistro,
                      evaluacion: null,
                      convocatoriaId: curso.convocatoria_id,
                    })
                  }
                  className="text-[11px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2.5 py-1.5 rounded-lg hover:bg-emerald-100 transition cursor-pointer"
                  title="Capturar criterios evaluados (Superadministrador)"
                >
                  ✏️ Evaluar
                </button>
              )}
            </div>
          )}
          <a
            href={obtenerUrlArchivo(preregistro.id, '1_cvu_instructor.pdf')}
            target="_blank"
            rel="noreferrer"
            className="text-xs text-blue-600 bg-blue-50 border border-blue-200 px-3 py-1.5 rounded-lg hover:bg-blue-100 transition"
          >
            📄 3. Ver CVU (PDF)
          </a>
          <a
            href={obtenerUrlArchivo(preregistro.id, '2_ficha_tecnica.pdf')}
            target="_blank"
            rel="noreferrer"
            className="text-xs text-blue-600 bg-blue-50 border border-blue-200 px-3 py-1.5 rounded-lg hover:bg-blue-100 transition"
          >
            📄 4. Ver Ficha Técnica (PDF)
          </a>
        </div>

        <EvidenciasDrivePanel
          item={preregistro}
          cursoAsociado={curso}
          convocatoria={conv}
          compact
        />
      </div>
    )
  }

  async function cargarConvocatorias() {
    setCargando(true)
    const { data } = await supabase
      .from('convocatorias')
      .select('*')
      .order('anio', { ascending: false })
      .order('mes', { ascending: false })
    setConvocatorias(data || [])
    setCargando(false)
  }

  async function cargarCursos(convocatoriaId) {
    const { data } = await supabase
      .from('cursos')
      .select('*')
      .eq('convocatoria_id', convocatoriaId)
      .order('nombre')
    setCursosPorConvocatoria((prev) => ({ ...prev, [convocatoriaId]: data || [] }))
  }

  async function alExpandir(convocatoriaId) {
    if (expandidaId === convocatoriaId) {
      setExpandidaId(null)
      return
    }
    setExpandidaId(convocatoriaId)
    if (!cursosPorConvocatoria[convocatoriaId]) await cargarCursos(convocatoriaId)
  }

  async function alternarActivoConvocatoria(conv) {
    setErrorMsg('')
    const { error } = await supabase
      .from('convocatorias')
      .update({ activo: !conv.activo })
      .eq('id', conv.id)
    if (error) {
      setErrorMsg('No se pudo actualizar: ' + error.message)
      return
    }
    cargarConvocatorias()
  }

  async function guardarCurso(e) {
    e.preventDefault()
    setGuardando(true)
    setErrorMsg('')
    const semanaNormalizada = normalizarSemanaPeriodo(formCurso.semana)
    const datos = {
      ...formCurso,
      semana: semanaNormalizada,
      cupo_max: Number(formCurso.cupo_max),
      horas: Number(formCurso.horas),
      registro_externo_activo: Boolean(formCurso.registro_externo_activo),
    }
    const esNuevo = !datos.id
    let resp = esNuevo
      ? await supabase.from('cursos').insert(datos)
      : await supabase.from('cursos').update(datos).eq('id', datos.id)

    if (resp.error && esErrorColumnaInexistente(resp.error)) {
      const { registro_externo_activo: _omit, ...datosSinExterno } = datos
      resp = esNuevo
        ? await supabase.from('cursos').insert(datosSinExterno)
        : await supabase.from('cursos').update(datosSinExterno).eq('id', datos.id)
    }

    const { error } = resp
    if (error) {
      setGuardando(false)
      if (error.code === '23505') {
        setErrorMsg(`El folio "${datos.folio}" ya está en uso. Usa otro folio.`)
      } else {
        setErrorMsg('No se pudo guardar el curso: ' + error.message)
      }
      return
    }

    if (datos.registro_externo_activo && !registroExternoHabilitado) {
      const { error: errCfg } = await guardarConfigRegistroExternoAdmin(true)
      if (!errCfg) {
        setRegistroExternoHabilitado(true)
      }
    }

    // Si este curso proviene de un preregistro vinculado, sincronizar sus fechas y periodo
    if (!esNuevo && datos.id) {
      try {
        const syncPayload = {
          fecha_inicio: datos.fecha_inicio || null,
          fecha_fin: datos.fecha_fin || null,
          ...(semanaNormalizada === 'PERIODO_1' || semanaNormalizada === 'PERIODO_2'
            ? { periodo: semanaNormalizada }
            : {}),
        }
        await supabase
          .from('preregistro_cursos')
          .update(syncPayload)
          .eq('curso_id', datos.id)
      } catch {}
    }

    setGuardando(false)
    setFormCurso(null)
    setHorarioPersonalizadoCurso(false)
    cargarCursos(datos.convocatoria_id)
    cargarDocumentosVinculados()
  }

  async function guardarConvocatoria(e) {
    e.preventDefault()
    setGuardando(true)
    setErrorMsg('')
    const datos = {
      ...formConvocatoria,
      anio: Number(formConvocatoria.anio),
      mes: Number(formConvocatoria.mes),
      periodo1_inicio: formConvocatoria.periodo1_inicio || null,
      periodo1_fin: formConvocatoria.periodo1_fin || null,
      periodo2_inicio: formConvocatoria.periodo2_inicio || null,
      periodo2_fin: formConvocatoria.periodo2_fin || null,
      // Si el usuario capturó fechas generales (como en Convocatoria Extemporánea),
      // se respetan; si no, se derivan de Periodo 1 y Periodo 2.
      fecha_inicio: formConvocatoria.fecha_inicio || formConvocatoria.periodo1_inicio || formConvocatoria.periodo2_inicio || null,
      fecha_fin: formConvocatoria.fecha_fin || formConvatoria.periodo2_fin || formConvocatoria.periodo1_fin || null,
    }
    const esNueva = !datos.id

    const query = esNueva
      ? supabase.from('convocatorias').insert({ ...datos, activo: true })
      : supabase.from('convocatorias').update(datos).eq('id', datos.id)

    const { error } = await query
    setGuardando(false)
    if (error) {
      if (error.code === '23505') {
        setErrorMsg(`Ya existe una convocatoria "${datos.nombre}" ${datos.anio} (puede estar dada de baja). Actívala en "Ver también las dadas de baja" y edítala, o usa un nombre distinto.`)
      } else {
        setErrorMsg('No se pudo guardar la convocatoria: ' + error.message)
      }
      return
    }
    setFormConvocatoria(null)
    cargarConvocatorias()
  }

  async function eliminarConvocatoria(conv) {
    if (
      !confirm(
        `¿Eliminar por completo la convocatoria "${conv.nombre}"?\n\n` +
        `Esto SOLO funciona si no tiene ningún curso dado de alta — si ya tiene cursos, ` +
        `la base de datos va a rechazar el borrado y no se perderá nada.\n\n` +
        `Si lo que quieres es retirarla de la vista de inscripción sin perder su información, ` +
        `usa "Dar de baja" en vez de "Eliminar".`
      )
    ) return
    setErrorMsg('')
    
    // First, clear this convocatoria from any docente that has it as their "ultima_convocatoria_confirmada_id"
    const { error: errorDocentes } = await supabase
      .from('docentes')
      .update({ ultima_convocatoria_confirmada_id: null })
      .eq('ultima_convocatoria_confirmada_id', conv.id)
      
    if (errorDocentes) {
      setErrorMsg('No se pudieron desenlazar los docentes que confirmaron datos en esta convocatoria: ' + errorDocentes.message)
      return
    }

    // Now attempt to delete the convocatoria
    const { error } = await supabase.from('convocatorias').delete().eq('id', conv.id)
    if (error) {
      if (error.message.includes('violates foreign key constraint')) {
         setErrorMsg('No se pudo eliminar la convocatoria porque aún hay registros en el sistema que dependen de ella. Refresca la página e inténtalo de nuevo.');
      } else {
         setErrorMsg('No se pudo eliminar: ' + error.message)
      }
      return
    }
    cargarConvocatorias()
  }

  async function liberarPreregistroVinculado(preregistroIds = []) {
    if (!preregistroIds.length) return
    const payloadExt = {
      estado: 'pendiente',
      folio_asignado: null,
      curso_id: null,
    }
    let resp = await supabase
      .from('preregistro_cursos')
      .update(payloadExt)
      .in('id', preregistroIds)

    if (resp.error && esErrorColumnaInexistente(resp.error)) {
      resp = await supabase
        .from('preregistro_cursos')
        .update({ estado: 'pendiente' })
        .in('id', preregistroIds)
    }
  }

  async function eliminarCurso(curso) {
    const preregistroVinculado = buscarPreregistroPorCurso(curso, preregistrosLista)
    if (
      !confirm(
        `¿Eliminar el curso "${curso.nombre}"${curso.folio ? ` (Folio ${curso.folio})` : ''}?\n\n` +
        `Esto eliminará las inscripciones asociadas, liberará su folio asignado y regresará su preregistro (si tiene) a "Pendientes" para poder aprobarlo nuevamente.`
      )
    ) return
    setErrorMsg('')
    setAvisoMsg('')

    // Capturar ids de preregistros vinculados antes de borrar el curso (curso_id tiene ON DELETE SET NULL)
    const idsVinculados = Array.from(
      new Set(
        [
          ...preregistrosLista
            .filter(
              (p) =>
                p.curso_id === curso.id ||
                (curso.folio && p.folio_asignado === curso.folio) ||
                (preregistroVinculado && p.id === preregistroVinculado.id)
            )
            .map((p) => p.id),
        ].filter(Boolean)
      )
    )

    // First, delete all enrollments (inscripciones) linked to this course to satisfy foreign key constraints.
    const { error: errorInscripciones } = await supabase.from('inscripciones').delete().eq('curso_id', curso.id)
    if (errorInscripciones) {
      setErrorMsg('No se pudieron limpiar las inscripciones previas: ' + errorInscripciones.message)
      return
    }

    // Now it is safe to delete the course.
    const { error } = await supabase.from('cursos').delete().eq('id', curso.id)
    if (error) {
      setErrorMsg('No se pudo eliminar el curso: ' + error.message)
      return
    }

    // Liberar folio asignado y devolver preregistro a pendiente
    await liberarPreregistroVinculado(idsVinculados)

    const snapshotUndo = {
      curso: {
        convocatoria_id: curso.convocatoria_id,
        folio: curso.folio || '',
        semana: curso.semana || '',
        nombre: curso.nombre || '',
        instructor: curso.instructor || '',
        departamento: curso.departamento || '',
        objetivo: curso.objetivo || '',
        fecha_inicio: curso.fecha_inicio || null,
        fecha_fin: curso.fecha_fin || null,
        horas: curso.horas || 30,
        horario: curso.horario || '',
        tipo: curso.tipo || 'Docente',
        cupo_max: curso.cupo_max || 30,
        status: 'borrador',
        cerrado_manualmente: Boolean(curso.cerrado_manualmente),
      },
      preregistroId: preregistroVinculado?.id || idsVinculados[0] || null,
      folioLiberado: curso.folio || '',
      eliminadoEn: new Date().toISOString(),
    }
    setUltimoCursoEliminado(snapshotUndo)
    guardarUndoStorage(snapshotUndo)

    if (documentosCursoId === curso.id) setDocumentosCursoId(null)
    if (gestionInscritosCursoId === curso.id) setGestionInscritosCursoId(null)
    if (formCurso?.id === curso.id) setFormCurso(null)

    await Promise.all([cargarCursos(curso.convocatoria_id), cargarDocumentosVinculados()])
  }

  async function obtenerFolioNuevoParaAnio(anio) {
    const rpc = await folioSugeridoPara(anio)
    if (rpc) return rpc
    return calcularFoliosLibres(todosLosCursos, anio).siguienteNuevo
  }

  async function deshacerUltimoBorrado(usarFolioNuevo = true) {
    if (!ultimoCursoEliminado?.curso) return
    setRecuperandoCurso(true)
    setErrorMsg('')
    setAvisoMsg('')

    try {
      const { curso, preregistroId, folioLiberado } = ultimoCursoEliminado
      const anioMatch = String(folioLiberado || '').match(/(\d{4})$/)
      const anioDestino = anioMatch ? Number(anioMatch[1]) : new Date().getFullYear()

      let folioFinal = folioLiberado
      if (usarFolioNuevo || !folioFinal) {
        folioFinal = await obtenerFolioNuevoParaAnio(anioDestino)
      } else {
        const { data: yaExiste } = await supabase
          .from('cursos')
          .select('id')
          .eq('folio', folioFinal)
          .maybeSingle()
        if (yaExiste) {
          folioFinal = await obtenerFolioNuevoParaAnio(anioDestino)
        }
      }

      const { data: cursoRestaurado, error: errInsert } = await supabase
        .from('cursos')
        .insert({
          ...curso,
          folio: folioFinal,
        })
        .select()
        .single()

      if (errInsert) {
        setErrorMsg('No se pudo regresar el curso: ' + errInsert.message)
        return
      }

      if (preregistroId && cursoRestaurado?.id) {
        const updateExt = {
          estado: 'aprobado',
          tipo: curso.tipo || 'Docente',
          folio_asignado: folioFinal,
          curso_id: cursoRestaurado.id,
        }
        let respPrereg = await supabase
          .from('preregistro_cursos')
          .update(updateExt)
          .eq('id', preregistroId)
        if (respPrereg.error && esErrorColumnaInexistente(respPrereg.error)) {
          await supabase
            .from('preregistro_cursos')
            .update({ estado: 'aprobado', tipo: curso.tipo || 'Docente' })
            .eq('id', preregistroId)
        }
      }

      setUltimoCursoEliminado(null)
      guardarUndoStorage(null)
      setExpandidaId(curso.convocatoria_id)
      setAvisoMsg(`✅ Se regresó el curso "${curso.nombre}" con el folio ${folioFinal} (en estado borrador para que revises antes de publicar).`)
      await Promise.all([cargarCursos(curso.convocatoria_id), cargarDocumentosVinculados()])
    } finally {
      setRecuperandoCurso(false)
    }
  }

  async function liberarPreregistroHuerfano(p) {
    setRecuperandoCurso(true)
    setErrorMsg('')
    setAvisoMsg('')
    try {
      await liberarPreregistroVinculado([p.id])
      setAvisoMsg(`🔓 Se liberó el folio ${p.folio_asignado || ''} de "${p.curso}" y regresó a Pendientes en Preregistro para aprobarlo con un folio nuevo.`)
      await cargarDocumentosVinculados()
    } finally {
      setRecuperandoCurso(false)
    }
  }

  async function restaurarPreregistroHuerfano(p) {
    const convExtemporaneaActiva = esPeriodoExtemporaneo(p.periodo)
      ? convocatorias.find((c) => c.activo && esConvocatoriaExtemporanea(c))
      : null
    const convDestino =
      convExtemporaneaActiva ||
      convocatorias.find((c) => c.id === expandidaId) ||
      seleccionarConvocatoriaPrincipal(convocatorias) ||
      convocatorias[0]

    if (!convDestino) {
      setErrorMsg('No hay una convocatoria disponible para restaurar el curso.')
      return
    }

    setRecuperandoCurso(true)
    setErrorMsg('')
    setAvisoMsg('')
    try {
      const anioDestino = convDestino.anio || new Date().getFullYear()
      const folioNuevo = await obtenerFolioNuevoParaAnio(anioDestino)
      const { fechaInicio, fechaFin } = resolverFechasPreregistro(p, null, convDestino)

      const evRestaurar = evaluacionesPorPreregistro[p.id]
      const { data: cursoCreado, error: errCurso } = await supabase
        .from('cursos')
        .insert({
          convocatoria_id: convDestino.id,
          folio: folioNuevo,
          semana: normalizarSemanaPeriodo(p.periodo || ''),
          nombre: p.curso,
          objetivo: p.objetivo || '',
          instructor: evRestaurar?.instructor_nombre?.trim() || p.docentes?.nombre_completo || '',
          departamento: p.dirigido_a || p.docentes?.departamento || '',
          fecha_inicio: fechaInicio,
          fecha_fin: fechaFin,
          horas: p.duracion_horas || 30,
          horario: p.horario || '',
          lugar: p.modalidad === 'Virtual' ? 'VIRTUAL' : (p.lugar || ''),
          tipo: p.tipo || 'Docente',
          cupo_max: 30,
          status: 'borrador',
        })
        .select()
        .single()

      if (errCurso) {
        setErrorMsg('No se pudo restaurar el curso: ' + errCurso.message)
        return
      }

      const updateExt = {
        estado: 'aprobado',
        folio_asignado: folioNuevo,
        curso_id: cursoCreado.id,
      }
      let respPrereg = await supabase.from('preregistro_cursos').update(updateExt).eq('id', p.id)
      if (respPrereg.error && esErrorColumnaInexistente(respPrereg.error)) {
        await supabase.from('preregistro_cursos').update({ estado: 'aprobado' }).eq('id', p.id)
      }

      setExpandidaId(convDestino.id)
      setAvisoMsg(`✅ Curso "${p.curso}" restaurado en "${convDestino.nombre}" con el nuevo folio ${folioNuevo}.`)
      await Promise.all([cargarCursos(convDestino.id), cargarDocumentosVinculados()])
    } finally {
      setRecuperandoCurso(false)
    }
  }

  function resolverInstructorEvaluado(curso) {
    const prereg = buscarPreregistroPorCurso(curso, preregistrosLista)
    const ev = prereg ? evaluacionesPorPreregistro[prereg.id] : null
    const instructorEv = (ev?.instructor_nombre || '').trim()
    if (!instructorEv) return null
    const actual = (curso.instructor || '').trim().toUpperCase()
    const quienDioDeAlta = (prereg?.docentes?.nombre_completo || '').trim().toUpperCase()
    if (!actual || (quienDioDeAlta && actual === quienDioDeAlta)) {
      return instructorEv
    }
    return null
  }

  async function aplicarInstructorEvaluacion(curso, nombreInstructor) {
    setErrorMsg('')
    const limpio = String(nombreInstructor || '').trim()
    if (!limpio) return
    const { error } = await supabase.from('cursos').update({ instructor: limpio }).eq('id', curso.id)
    if (error) {
      setErrorMsg('No se pudo actualizar el instructor: ' + error.message)
      return
    }
    setAvisoMsg(`👨‍🏫 Instructor actualizado a "${limpio}" en "${curso.nombre}".`)
    await Promise.all([cargarCursos(curso.convocatoria_id), cargarDocumentosVinculados()])
  }

  async function alternarPublicacion(curso) {
    setErrorMsg('')
    const nuevoStatus = curso.status === 'activo' ? 'borrador' : 'activo'
    const instructorCorregido = nuevoStatus === 'activo' ? resolverInstructorEvaluado(curso) : null
    const payload = {
      status: nuevoStatus,
      ...(instructorCorregido ? { instructor: instructorCorregido } : {}),
    }
    const { error } = await supabase.from('cursos').update(payload).eq('id', curso.id)
    if (error) {
      setErrorMsg('No se pudo actualizar la publicación: ' + error.message)
      return
    }
    cargarCursos(curso.convocatoria_id)
    cargarDocumentosVinculados()
  }

  async function publicarOcultarRegulares(conv, nuevoStatus) {
    setErrorMsg('')
    setAvisoMsg('')
    const listaCursos = cursosPorConvocatoria[conv.id] || []
    const regulares = listaCursos.filter((c) => {
      const sem = normalizarSemanaPeriodo(c.semana || '')
      return (sem === 'PERIODO_1' || sem === 'PERIODO_2') && !esPeriodoExtemporaneo(sem)
    })
    const extemporaneosCount = listaCursos.filter((c) => esPeriodoExtemporaneo(c.semana || '')).length
    const objetivos = regulares.filter((c) => c.status !== nuevoStatus)

    if (objetivos.length === 0) {
      setAvisoMsg(
        nuevoStatus === 'activo'
          ? 'ℹ️ Todos los cursos de Periodo 1 y Periodo 2 de esta convocatoria ya estaban publicados.'
          : 'ℹ️ Todos los cursos de Periodo 1 y Periodo 2 ya estaban ocultos.'
      )
      return
    }

    const accionTexto = nuevoStatus === 'activo' ? 'publicar' : 'ocultar'
    const notaExt = extemporaneosCount > 0
      ? `\n\nLos ${extemporaneosCount} curso(s) Extemporáneo(s) / dirigido(s) NO se modificarán.`
      : ''
    if (!confirm(`¿Deseas ${accionTexto} los ${objetivos.length} curso(s) de Periodo 1 y 2 en "${conv.nombre}"?${notaExt}`)) {
      return
    }

    const { error } = await supabase
      .from('cursos')
      .update({ status: nuevoStatus })
      .in('id', objetivos.map((c) => c.id))

    if (error) {
      setErrorMsg('No se pudo actualizar la publicación en lote: ' + error.message)
      return
    }

    if (nuevoStatus === 'activo') {
      const sincronizaciones = objetivos
        .map((c) => ({ id: c.id, instructor: resolverInstructorEvaluado(c) }))
        .filter((x) => x.instructor)
      if (sincronizaciones.length > 0) {
        await Promise.all(
          sincronizaciones.map((s) =>
            supabase.from('cursos').update({ instructor: s.instructor }).eq('id', s.id)
          )
        )
      }
    }

    setAvisoMsg(
      nuevoStatus === 'activo'
        ? `📢 Se publicaron ${objetivos.length} curso(s) de Periodo 1 y 2.${extemporaneosCount > 0 ? ` Se omitieron ${extemporaneosCount} curso(s) extemporáneo(s) para mantenerlos privados.` : ''}`
        : `🙈 Se ocultaron ${objetivos.length} curso(s) de Periodo 1 y 2.`
    )
    cargarCursos(conv.id)
    cargarDocumentosVinculados()
  }

  async function alternarCierreCurso(curso) {
    setErrorMsg('')
    const { error } = await supabase
      .from('cursos')
      .update({ cerrado_manualmente: !curso.cerrado_manualmente })
      .eq('id', curso.id)
    if (error) {
      setErrorMsg('No se pudo actualizar el cierre: ' + error.message)
      return
    }
    cargarCursos(curso.convocatoria_id)
    cargarDocumentosVinculados()
  }

  async function alternarBotonExternoGlobal() {
    setErrorMsg('')
    setAvisoMsg('')
    setGuardandoConfigExterno(true)
    const nuevoValor = !registroExternoHabilitado
    const { error } = await guardarConfigRegistroExternoAdmin(nuevoValor)
    setGuardandoConfigExterno(false)

    if (error) {
      if (esErrorMigracionRegistroExterno(error)) {
        setMigracionExternoPendiente(true)
        setErrorMsg('Falta ejecutar la migración SQL supabase/registro_externo.sql en Supabase SQL Editor para activar el registro externo.')
      } else {
        setErrorMsg('No se pudo actualizar el botón de registro externo: ' + error.message)
      }
      return
    }

    setRegistroExternoHabilitado(nuevoValor)
    setMigracionExternoPendiente(false)
    setAvisoMsg(
      nuevoValor
        ? '🌐 Botón de registro externo HABILITADO en Login. Solo mostrará los cursos donde actives "Reg. externo".'
        : '🔒 Botón de registro externo DESHABILITADO en la pantalla de Login.'
    )
  }

  async function alternarRegistroExternoCurso(curso) {
    setErrorMsg('')
    setAvisoMsg('')
    const nuevoValor = !Boolean(curso.registro_externo_activo)
    setActualizandoExternoCursoId(curso.id)
    const { error } = await alternarCursoExternoAdmin(curso.id, nuevoValor)
    setActualizandoExternoCursoId(null)

    if (error) {
      if (esErrorMigracionRegistroExterno(error)) {
        setMigracionExternoPendiente(true)
        setErrorMsg('Falta ejecutar la migración SQL supabase/registro_externo.sql en Supabase SQL Editor.')
      } else {
        setErrorMsg('No se pudo actualizar el registro externo del curso: ' + error.message)
      }
      return
    }

    let habilitadoEnLogin = registroExternoHabilitado
    if (nuevoValor && !registroExternoHabilitado) {
      const { error: errCfg } = await guardarConfigRegistroExternoAdmin(true)
      if (!errCfg) {
        setRegistroExternoHabilitado(true)
        habilitadoEnLogin = true
      }
    }

    setTodosLosCursos((prev) =>
      prev.map((c) => (c.id === curso.id ? { ...c, registro_externo_activo: nuevoValor } : c))
    )
    setCursosPorConvocatoria((prev) => ({
      ...prev,
      [curso.convocatoria_id]: (prev[curso.convocatoria_id] || []).map((c) =>
        c.id === curso.id ? { ...c, registro_externo_activo: nuevoValor } : c
      ),
    }))

    setAvisoMsg(
      nuevoValor
        ? habilitadoEnLogin
          ? `🌐 Registro externo ACTIVADO únicamente para "${curso.nombre}" y botón habilitado en Login.`
          : `🌐 Registro externo ACTIVADO para "${curso.nombre}". ⚠️ Falta un paso: presiona "✅ Habilitar botón en Login" arriba para que aparezca el formulario de externos en la pantalla inicial.`
        : `🔒 Registro externo desactivado para "${curso.nombre}".`
    )
    await Promise.all([cargarCursos(curso.convocatoria_id), cargarDocumentosVinculados()])
  }

  async function actualizarCupoCurso(curso, nuevoCupo) {
    const cupoNum = Number(nuevoCupo)
    if (!Number.isFinite(cupoNum) || cupoNum < 1) return
    const cupoEntero = Math.floor(cupoNum)
    setErrorMsg('')
    setAvisoMsg('')
    const { error } = await supabase
      .from('cursos')
      .update({ cupo_max: cupoEntero })
      .eq('id', curso.id)
    if (error) {
      setErrorMsg('No se pudo actualizar el cupo del curso: ' + error.message)
      return
    }
    let inscritosActivos = 0
    try {
      const { count } = await supabase
        .from('inscripciones')
        .select('id', { count: 'exact', head: true })
        .eq('curso_id', curso.id)
        .eq('estado', 'activo')
      inscritosActivos = count || 0
    } catch {}
    setTodosLosCursos((prev) =>
      prev.map((c) => (c.id === curso.id ? { ...c, cupo_max: cupoEntero } : c))
    )
    setCursosPorConvocatoria((prev) => ({
      ...prev,
      [curso.convocatoria_id]: (prev[curso.convocatoria_id] || []).map((c) =>
        c.id === curso.id ? { ...c, cupo_max: cupoEntero } : c
      ),
    }))
    setFormCurso((prev) => (prev && prev.id === curso.id ? { ...prev, cupo_max: cupoEntero } : prev))
    setEditandoCupoExterno(null)
    setEditandoCupoCurso(null)
    if (inscritosActivos > cupoEntero) {
      setAvisoMsg(
        `✅ Cupo de "${curso.nombre}" actualizado a ${cupoEntero} lugares. Nota: ya cuenta con ${inscritosActivos} inscritos activos, por lo que aparecerá como cupo lleno y no admitirá más registros nuevos.`
      )
    } else {
      setAvisoMsg(
        `✅ Cupo de "${curso.nombre}" actualizado a ${cupoEntero} lugares (${Math.max(cupoEntero - inscritosActivos, 0)} disponibles).`
      )
    }
  }

  if (cargando) return <p className="text-center text-itd-navyDark/50 py-12">Cargando…</p>

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-2xl border border-itd-navy/10 shadow-sm p-6 sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
          <h2 className="font-display text-xl font-semibold text-itd-navy">Convocatorias y Cursos</h2>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setFormConvocatoria(formVacioConvocatoriaExtemporanea())}
              className="rounded-lg border border-purple-300 bg-purple-50 text-purple-900 px-3.5 py-2 text-sm font-medium hover:bg-purple-100 cursor-pointer"
              title="Crear una convocatoria especial para cursos dirigidos o extemporáneos que deben registrarse en el periodo siguiente sin publicarse con los cursos regulares"
            >
              📌 + Convocatoria extemporánea
            </button>
            <button
              type="button"
              onClick={() => setFormConvocatoria(formVacioConvocatoria())}
              className="rounded-lg bg-itd-navy text-white px-4 py-2 text-sm font-medium hover:bg-itd-navyDark cursor-pointer"
            >
              + Nueva convocatoria
            </button>
          </div>
        </div>
        <p className="text-sm text-itd-navyDark/60 mb-1">
          Da de alta/baja convocatorias, agrega o edita cursos, y cierra inscripciones manualmente.
        </p>
        <label className="flex items-center gap-2 text-xs text-itd-navyDark/50 mb-4 cursor-pointer w-fit">
          <input type="checkbox" checked={verInactivas} onChange={(e) => setVerInactivas(e.target.checked)} />
          Ver también las dadas de baja
          <span className="text-itd-navyDark/35">(un nombre + año dado de baja sigue "ocupado": no puedes crear otra convocatoria igual sin reactivarla o borrarla primero)</span>
        </label>

        {errorMsg && <p className="text-sm text-itd-guinda mb-4">{errorMsg}</p>}

        {avisoMsg && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 mb-4 text-xs sm:text-sm text-emerald-900 font-medium flex items-center justify-between gap-3">
            <span>{avisoMsg}</span>
            <button type="button" onClick={() => setAvisoMsg('')} className="text-emerald-700 font-bold px-2 cursor-pointer">✕</button>
          </div>
        )}

        {/* Control maestro para registro de participantes externos (fuera del ITD) */}
        {(() => {
          const convActivaPorId = Object.fromEntries(convocatorias.map((c) => [c.id, Boolean(c.activo)]))
          const cursosExternosActivos = todosLosCursos.filter((c) => Boolean(c.registro_externo_activo))
          const cursosExternosVisibles = cursosExternosActivos.filter(
            (c) => !c.cerrado_manualmente && convActivaPorId[c.convocatoria_id]
          )
          const visibleRealEnLogin =
            !migracionExternoPendiente && registroExternoHabilitado && cursosExternosVisibles.length > 0

          const motivosOculto = []
          if (!registroExternoHabilitado) {
            motivosOculto.push('el interruptor global «Habilitar botón en Login» está apagado')
          }
          if (cursosExternosActivos.length === 0) {
            motivosOculto.push('ningún curso tiene activado «🌐 Activar reg. externo»')
          } else if (cursosExternosVisibles.length === 0) {
            motivosOculto.push('el curso activado está cerrado manualmente o su convocatoria está dada de baja')
          }

          const urlDirectaExternos =
            typeof window !== 'undefined'
              ? `${window.location.origin}${window.location.pathname}?externo=1`
              : '?externo=1'

          const copiarEnlaceExterno = () => {
            if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
              navigator.clipboard.writeText(urlDirectaExternos).then(() => {
                setEnlaceExternoCopiado(true)
                setTimeout(() => setEnlaceExternoCopiado(false), 2600)
              }).catch(() => {
                setAvisoMsg(`🔗 Enlace directo para participantes externos: ${urlDirectaExternos}`)
              })
            } else {
              setAvisoMsg(`🔗 Enlace directo para participantes externos: ${urlDirectaExternos}`)
            }
          }

          return (
            <div className="rounded-xl border border-cyan-200 bg-cyan-50/60 p-4 mb-5 space-y-2.5">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-[#1B396A]">
                      🌐 Registro para Participantes Externos (Otros Estados / Fuera del ITD)
                    </span>
                    <span
                      className={`text-[11px] font-bold px-2.5 py-0.5 rounded border ${
                        visibleRealEnLogin
                          ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                          : 'bg-rose-100 text-rose-800 border-rose-300'
                      }`}
                    >
                      {visibleRealEnLogin
                        ? `🟢 VISIBLE EN LOGIN (${cursosExternosVisibles.length} curso(s))`
                        : '🔴 OCULTO EN LOGIN'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600">
                    Permite registrarse sin cuenta <span className="font-mono">@itdurango.edu.mx</span> (acepta cualquier otro correo válido).
                    {!migracionExternoPendiente && !visibleRealEnLogin && motivosOculto.length > 0 && (
                      <span className="block text-rose-800 font-semibold mt-0.5">
                        Motivo por el que no aparece hoy: {motivosOculto.join(' y ')}.
                      </span>
                    )}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={migracionExternoPendiente}
                    onClick={() => setModalExternoPreviewAbierto(true)}
                    className="rounded-xl border border-cyan-400 bg-white hover:bg-cyan-50 text-[#1B396A] px-3 py-2 text-xs font-bold shadow-2xs transition cursor-pointer disabled:opacity-50"
                    title="Ver exactamente qué muestra el formulario de registro externo ahora mismo"
                  >
                    👁️ Probar formulario externo
                  </button>
                  <button
                    type="button"
                    disabled={migracionExternoPendiente}
                    onClick={copiarEnlaceExterno}
                    className="rounded-xl border border-cyan-400 bg-white hover:bg-cyan-50 text-[#1B396A] px-3 py-2 text-xs font-bold shadow-2xs transition cursor-pointer disabled:opacity-50"
                    title="Copia el enlace que abre directamente el formulario para externos (?externo=1)"
                  >
                    {enlaceExternoCopiado ? '✅ Enlace copiado' : '🔗 Copiar enlace directo'}
                  </button>
                  <button
                    type="button"
                    disabled={guardandoConfigExterno || migracionExternoPendiente}
                    onClick={alternarBotonExternoGlobal}
                    className={`rounded-xl px-4 py-2 text-xs font-bold shadow-2xs transition cursor-pointer disabled:opacity-50 ${
                      registroExternoHabilitado
                        ? 'bg-slate-800 hover:bg-slate-900 text-white'
                        : 'bg-cyan-700 hover:bg-cyan-800 text-white'
                    }`}
                  >
                    {guardandoConfigExterno
                      ? 'Guardando…'
                      : registroExternoHabilitado
                        ? '🔒 Deshabilitar botón en Login'
                        : '✅ Habilitar botón en Login'}
                  </button>
                </div>
              </div>

              {migracionExternoPendiente && (
                <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-950">
                  ⚠️ <strong>Migración pendiente en Supabase:</strong> ejecuta una sola vez el archivo{' '}
                  <span className="font-mono font-bold">supabase/registro_externo.sql</span> en el SQL Editor de Supabase para habilitar esta función.
                </div>
              )}

              {!migracionExternoPendiente && (
                <div className="text-xs text-slate-700 pt-1.5 border-t border-cyan-200/70 flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-slate-600">
                    Cursos con registro externo activo ({cursosExternosActivos.length}):
                  </span>
                  {cursosExternosActivos.length === 0 ? (
                    <span className="text-slate-500 italic">
                      Ninguno todavía. Expande la convocatoria correspondiente y presiona «🌐 Activar reg. externo» en el curso deseado.
                    </span>
                  ) : (
                    cursosExternosActivos.map((ce) => (
                      <div
                        key={ce.id}
                        className="inline-flex flex-wrap items-center gap-1.5 bg-white border border-cyan-300 text-cyan-950 px-2.5 py-1 rounded-lg font-medium"
                      >
                        <span className="font-mono text-[11px] text-slate-500">{ce.folio}</span>
                        <span>{ce.nombre}</span>
                        <span className="text-[11px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200 px-1.5 py-0.5 rounded">
                          Cupo: {ce.cupo_max ?? 30}
                        </span>
                        <div className="inline-flex items-center gap-1">
                          {[20, 30, 50, 100, 200].map((val) => (
                            <button
                              key={val}
                              type="button"
                              onClick={() => actualizarCupoCurso(ce, val)}
                              title={`Ajustar cupo máximo de este curso a ${val} lugares`}
                              className={`text-[10px] font-bold px-1.5 py-0.5 rounded border cursor-pointer ${
                                Number(ce.cupo_max) === val
                                  ? 'bg-[#1B396A] text-white border-[#1B396A]'
                                  : 'bg-slate-50 hover:bg-cyan-100 text-slate-700 border-slate-300'
                              }`}
                            >
                              {val}
                            </button>
                          ))}
                          {editandoCupoExterno?.id === ce.id ? (
                            <span className="inline-flex items-center gap-1">
                              <input
                                type="number"
                                min={1}
                                value={editandoCupoExterno.valor}
                                onChange={(e) => setEditandoCupoExterno({ id: ce.id, valor: e.target.value })}
                                className="w-16 rounded border border-cyan-400 px-1.5 py-0.5 text-[11px] bg-white"
                              />
                              <button
                                type="button"
                                onClick={() => actualizarCupoCurso(ce, editandoCupoExterno.valor)}
                                className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#1B396A] text-white cursor-pointer"
                              >
                                OK
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditandoCupoExterno(null)}
                                className="text-[10px] font-bold px-1 text-slate-500 cursor-pointer"
                              >
                                ✕
                              </button>
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() =>
                                setEditandoCupoExterno({
                                  id: ce.id,
                                  valor: String(Number(ce.cupo_max) || 30),
                                })
                              }
                              title="Escribir cualquier cupo personalizado (ej. 15, 20, 60)"
                              className="text-[10px] font-bold px-1.5 py-0.5 rounded border border-cyan-300 bg-cyan-50 hover:bg-cyan-100 text-cyan-900 cursor-pointer"
                            >
                              Otro
                            </button>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => alternarRegistroExternoCurso(ce)}
                          title="Desactivar registro externo de este curso"
                          className="text-rose-600 hover:text-rose-800 font-bold ml-1 cursor-pointer"
                        >
                          ✕
                        </button>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          )
        })()}

        {ultimoCursoEliminado && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 mb-5 space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div className="text-xs sm:text-sm text-amber-950">
                <p className="font-semibold">
                  🗑️ Se eliminó "{ultimoCursoEliminado.curso?.nombre}"
                  {ultimoCursoEliminado.folioLiberado && (
                    <span className="ml-2 font-mono text-xs bg-white border border-amber-300 px-2 py-0.5 rounded">
                      Folio liberado: {ultimoCursoEliminado.folioLiberado}
                    </span>
                  )}
                </p>
                <p className="text-xs text-amber-900/80 mt-1">
                  {ultimoCursoEliminado.preregistroId
                    ? 'Su folio quedó liberado y su preregistro regresó a "Pendientes" en Preregistro por si deseas aprobarlo de nuevo con un folio nuevo. Si fue un error, puedes regresarlo aquí:'
                    : 'Si lo eliminaste por error, puedes regresarlo aquí:'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setUltimoCursoEliminado(null)
                  guardarUndoStorage(null)
                }}
                className="text-amber-700 hover:text-amber-950 text-xs font-bold px-2 cursor-pointer"
              >
                ✕
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={recuperandoCurso}
                onClick={() => deshacerUltimoBorrado(true)}
                className="text-xs font-semibold rounded-lg bg-itd-navy text-white px-3.5 py-1.5 hover:bg-itd-navyDark disabled:opacity-50 cursor-pointer"
              >
                {recuperandoCurso ? 'Regresando…' : '↩️ Deshacer borrado (regresar con folio nuevo)'}
              </button>
              {ultimoCursoEliminado.folioLiberado &&
                !todosLosCursos.some((c) => c.folio === ultimoCursoEliminado.folioLiberado) && (
                <button
                  type="button"
                  disabled={recuperandoCurso}
                  onClick={() => deshacerUltimoBorrado(false)}
                  className="text-xs font-semibold rounded-lg bg-white border border-amber-400 text-amber-950 px-3.5 py-1.5 hover:bg-amber-100 disabled:opacity-50 cursor-pointer"
                >
                  ↩️ Regresar con el mismo folio ({ultimoCursoEliminado.folioLiberado})
                </button>
              )}
            </div>
          </div>
        )}

        {(() => {
          const cursosEliminadosRecuperables = preregistrosLista.filter(
            (p) => p.estado === 'aprobado' && !buscarCursoAsociado(p, todosLosCursos)
          )
          if (cursosEliminadosRecuperables.length === 0) return null
          return (
            <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-4 mb-5 space-y-2.5">
              <div>
                <p className="text-xs sm:text-sm font-semibold text-blue-950">
                  ↩️ Cursos aprobados eliminados de Convocatorias ({cursosEliminadosRecuperables.length})
                </p>
                <p className="text-xs text-blue-900/80 mt-0.5">
                  Estos cursos fueron eliminados de una convocatoria pero su preregistro sigue marcado como aprobado (reteniendo folio). Libera su folio para re-aprobarlo en Preregistro o regrésalo aquí con un folio nuevo:
                </p>
              </div>
              <div className="space-y-2">
                {cursosEliminadosRecuperables.map((p) => (
                  <div key={p.id} className="rounded-lg bg-white border border-blue-200/80 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <p className="text-xs sm:text-sm font-semibold text-itd-navyDark">
                        {p.curso}
                        {p.folio_asignado && (
                          <span className="ml-2 font-mono text-[11px] bg-amber-50 border border-amber-300 text-amber-900 px-2 py-0.5 rounded">
                            Folio retenido: {p.folio_asignado}
                          </span>
                        )}
                      </p>
                      <p className="text-xs text-itd-navyDark/60">
                        Instructor: {p.docentes?.nombre_completo || 'Sin nombre'}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={recuperandoCurso}
                        onClick={() => liberarPreregistroHuerfano(p)}
                        className="text-xs font-semibold rounded-lg border border-amber-300 bg-amber-50 text-amber-900 px-3 py-1.5 hover:bg-amber-100 disabled:opacity-50 cursor-pointer"
                      >
                        🔓 Liberar folio y enviar a Preregistro
                      </button>
                      <button
                        type="button"
                        disabled={recuperandoCurso}
                        onClick={() => restaurarPreregistroHuerfano(p)}
                        className="text-xs font-semibold rounded-lg bg-itd-navy text-white px-3 py-1.5 hover:bg-itd-navyDark disabled:opacity-50 cursor-pointer"
                      >
                        ↩️ Regresar a convocatoria (folio nuevo)
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )
        })()}

        {prefill && (
          <div className="rounded-xl border border-itd-gold/40 bg-itd-gold/10 p-4 mb-6 text-sm">
            <p className="font-medium text-itd-navyDark">
              Vienes de Preregistro con datos de "<strong>{prefill.nombre}</strong>" listos para usar.
            </p>
            <p className="text-itd-navyDark/60 mt-1">
              Abre (o crea) la convocatoria a la que pertenece y da clic en "+ Agregar curso" — el
              formulario se va a llenar solo con lo que ya capturaste. Solo te va a faltar folio, semana,
              tipo y cupo.
            </p>
          </div>
        )}

        {formConvocatoria && (
          <form onSubmit={guardarConvocatoria} className="rounded-xl border border-itd-navy/20 bg-itd-sand/40 p-4 mb-6 grid grid-cols-1 sm:grid-cols-2 gap-3">
            {esConvocatoriaExtemporanea(formConvocatoria) && (
              <div className="sm:col-span-2 rounded-lg border border-purple-200 bg-purple-50 px-3 py-2 text-xs text-purple-950">
                📌 <strong>Convocatoria Extemporánea (cursos dirigidos):</strong> ideal para cursos impartidos fuera del periodo regular (ej. noviembre o diciembre) que se registran con folio del periodo inmediato siguiente (enero). Las fechas de Periodo 1 y 2 son opcionales; cada curso permanecerá oculto hasta que abras su registro individualmente.
              </div>
            )}
            <input
              required
              placeholder="Nombre de la convocatoria"
              value={formConvocatoria.nombre}
              onChange={(e) => setFormConvocatoria({ ...formConvocatoria, nombre: e.target.value })}
              className="rounded-lg border border-itd-navy/20 px-3 py-2 text-sm sm:col-span-2"
            />
            <input
              required type="number" placeholder="Año"
              value={formConvocatoria.anio}
              onChange={(e) => setFormConvocatoria({ ...formConvocatoria, anio: e.target.value })}
              className="rounded-lg border border-itd-navy/20 px-3 py-2 text-sm"
            />
            <select
              value={formConvocatoria.mes}
              onChange={(e) => setFormConvocatoria({ ...formConvocatoria, mes: Number(e.target.value) })}
              className="rounded-lg border border-itd-navy/20 px-3 py-2 text-sm"
            >
              <option value={1}>Enero</option>
              <option value={2}>Febrero</option>
              <option value={3}>Marzo</option>
              <option value={4}>Abril</option>
              <option value={5}>Mayo</option>
              <option value={6}>Junio</option>
              <option value={7}>Julio</option>
              <option value={8}>Agosto</option>
              <option value={9}>Septiembre</option>
              <option value={10}>Octubre</option>
              <option value={11}>Noviembre</option>
              <option value={12}>Diciembre</option>
            </select>

            <div className="sm:col-span-2 rounded-lg bg-itd-sand/60 p-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
              <p className="sm:col-span-2 text-xs font-semibold text-itd-navyDark/70">
                Fechas Generales de la Convocatoria (Estas definen si aparece en el portal)
              </p>
              <label className="text-xs text-itd-navyDark/60">
                Fecha de inicio general
                <input
                  type="date"
                  required
                  value={formConvocatoria.fecha_inicio || ''}
                  onChange={(e) => setFormConvocatoria({ ...formConvocatoria, fecha_inicio: e.target.value })}
                  className="w-full rounded-lg border border-itd-navy/20 px-3 py-2 text-sm mt-1 bg-white"
                />
              </label>
              <label className="text-xs text-itd-navyDark/60">
                Fecha de fin general
                <input
                  type="date"
                  required
                  value={formConvocatoria.fecha_fin || ''}
                  onChange={(e) => setFormConvocatoria({ ...formConvocatoria, fecha_fin: e.target.value })}
                  className="w-full rounded-lg border border-itd-navy/20 px-3 py-2 text-sm mt-1 bg-white"
                />
              </label>

              <p className="sm:col-span-2 text-xs font-semibold text-itd-navyDark/70 mt-2">
                Fechas de cada periodo (Opcional - para que los cursos se agrupen automáticamente)
              </p>
              <label className="text-xs text-itd-navyDark/60">
                Periodo 1 — inicio
                <input
                  type="date"
                  value={formConvocatoria.periodo1_inicio || ''}
                  onChange={(e) => setFormConvocatoria({ ...formConvocatoria, periodo1_inicio: e.target.value })}
                  className="w-full rounded-lg border border-itd-navy/20 px-3 py-2 text-sm mt-1"
                />
              </label>
              <label className="text-xs text-itd-navyDark/60">
                Periodo 1 — fin
                <input
                  type="date"
                  value={formConvocatoria.periodo1_fin || ''}
                  onChange={(e) => setFormConvocatoria({ ...formConvocatoria, periodo1_fin: e.target.value })}
                  className="w-full rounded-lg border border-itd-navy/20 px-3 py-2 text-sm mt-1"
                />
              </label>
              <label className="text-xs text-itd-navyDark/60">
                Periodo 2 — inicio
                <input
                  type="date"
                  value={formConvocatoria.periodo2_inicio || ''}
                  onChange={(e) => setFormConvocatoria({ ...formConvocatoria, periodo2_inicio: e.target.value })}
                  className="w-full rounded-lg border border-itd-navy/20 px-3 py-2 text-sm mt-1"
                />
              </label>
              <label className="text-xs text-itd-navyDark/60">
                Periodo 2 — fin
                <input
                  type="date"
                  value={formConvocatoria.periodo2_fin || ''}
                  onChange={(e) => setFormConvocatoria({ ...formConvocatoria, periodo2_fin: e.target.value })}
                  className="w-full rounded-lg border border-itd-navy/20 px-3 py-2 text-sm mt-1"
                />
              </label>
            </div>

            <div className="sm:col-span-2 flex gap-2 justify-end">
              <button type="button" onClick={() => setFormConvocatoria(null)} className="rounded-lg px-4 py-2 text-sm text-itd-navyDark/60">Cancelar</button>
              <button type="submit" disabled={guardando} className="rounded-lg bg-itd-navy text-white px-4 py-2 text-sm font-medium disabled:opacity-50">
                {guardando ? 'Guardando…' : 'Guardar'}
              </button>
            </div>
          </form>
        )}

        <div className="space-y-3">
          {convocatorias
            .filter((c) => verInactivas || c.activo)
            .map((conv) => (
            <div key={conv.id} className="rounded-xl border border-itd-navy/10 overflow-hidden">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 p-4 bg-white">
                <button onClick={() => alExpandir(conv.id)} className="text-left flex-1 group">
                  <p className="font-semibold text-sm text-itd-navy group-hover:underline flex flex-wrap items-center gap-2">
                    <span>{expandidaId === conv.id ? '▾ Ocultar cursos' : '▸ Ver / editar cursos'}</span>
                    {esConvocatoriaExtemporanea(conv) && (
                      <span className="text-[11px] font-semibold bg-purple-100 text-purple-800 border border-purple-200 px-2 py-0.5 rounded-full">
                        📌 Extemporánea
                      </span>
                    )}
                    {!conv.activo && <span className="text-xs text-itd-guinda">(inactiva)</span>}
                  </p>
                  <p className="text-xs text-itd-navyDark/60 mt-0.5">
                    {conv.nombre} · {conv.fecha_inicio} a {conv.fecha_fin}
                  </p>
                </button>
                <div className="flex items-center gap-3 shrink-0">
                  <button
                    onClick={() => setFormConvocatoria({
                      ...conv,
                      periodo1_inicio: conv.periodo1_inicio || '',
                      periodo1_fin: conv.periodo1_fin || '',
                      periodo2_inicio: conv.periodo2_inicio || '',
                      periodo2_fin: conv.periodo2_fin || '',
                    })}
                    className="text-xs text-itd-navyDark/50 underline decoration-dotted hover:text-itd-navy"
                    title="Solo para cambiar el nombre, año o fechas de periodo de la convocatoria (se hace pocas veces al año)"
                  >
                    Editar fechas de convocatoria
                  </button>
                  <button
                    onClick={() => alternarActivoConvocatoria(conv)}
                    className="text-xs rounded-lg border border-itd-navy/20 px-3 py-1.5 hover:bg-itd-sand"
                    title="Reversible: solo la oculta de la vista de inscripción, no borra nada"
                  >
                    {conv.activo ? 'Dar de baja' : 'Dar de alta'}
                  </button>
                  <button
                    onClick={() => eliminarConvocatoria(conv)}
                    className="text-xs rounded-lg border border-itd-guinda/30 text-itd-guinda px-3 py-1.5 hover:bg-itd-guinda/5"
                    title="Solo funciona si la convocatoria no tiene cursos; si ya tiene, no hace nada"
                  >
                    Eliminar
                  </button>
                </div>
              </div>

              {expandidaId === conv.id && (
                <div className="border-t border-itd-navy/10 bg-itd-sand/30 p-4 space-y-3">
                  {(() => {
                    const listaConv = cursosPorConvocatoria[conv.id] || []
                    const hayRegularesBorrador = listaConv.some((c) => {
                      const s = normalizarSemanaPeriodo(c.semana || '')
                      return (s === 'PERIODO_1' || s === 'PERIODO_2') && c.status !== 'activo'
                    })
                    const hayRegularesActivos = listaConv.some((c) => {
                      const s = normalizarSemanaPeriodo(c.semana || '')
                      return (s === 'PERIODO_1' || s === 'PERIODO_2') && c.status === 'activo'
                    })
                    const countExtemporaneos = listaConv.filter((c) => esPeriodoExtemporaneo(c.semana || '')).length
                    return (
                      <>
                        <div className="flex flex-wrap justify-between items-center gap-2">
                          <h3 className="text-sm font-semibold text-itd-navyDark/70">Cursos de esta convocatoria</h3>
                          <div className="flex flex-wrap items-center gap-2">
                            {hayRegularesBorrador && (
                              <button
                                type="button"
                                onClick={() => publicarOcultarRegulares(conv, 'activo')}
                                className="text-xs rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white px-3 py-1.5 font-medium cursor-pointer"
                                title="Publica únicamente los cursos de Periodo 1 y Periodo 2. Los cursos extemporáneos/dirigidos permanecen ocultos."
                              >
                                📢 Publicar Periodo 1 y 2
                              </button>
                            )}
                            {hayRegularesActivos && (
                              <button
                                type="button"
                                onClick={() => publicarOcultarRegulares(conv, 'borrador')}
                                className="text-xs rounded-lg border border-itd-navy/20 bg-white hover:bg-slate-100 text-itd-navyDark px-3 py-1.5 font-medium cursor-pointer"
                              >
                                🙈 Ocultar Periodo 1 y 2
                              </button>
                            )}
                            <button
                              onClick={async () => {
                                const base = formVacioCurso(conv.id)
                                let datos = prefill ? { ...base, ...prefill, convocatoria_id: conv.id } : base
                                if (!datos.semana && esConvocatoriaExtemporanea(conv)) {
                                  datos = { ...datos, semana: 'Extemporáneo' }
                                }
                                if (prefill?.semana === 'PERIODO_1') {
                                  datos = { ...datos, fecha_inicio: conv.periodo1_inicio || '', fecha_fin: conv.periodo1_fin || '' }
                                } else if (prefill?.semana === 'PERIODO_2') {
                                  datos = { ...datos, fecha_inicio: conv.periodo2_inicio || '', fecha_fin: conv.periodo2_fin || '' }
                                }

                                const hoy = new Date()
                                const anioActual = hoy.getFullYear()
                                const enZonaAmbigua = hoy.getMonth() + 1 >= 10 // oct, nov, dic
                                const anioSugerido = conv.anio || (enZonaAmbigua ? anioActual + 1 : anioActual)

                                setMostrarAnioFolio(enZonaAmbigua)
                                setAnioFolio(anioSugerido)
                                // Si ya viene un folio confirmado desde Preregistro, se respeta;
                                // solo se genera uno nuevo si se crea el curso directo desde aquí.
                                const folio = datos.folio || (await folioSugeridoPara(anioSugerido))

                                setHorarioPersonalizadoCurso(Boolean(datos.horario) && !HORARIOS.includes(datos.horario))
                                setFormCurso({ ...datos, folio: folio || datos.folio })
                                if (prefill) onPrefillConsumido?.()
                              }}
                              className="text-xs rounded-lg bg-itd-navy text-white px-3 py-1.5 cursor-pointer"
                            >
                              + Nuevo curso
                            </button>
                          </div>
                        </div>
                        {!conv.activo && (
                          <div className="rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-900 flex flex-wrap items-center justify-between gap-2">
                            <span>
                              ⚠️ Esta convocatoria está <strong>inactiva (dada de baja)</strong>. Sus cursos NO serán visibles para inscripción de docentes ni para registro externo hasta reactivarla.
                            </span>
                            <button
                              type="button"
                              onClick={() => alternarActivoConvocatoria(conv)}
                              className="rounded-md bg-rose-700 hover:bg-rose-800 text-white px-2.5 py-1 font-semibold cursor-pointer"
                            >
                              Dar de alta ahora
                            </button>
                          </div>
                        )}
                        {countExtemporaneos > 0 && (
                          <div className="rounded-lg border border-purple-200 bg-purple-50/70 px-3 py-2 text-xs text-purple-950">
                            🔒 Hay <strong>{countExtemporaneos}</strong> curso(s) <strong>Extemporáneo(s) / dirigido(s)</strong> en esta convocatoria. No se publican al usar "Publicar Periodo 1 y 2"; usa <strong>"🗓️ Abrir registro"</strong> en el curso específico cuando necesites que sus docentes se inscriban.
                          </div>
                        )}
                      </>
                    )
                  })()}

                  {formCurso && formCurso.convocatoria_id === conv.id && (
                    <form onSubmit={guardarCurso} className="rounded-xl border border-itd-navy/20 bg-white p-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <div className="flex gap-2">
                          <input
                            required
                            placeholder="Folio"
                            value={formCurso.folio || ''}
                            onChange={(e) => setFormCurso({ ...formCurso, folio: e.target.value })}
                            className="rounded-lg border border-itd-navy/20 px-3 py-2 text-sm flex-1"
                          />
                          {mostrarAnioFolio && (
                            <select
                              value={anioFolio}
                              onChange={(e) => regenerarFolio(Number(e.target.value))}
                              title="Año del folio (oct-dic: confirma si es de este año o el que entra)"
                              className="rounded-lg border border-itd-navy/20 px-2 py-2 text-sm"
                            >
                              <option value={new Date().getFullYear()}>{new Date().getFullYear()}</option>
                              <option value={new Date().getFullYear() + 1}>{new Date().getFullYear() + 1}</option>
                            </select>
                          )}
                        </div>
                        {!formCurso.id && (() => {
                          const matchAnio = String(formCurso.folio || '').match(/(\d{4})$/)
                          const anioDetectado = matchAnio ? Number(matchAnio[1]) : anioFolio
                          const { huecos } = calcularFoliosLibres(todosLosCursos, anioDetectado)
                          if (huecos.length === 0) return null
                          return (
                            <div className="flex flex-wrap items-center gap-1 text-[11px] text-slate-600 pt-0.5">
                              <span>Folios liberados:</span>
                              {huecos.map((f) => (
                                <button
                                  key={f}
                                  type="button"
                                  onClick={() => setFormCurso((prev) => ({ ...prev, folio: f }))}
                                  className={`font-mono px-1.5 py-0.5 rounded border cursor-pointer ${
                                    formCurso.folio === f
                                      ? 'bg-blue-600 text-white border-blue-600 font-bold'
                                      : 'bg-slate-50 text-slate-700 border-slate-300 hover:bg-blue-50'
                                  }`}
                                >
                                  {f}
                                </button>
                              ))}
                            </div>
                          )
                        })()}
                      </div>
                      {(() => {
                        const semanaNorm = normalizarSemanaPeriodo(formCurso.semana || '')
                        const esOpcionEstandar =
                          semanaNorm === '' ||
                          semanaNorm === 'PERIODO_1' ||
                          semanaNorm === 'PERIODO_2' ||
                          semanaNorm === 'Extemporáneo'
                        return (
                          <div className="flex gap-2">
                            <select
                              required
                              value={esOpcionEstandar ? semanaNorm : '__OTRO__'}
                              onChange={(e) => {
                                const val = e.target.value
                                if (val === '__OTRO__') {
                                  setFormCurso((prev) => ({ ...prev, semana: esOpcionEstandar ? 'Semana ' : prev.semana }))
                                  return
                                }
                                const auto =
                                  val === 'PERIODO_1'
                                    ? {
                                        fecha_inicio: conv.periodo1_inicio || formCurso.fecha_inicio || '',
                                        fecha_fin: conv.periodo1_fin || formCurso.fecha_fin || '',
                                      }
                                    : val === 'PERIODO_2'
                                    ? {
                                        fecha_inicio: conv.periodo2_inicio || formCurso.fecha_inicio || '',
                                        fecha_fin: conv.periodo2_fin || formCurso.fecha_fin || '',
                                      }
                                    : {}
                                setFormCurso((prev) => ({ ...prev, semana: val, ...auto }))
                              }}
                              className="rounded-lg border border-itd-navy/20 px-3 py-2 text-sm flex-1 bg-white"
                            >
                              <option value="">Periodo o Semana…</option>
                              <option value="PERIODO_1">
                                PERIODO_1{conv.periodo1_inicio && conv.periodo1_fin ? ` (${conv.periodo1_inicio} a ${conv.periodo1_fin})` : ''}
                              </option>
                              <option value="PERIODO_2">
                                PERIODO_2{conv.periodo2_inicio && conv.periodo2_fin ? ` (${conv.periodo2_inicio} a ${conv.periodo2_fin})` : ''}
                              </option>
                              <option value="Extemporáneo">Extemporáneo</option>
                              <option value="__OTRO__">Otro (escribir manualmente)…</option>
                            </select>
                            {!esOpcionEstandar && (
                              <input
                                required
                                placeholder="Especificar periodo"
                                value={formCurso.semana || ''}
                                onChange={(e) => setFormCurso((prev) => ({ ...prev, semana: e.target.value }))}
                                className="rounded-lg border border-itd-navy/20 px-3 py-2 text-sm w-36"
                              />
                            )}
                          </div>
                        )
                      })()}
                      <input required placeholder="Nombre del curso" value={formCurso.nombre || ''} onChange={(e) => setFormCurso({ ...formCurso, nombre: e.target.value })} className="rounded-lg border border-itd-navy/20 px-3 py-2 text-sm sm:col-span-2" />
                      <div className="sm:col-span-2 rounded-lg border border-itd-navy/15 bg-slate-50/70 p-2.5">
                        <label className="block text-xs font-semibold text-itd-navyDark/80 mb-1.5">
                          Instructor(es)
                        </label>
                        <MultiInstructorInput
                          value={formCurso.instructor || ''}
                          onChange={(val) => setFormCurso({ ...formCurso, instructor: val })}
                          sugerencias={docentesNombres}
                          compact
                        />
                      </div>
                      <input placeholder="Departamento" value={formCurso.departamento || ''} onChange={(e) => setFormCurso({ ...formCurso, departamento: e.target.value })} className="rounded-lg border border-itd-navy/20 px-3 py-2 text-sm sm:col-span-2" />
                      <textarea
                        placeholder="Objetivo del curso (aparece en el Programa Institucional)"
                        value={formCurso.objetivo || ''}
                        onChange={(e) => setFormCurso({ ...formCurso, objetivo: e.target.value })}
                        rows={2}
                        className="rounded-lg border border-itd-navy/20 px-3 py-2 text-sm sm:col-span-2"
                      />
                      <label className="text-xs text-itd-navyDark/60">
                        Fecha inicio
                        <input
                          required
                          type="date"
                          value={formCurso.fecha_inicio || ''}
                          onChange={(e) => {
                            const nuevaIni = e.target.value
                            setFormCurso((prev) => ({
                              ...prev,
                              fecha_inicio: nuevaIni,
                              semana: inferirPeriodoPorFechas(nuevaIni, prev.fecha_fin, conv, prev.semana),
                            }))
                          }}
                          className="w-full rounded-lg border border-itd-navy/20 px-3 py-2 text-sm mt-1"
                        />
                      </label>
                      <label className="text-xs text-itd-navyDark/60">
                        Fecha fin
                        <input
                          required
                          type="date"
                          value={formCurso.fecha_fin || ''}
                          onChange={(e) => {
                            const nuevaFin = e.target.value
                            setFormCurso((prev) => ({
                              ...prev,
                              fecha_fin: nuevaFin,
                              semana: inferirPeriodoPorFechas(prev.fecha_inicio, nuevaFin, conv, prev.semana),
                            }))
                          }}
                          className="w-full rounded-lg border border-itd-navy/20 px-3 py-2 text-sm mt-1"
                        />
                      </label>
                      <input required type="number" placeholder="Horas" value={formCurso.horas || ''} onChange={(e) => setFormCurso({ ...formCurso, horas: e.target.value })} className="rounded-lg border border-itd-navy/20 px-3 py-2 text-sm" />
                      <div className="space-y-1">
                        <input
                          required
                          type="number"
                          min={1}
                          placeholder="Cupo máximo (ej. 20, 30, 50…)"
                          value={formCurso.cupo_max || ''}
                          onChange={(e) => setFormCurso({ ...formCurso, cupo_max: e.target.value })}
                          className="w-full rounded-lg border border-itd-navy/20 px-3 py-2 text-sm"
                        />
                        <div className="flex flex-wrap items-center gap-1 text-[11px] text-slate-500">
                          <span>Cupo rápido:</span>
                          {[15, 20, 25, 30, 50, 100].map((cVal) => (
                            <button
                              key={cVal}
                              type="button"
                              onClick={() => setFormCurso({ ...formCurso, cupo_max: cVal })}
                              className={`px-1.5 py-0.5 rounded border font-semibold cursor-pointer ${
                                Number(formCurso.cupo_max) === cVal
                                  ? 'bg-itd-navy text-white border-itd-navy'
                                  : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-300'
                              }`}
                            >
                              {cVal}
                            </button>
                          ))}
                        </div>
                      </div>
                      {(() => {
                        const esHorarioEstandar = HORARIOS.includes(formCurso.horario || '')
                        const mostrarCustom =
                          horarioPersonalizadoCurso || (Boolean(formCurso.horario) && !esHorarioEstandar)
                        return (
                          <div className="space-y-1.5">
                            <select
                              required={!mostrarCustom}
                              value={mostrarCustom ? '__OTRO__' : (formCurso.horario || '')}
                              onChange={(e) => {
                                const val = e.target.value
                                if (val === '__OTRO__') {
                                  setHorarioPersonalizadoCurso(true)
                                  setFormCurso((prev) => ({
                                    ...prev,
                                    horario: HORARIOS.includes(prev.horario || '') ? '' : prev.horario,
                                  }))
                                  return
                                }
                                setHorarioPersonalizadoCurso(false)
                                setFormCurso((prev) => ({ ...prev, horario: val }))
                              }}
                              className="w-full rounded-lg border border-itd-navy/20 px-3 py-2 text-sm bg-white"
                            >
                              <option value="">Horario…</option>
                              {HORARIOS.map((h) => (
                                <option key={h} value={h}>{h}</option>
                              ))}
                              <option value="__OTRO__">Otro horario (personalizado)…</option>
                            </select>
                            {mostrarCustom && (
                              <input
                                required
                                type="text"
                                placeholder="Ej. 17:00 A 19:00 HRS"
                                value={formCurso.horario || ''}
                                onChange={(e) => setFormCurso((prev) => ({ ...prev, horario: e.target.value.toUpperCase() }))}
                                className="w-full rounded-lg border border-purple-300 bg-purple-50/40 px-3 py-2 text-sm uppercase"
                              />
                            )}
                          </div>
                        )
                      })()}
                      <select value={formCurso.tipo || 'Docente'} onChange={(e) => setFormCurso({ ...formCurso, tipo: e.target.value })} className="rounded-lg border border-itd-navy/20 px-3 py-2 text-sm sm:col-span-2">
                        {TIPOS_CURSO.map((t) => <option key={t} value={t}>{t}</option>)}
                      </select>
                      <label className="sm:col-span-2 flex items-center gap-2.5 rounded-lg border border-cyan-200 bg-cyan-50/70 px-3 py-2 text-xs font-semibold text-[#1B396A] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(formCurso.registro_externo_activo)}
                          onChange={(e) => setFormCurso({ ...formCurso, registro_externo_activo: e.target.checked })}
                          className="rounded border-cyan-400"
                        />
                        <span>🌐 Permitir registro de participantes externos (fuera del ITD, sin cuenta @itdurango.edu.mx)</span>
                      </label>
                      {formCurso.id && renderExpedienteCurso(
                        formCurso,
                        conv,
                        buscarPreregistroPorCurso(formCurso, preregistrosLista),
                        true
                      )}
                      <div className="sm:col-span-2 flex gap-2 justify-end">
                        <button type="button" onClick={() => { setFormCurso(null); setHorarioPersonalizadoCurso(false) }} className="rounded-lg px-4 py-2 text-sm text-itd-navyDark/60">Cancelar</button>
                        <button type="submit" disabled={guardando} className="rounded-lg bg-itd-navy text-white px-4 py-2 text-sm font-medium disabled:opacity-50">
                          {guardando ? 'Guardando…' : 'Guardar'}
                        </button>
                      </div>
                    </form>
                  )}

                  {(cursosPorConvocatoria[conv.id] || []).map((curso) => {
                    const preregistroVinculado = buscarPreregistroPorCurso(curso, preregistrosLista)
                    const esExtemporaneo = esPeriodoExtemporaneo(curso.semana) || esConvocatoriaExtemporanea(conv)
                    const rangoCurso = curso.fecha_inicio && curso.fecha_fin
                      ? formatearRangoFechas(curso.fecha_inicio, curso.fecha_fin)
                      : null
                    return (
                      <div key={curso.id} className={`rounded-lg border p-3.5 flex flex-col gap-2 ${esExtemporaneo ? 'border-purple-200 bg-purple-50/20' : 'border-itd-navy/10 bg-white'}`}>
                        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-medium text-itd-navyDark flex flex-wrap items-center gap-2">
                              <span>{curso.nombre}</span>
                              {esExtemporaneo && (
                                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-purple-100 text-purple-800 border border-purple-200">
                                  📌 Extemporáneo (dirigido)
                                </span>
                              )}
                              {curso.status !== 'activo' ? (
                                <span className="text-xs text-amber-600">(borrador · no visible)</span>
                              ) : esExtemporaneo ? (
                                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
                                  🟢 Registro extemporáneo abierto
                                </span>
                              ) : null}
                              {Boolean(curso.registro_externo_activo) && (
                                <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-cyan-100 text-cyan-900 border border-cyan-300">
                                  🌐 Reg. externo activo
                                </span>
                              )}
                              {Boolean(curso.registro_externo_activo) && !registroExternoHabilitado && (
                                <button
                                  type="button"
                                  disabled={guardandoConfigExterno}
                                  onClick={alternarBotonExternoGlobal}
                                  title="Haz clic aquí para encender también el botón global en la pantalla de Login"
                                  className="text-[11px] font-semibold px-2 py-0.5 rounded bg-amber-100 hover:bg-amber-200 text-amber-950 border border-amber-300 cursor-pointer disabled:opacity-50"
                                >
                                  ⚠️ Falta habilitar botón en Login (clic para activar)
                                </button>
                              )}
                              {curso.cerrado_manualmente && <span className="text-xs text-itd-guinda">(inscripciones cerradas)</span>}
                            </p>
                            <p className="text-xs text-itd-navyDark/60 mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                              <span>Folio {curso.folio}</span>
                              {!esExtemporaneo && curso.semana && <span>· {etiquetaPeriodoCorto(curso.semana)}</span>}
                              {rangoCurso && <span className="font-medium text-slate-700">· 📅 {rangoCurso}</span>}
                              {curso.instructor && (
                                <span className="font-medium text-slate-700 inline-flex items-center gap-1">
                                  · 👨‍🏫 {curso.instructor}
                                  {separarInstructores(curso.instructor).length > 1 && (
                                    <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-purple-100 text-purple-800 border border-purple-200">
                                      👥 {separarInstructores(curso.instructor).length} instructores
                                    </span>
                                  )}
                                </span>
                              )}
                              <span>· {curso.tipo} · {curso.horas} hrs · {curso.horario || 'sin horario'} · cupo <strong className="text-itd-navy">{curso.cupo_max ?? 30}</strong></span>
                            </p>
                            <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                              <span className="text-slate-500 font-medium">Ajustar cupo:</span>
                              {[15, 20, 25, 30, 50].map((val) => (
                                <button
                                  key={val}
                                  type="button"
                                  onClick={() => actualizarCupoCurso(curso, val)}
                                  title={`Cambiar cupo máximo de este curso a ${val} lugares`}
                                  className={`px-2 py-0.5 rounded border font-semibold transition cursor-pointer ${
                                    Number(curso.cupo_max ?? 30) === val
                                      ? 'bg-itd-navy text-white border-itd-navy'
                                      : 'bg-slate-50 hover:bg-purple-50 text-slate-700 border-slate-300'
                                  }`}
                                >
                                  {val}
                                </button>
                              ))}
                              {editandoCupoCurso?.id === curso.id ? (
                                <span className="inline-flex items-center gap-1">
                                  <input
                                    type="number"
                                    min={1}
                                    value={editandoCupoCurso.valor}
                                    onChange={(e) => setEditandoCupoCurso({ id: curso.id, valor: e.target.value })}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') {
                                        e.preventDefault()
                                        actualizarCupoCurso(curso, editandoCupoCurso.valor)
                                      } else if (e.key === 'Escape') {
                                        setEditandoCupoCurso(null)
                                      }
                                    }}
                                    className="w-16 rounded border border-itd-navy/40 px-1.5 py-0.5 text-[11px] bg-white"
                                    autoFocus
                                  />
                                  <button
                                    type="button"
                                    onClick={() => actualizarCupoCurso(curso, editandoCupoCurso.valor)}
                                    className="px-2 py-0.5 rounded bg-itd-navy text-white font-semibold cursor-pointer"
                                  >
                                    Guardar
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setEditandoCupoCurso(null)}
                                    className="px-1 text-slate-500 hover:text-slate-700 font-bold cursor-pointer"
                                  >
                                    ✕
                                  </button>
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setEditandoCupoCurso({
                                      id: curso.id,
                                      valor: String(Number(curso.cupo_max ?? 30)),
                                    })
                                  }
                                  title="Escribir cualquier cantidad de cupo (ej. 10, 18, 20, 40)"
                                  className="px-2 py-0.5 rounded border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 font-semibold cursor-pointer"
                                >
                                  ✏️ Otro
                                </button>
                              )}
                            </div>
                            {(() => {
                              const evCurso = preregistroVinculado ? evaluacionesPorPreregistro[preregistroVinculado.id] : null
                              const instructorEv = (evCurso?.instructor_nombre || '').trim()
                              if (!instructorEv || instructorEv.toUpperCase() === (curso.instructor || '').trim().toUpperCase()) return null
                              return (
                                <button
                                  type="button"
                                  onClick={() => aplicarInstructorEvaluacion(curso, instructorEv)}
                                  className="mt-1 inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-0.5 rounded bg-amber-100 hover:bg-amber-200 text-amber-950 border border-amber-300 cursor-pointer"
                                >
                                  ⚠️ En Criterios figura como instructor: <strong>{instructorEv}</strong> (clic para corregir)
                                </button>
                              )
                            })()}
                          </div>
                          <div className="flex flex-col gap-1.5 w-full sm:w-48 shrink-0">
                            {(preregistroVinculado || curso.id) && (
                              <button
                                type="button"
                                onClick={() => setDocumentosCursoId(documentosCursoId === curso.id ? null : curso.id)}
                                className={`w-full text-center text-xs rounded-lg px-3 py-1.5 font-medium cursor-pointer ${
                                  documentosCursoId === curso.id
                                    ? 'bg-blue-50 text-blue-800 border border-blue-300'
                                    : 'border border-blue-200 text-blue-700 hover:bg-blue-50'
                                }`}
                              >
                                {preregistroVinculado ? '📄 Documentos' : '📁 Evidencias'}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setGestionInscritosCursoId(gestionInscritosCursoId === curso.id ? null : curso.id)}
                              className={`w-full text-center text-xs rounded-lg px-3 py-1.5 font-medium cursor-pointer ${gestionInscritosCursoId === curso.id ? 'bg-itd-sand border border-itd-navy/20' : 'border border-itd-navy/20 hover:bg-itd-sand'}`}
                            >
                              Inscritos
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                const horarioCurso = curso.horario || ''
                                setHorarioPersonalizadoCurso(Boolean(horarioCurso) && !HORARIOS.includes(horarioCurso))
                                setFormCurso({
                                  ...curso,
                                  semana: normalizarSemanaPeriodo(curso.semana || ''),
                                  instructor: curso.instructor || '',
                                  departamento: curso.departamento || '',
                                  objetivo: curso.objetivo || '',
                                  fecha_inicio: curso.fecha_inicio || '',
                                  fecha_fin: curso.fecha_fin || '',
                                  horas: curso.horas || '',
                                  horario: horarioCurso
                                })
                              }}
                              className="w-full text-center text-xs rounded-lg border border-itd-navy/20 px-3 py-1.5 hover:bg-itd-sand cursor-pointer"
                            >
                              Editar
                            </button>
                            <button
                              type="button"
                              disabled={actualizandoExternoCursoId === curso.id}
                              onClick={() => alternarRegistroExternoCurso(curso)}
                              className={`w-full text-center text-xs rounded-lg px-3 py-1.5 font-medium cursor-pointer disabled:opacity-50 ${
                                curso.registro_externo_activo
                                  ? 'bg-cyan-700 text-white hover:bg-cyan-800'
                                  : 'border border-cyan-300 bg-cyan-50 text-cyan-900 hover:bg-cyan-100'
                              }`}
                              title="Permite o bloquea que personas externas al ITD se registren a ESTE curso desde la pantalla de Login sin requerir correo @itdurango.edu.mx"
                            >
                              {actualizandoExternoCursoId === curso.id
                                ? 'Guardando…'
                                : curso.registro_externo_activo
                                  ? '🌐 Reg. externo ON'
                                  : '🌐 Activar reg. externo'}
                            </button>
                            <button
                              type="button"
                              onClick={() => alternarPublicacion(curso)}
                              className={`w-full text-center text-xs rounded-lg px-3 py-1.5 font-medium cursor-pointer ${
                                curso.status === 'activo'
                                  ? 'border border-itd-navy/20 hover:bg-itd-sand'
                                  : esExtemporaneo
                                    ? 'bg-purple-700 text-white hover:bg-purple-800'
                                    : 'bg-itd-navy text-white hover:bg-itd-navyDark'
                              }`}
                              title={esExtemporaneo
                                ? 'Abre o cierra la visibilidad de SOLO este curso extemporáneo para que los docentes correspondientes puedan registrarse'
                                : undefined}
                            >
                              {curso.status === 'activo'
                                ? (esExtemporaneo ? '🔒 Ocultar registro' : 'Ocultar')
                                : (esExtemporaneo ? '🗓️ Abrir registro' : 'Publicar →')}
                            </button>
                            <button
                              type="button"
                              onClick={() => alternarCierreCurso(curso)}
                              className="w-full text-center text-xs rounded-lg border border-itd-navy/20 px-3 py-1.5 hover:bg-itd-sand cursor-pointer"
                            >
                              {curso.cerrado_manualmente ? 'Reabrir' : 'Cerrar inscripciones'}
                            </button>
                            <button
                              type="button"
                              onClick={() => eliminarCurso(curso)}
                              className="w-full text-center text-xs rounded-lg border border-itd-guinda/30 text-itd-guinda px-3 py-1.5 hover:bg-itd-guinda/5 cursor-pointer"
                            >
                              Eliminar
                            </button>
                          </div>
                        </div>

                        {documentosCursoId === curso.id && (
                          renderExpedienteCurso(curso, conv, preregistroVinculado, false)
                        )}
                        
                        {gestionInscritosCursoId === curso.id && (
                          <GestionInscritosCurso cursoId={curso.id} cupoMax={curso.cupo_max} />
                        )}
                      </div>
                    )
                  })}

                  {(cursosPorConvocatoria[conv.id] || []).length === 0 && (
                    <p className="text-sm text-itd-navyDark/50 text-center py-4">Sin cursos todavía.</p>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      <ModalExpedientePDF
        expediente={expedienteModal}
        onCerrar={cerrarExpedienteModal}
      />

      <RegistroExternoModal
        abierto={modalExternoPreviewAbierto}
        cursos={todosLosCursos
          .filter((c) => {
            const conv = convocatorias.find((cv) => cv.id === c.convocatoria_id)
            return Boolean(c.registro_externo_activo) && !c.cerrado_manualmente && Boolean(conv?.activo)
          })
          .map((c) => ({ ...c, cupo_disponible: c.cupo_max ?? 30 }))}
        onCerrar={() => setModalExternoPreviewAbierto(false)}
        onRegistroCompletado={() => {
          cargarDocumentosVinculados()
          if (expandidaId) cargarCursos(expandidaId)
        }}
      />

      {editandoCriterios && (
        <EvaluacionInstructor
          preregistro={editandoCriterios.preregistro}
          docente={{ id: editandoCriterios.preregistro.docente_id }}
          evaluacionExistente={editandoCriterios.evaluacion}
          permitirEdicion={esSuperAdmin}
          onCerrar={() => setEditandoCriterios(null)}
          onEvaluacionGuardada={async (saved) => {
            if (saved?.preregistro_id) {
              setEvaluacionesPorPreregistro((prev) => ({
                ...prev,
                [saved.preregistro_id]: saved,
              }))
            }
            setAvisoMsg(
              `✅ Criterios evaluados de "${editandoCriterios.preregistro.curso}" actualizados correctamente.`
            )
            await Promise.all([
              cargarDocumentosVinculados(),
              editandoCriterios.convocatoriaId ? cargarCursos(editandoCriterios.convocatoriaId) : Promise.resolve(),
            ])
          }}
        />
      )}
    </div>
  )
}