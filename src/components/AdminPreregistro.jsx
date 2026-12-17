// src/components/AdminPreregistro.jsx
import { useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabaseClient'
import { descargarCriteriosInstructor } from '../lib/criteriosInstructor'
import { descargarOficioRegistro } from '../lib/oficio'
import { formatearRangoFechas } from '../lib/formatoFechas'
import {
  buscarCursoAsociado,
  calcularFoliosLibres,
  esConvocatoriaExtemporanea,
  esPeriodoExtemporaneo,
  normalizarSemanaPeriodo,
  resolverFechasPreregistro,
  seleccionarConvocatoriaPrincipal,
  inferirPeriodoPorFechas,
  DEPARTAMENTOS_PREREGISTRO,
  MODALIDADES_PREREGISTRO,
  HORARIOS_PREREGISTRO,
  PREFIJOS_LUGAR_PREREGISTRO,
  CARGOS_JEFATURA_SUGERIDOS,
} from '../lib/preregistroCursoMatch'
import { imprimirExpedienteCompletoPDF } from '../lib/expedientePreregistro'
import EvidenciasDrivePanel from './EvidenciasDrivePanel'
import {
  construirGmailRecordatorioLink,
  construirMailtoRecordatorioLink,
  construirWhatsAppRecordatorioLink,
  enviarRecordatorioPreregistro,
  estaAutoRecordatorioActivo,
  horasTranscurridasDesde,
  obtenerDocumentosFaltantes,
  obtenerUltimoRecordatorio,
  registrarRecordatorioEnviado,
  setAutoRecordatorioActivo,
  verificarYEnviarRecordatorios24h,
} from '../lib/recordatorioPreregistro'
import AutocompleteInput from './AutocompleteInput'
import EvaluacionInstructor from './EvaluacionInstructor'
import ModalExpedientePDF from './ModalExpedientePDF'

const LIMITE_MB = 3
const LIMITE_BYTES = LIMITE_MB * 1024 * 1024

function etiquetaPeriodo(p) {
  const norm = normalizarSemanaPeriodo(p)
  if (norm === 'PERIODO_1') return 'Periodo 1'
  if (norm === 'PERIODO_2') return 'Periodo 2'
  if (esPeriodoExtemporaneo(norm)) return 'Extemporáneo (dirigido)'
  return p || 'Sin periodo'
}

function esErrorColumnaInexistente(err) {
  if (!err) return false
  const msg = `${err.message || ''} ${err.details || ''} ${err.hint || ''}`.toLowerCase()
  return err.code === '42703' || err.code === 'PGRST204' || msg.includes('column') || msg.includes('schema cache')
}

function aMayusculas(texto) {
  return String(texto || '').toUpperCase()
}

function validarLugar(lugar, modalidad) {
  if (modalidad === 'Virtual') return true
  const l = String(lugar || '').trim().toUpperCase()
  return PREFIJOS_LUGAR_PREREGISTRO.some((prefijo) => l.startsWith(prefijo))
}

export default function AdminPreregistro({ onAprobar, esSuperAdmin = false }) {
  const [lista, setLista] = useState(null)
  const [cursosAsociados, setCursosAsociados] = useState({})
  const [todosLosCursos, setTodosLosCursos] = useState([])
  const [tipoSeleccionado, setTipoSeleccionado] = useState({})
  const [folioSeleccionado, setFolioSeleccionado] = useState({})
  const [anioFolio, setAnioFolio] = useState(new Date().getFullYear())
  const [mostrarAnioFolio, setMostrarAnioFolio] = useState(false)
  const [verAprobados, setVerAprobados] = useState(true)
  const [busquedaAprobados, setBusquedaAprobados] = useState('')
  const [evaluaciones, setEvaluaciones] = useState({})
  const [convActiva, setConvActiva] = useState(null)
  const [convocatoriasActivas, setConvocatoriasActivas] = useState([])
  const [convDestinoSeleccionada, setConvDestinoSeleccionada] = useState({})
  const [aprobandoId, setAprobandoId] = useState(null)
  const [imprimiendoId, setImprimiendoId] = useState(null)
  const [expedienteModal, setExpedienteModal] = useState(null)
  const [archivosStorageMap, setArchivosStorageMap] = useState({})
  const [subiendoDocAdmin, setSubiendoDocAdmin] = useState(null) // { id, tipo }
  const [errorSubidaStorage, setErrorSubidaStorage] = useState('')
  const [enviandoRecordatorioId, setEnviandoRecordatorioId] = useState(null)
  const [enviandoLote24h, setEnviandoLote24h] = useState(false)
  const [autoRecordatorio24h, setAutoRecordatorio24h] = useState(() => estaAutoRecordatorioActivo())
  const [docentesNombres, setDocentesNombres] = useState([])
  const folioCambioAnioRef = useRef(false)

  // Estado para modal de edición del Superadministrador
  const [editandoItem, setEditandoItem] = useState(null) // { item, cursoAsociado, folioOriginal, cursoIdOriginal }
  const [formEdit, setFormEdit] = useState(null)
  const [alcanceEdit, setAlcanceEdit] = useState('MISMO')
  const [horarioPersonalizadoEdit, setHorarioPersonalizadoEdit] = useState(false)
  const [archivosEdit, setArchivosEdit] = useState({ cvu: null, fichaTecnica: null })
  const [infoArchivosEdit, setInfoArchivosEdit] = useState({
    cvu: { error: null, peso: null },
    fichaTecnica: { error: null, peso: null },
  })
  const [editandoCriterios, setEditandoCriterios] = useState(null) // { item, evaluacion }
  const [guardandoEdit, setGuardandoEdit] = useState(false)
  const [errorEdit, setErrorEdit] = useState('')
  const [avisoExito, setAvisoExito] = useState('')
  const [errorRecordatorio, setErrorRecordatorio] = useState(null)
  const [verMapaFolios, setVerMapaFolios] = useState(false)
  const [liberandoCursoId, setLiberandoCursoId] = useState(null)

  useEffect(() => {
    const hoy = new Date()
    const enZonaAmbigua = hoy.getMonth() + 1 >= 10
    setMostrarAnioFolio(enZonaAmbigua)
    setAnioFolio(enZonaAmbigua ? hoy.getFullYear() + 1 : hoy.getFullYear())
    cargar().then(() => {
      ejecutarRevisionAutomatica24h()
    })
    cargarDocentesNombres()
  }, [])

  useEffect(() => {
    if (lista) {
      sugerirFolios(anioFolio, lista.filter((i) => i.estado !== 'aprobado'), cursosAsociados)
    }
  }, [lista, anioFolio, cursosAsociados])

  async function cargarDocentesNombres() {
    const { data } = await supabase
      .from('docentes')
      .select('nombre_completo')
      .order('nombre_completo', { ascending: true })
    if (data) setDocentesNombres(data.map((d) => d.nombre_completo))
  }

  async function cargar() {
    // 1. Cargar convocatorias activas y seleccionar la principal (regular)
    const { data: convsActivas } = await supabase
      .from('convocatorias')
      .select('*')
      .eq('activo', true)
      .order('fecha_inicio', { ascending: false })
    const listaConvs = convsActivas || []
    const conv = seleccionarConvocatoriaPrincipal(listaConvs)
    setConvocatoriasActivas(listaConvs)
    setConvActiva(conv)

    // 2. Cargar preregistros, cursos existentes y evaluaciones en paralelo
    const [{ data }, { data: cursosData }, { data: evalData }] = await Promise.all([
      supabase
        .from('preregistro_cursos')
        .select('*, docentes(nombre_completo, email, telefono, departamento)')
        .order('created_at', { ascending: false }),
      supabase
        .from('cursos')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(2000),
      supabase.from('evaluaciones_instructores').select('*'),
    ])

    const preregistros = data || []
    const cursosLista = cursosData || []
    setTodosLosCursos(cursosLista)

    const mapaCursos = {}
    preregistros.forEach((item) => {
      const asociado = buscarCursoAsociado(item, cursosLista, conv?.id)
      if (asociado) mapaCursos[item.id] = asociado
    })
    setCursosAsociados(mapaCursos)

    // Pre-poblar tipo y convocatoria destino sugerida para propuestas pendientes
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

    const convsExtemporaneas = listaConvs.filter((c) => esConvocatoriaExtemporanea(c))
    setConvDestinoSeleccionada((prev) => {
      const next = { ...prev }
      preregistros.forEach((item) => {
        if (next[item.id]) return
        if (mapaCursos[item.id]?.convocatoria_id) {
          next[item.id] = mapaCursos[item.id].convocatoria_id
        } else if (item.convocatoria_id && listaConvs.some((c) => c.id === item.convocatoria_id)) {
          next[item.id] = item.convocatoria_id
        } else if (esPeriodoExtemporaneo(item.periodo) && convsExtemporaneas.length > 0) {
          const ini = String(item.fecha_inicio || '').slice(0, 10)
          const matchPorFecha = ini
            ? convsExtemporaneas.find(
                (c) => (!c.fecha_inicio || ini >= c.fecha_inicio) && (!c.fecha_fin || ini <= c.fecha_fin)
              )
            : null
          next[item.id] = (matchPorFecha || convsExtemporaneas[0])?.id
        } else if (conv?.id) {
          next[item.id] = conv.id
        }
      })
      return next
    })

    const mapaEval = {}
    ;(evalData || []).forEach((ev) => { mapaEval[ev.preregistro_id] = ev })
    setEvaluaciones(mapaEval)
    setLista(preregistros)

    // Verificar archivos PDF en Storage para los preregistros pendientes
    const pendientesLista = preregistros.filter((i) => i.estado !== 'aprobado')
    if (pendientesLista.length > 0) {
      const entries = await Promise.all(
        pendientesLista.map(async (item) => {
          try {
            const { data: files, error } = await supabase.storage
              .from('documentos_preregistro')
              .list(item.id)
            if (!error && Array.isArray(files)) {
              return [item.id, files.map((f) => f.name)]
            }
          } catch {}
          return [item.id, null]
        })
      )
      setArchivosStorageMap(Object.fromEntries(entries))
    } else {
      setArchivosStorageMap({})
    }
  }

  async function ejecutarRevisionAutomatica24h() {
    try {
      const { enviados } = await verificarYEnviarRecordatorios24h({ forzar: false })
      if (enviados.length > 0) {
        const nombres = enviados.map((e) => `${e.nombre || e.correo} (${e.curso})`).join(', ')
        setAvisoExito(
          `🔔 Se enviaron automáticamente ${enviados.length} recordatorio(s) (+24 hrs) por documentación incompleta a: ${nombres}.`
        )
        await cargar()
      }
    } catch {}
  }

  async function manejarEnvioExterno(item) {
    if (!item) return
    try {
      await registrarRecordatorioEnviado(item)
      setAvisoExito(
        `✅ Se abrió el recordatorio para ${item.docentes?.nombre_completo || item.docentes?.email || item.curso} y quedó registrado.`
      )
      setErrorRecordatorio(null)
      await cargar()
    } catch {}
  }

  async function manejarEnviarRecordatorio(item, faltantes, completos) {
    setEnviandoRecordatorioId(item.id)
    setErrorRecordatorio(null)
    try {
      const res = await enviarRecordatorioPreregistro({ item, faltantes, completos })
      setAvisoExito(
        `✉️ Recordatorio automático enviado vía SendGrid a ${res.correo} (${item.docentes?.nombre_completo || item.nombre_jefe || 'Docente'}) · Curso: "${res.curso || item.curso}" · Falta(n): ${faltantes.map((f) => f.etiqueta).join(', ')}. (Nota: como se envía desde el servidor de Supabase/SendGrid directo a la bandeja del destinatario, no aparecerá en tu carpeta "Enviados" de Gmail).`
      )
      await cargar()
    } catch (e) {
      setErrorRecordatorio({
        mensaje: e?.message || String(e),
        item,
        faltantes,
        linkGmail: construirGmailRecordatorioLink(item, faltantes, completos),
        linkMailto: construirMailtoRecordatorioLink(item, faltantes, completos),
        linkWhatsApp: construirWhatsAppRecordatorioLink(item, faltantes),
      })
    } finally {
      setEnviandoRecordatorioId(null)
    }
  }

  async function manejarEnviarLote24h() {
    setEnviandoLote24h(true)
    setErrorRecordatorio(null)
    try {
      const { enviados, errores } = await verificarYEnviarRecordatorios24h({ forzar: true })
      if (enviados.length > 0) {
        setAvisoExito(
          `✉️ Se enviaron ${enviados.length} recordatorio(s) de documentación pendiente (+24 hrs): ${enviados.map((e) => e.correo).join(', ')}.`
        )
        await cargar()
      } else if (errores.length > 0) {
        const primerError = errores[0]
        const itemFallido = (lista || []).find((i) => i.id === primerError.id) || null
        let faltantesItem = []
        let completosItem = []
        if (itemFallido) {
          const resDocs = obtenerDocumentosFaltantes(
            itemFallido,
            evaluaciones[itemFallido.id] || null,
            archivosStorageMap[itemFallido.id] ?? null
          )
          faltantesItem = resDocs.faltantes
          completosItem = resDocs.completos
        }
        setErrorRecordatorio({
          mensaje: errores.map((e) => `${e.curso}: ${e.error}`).join(' | '),
          item: itemFallido,
          faltantes: faltantesItem,
          linkGmail: itemFallido ? construirGmailRecordatorioLink(itemFallido, faltantesItem, completosItem) : '',
          linkMailto: itemFallido ? construirMailtoRecordatorioLink(itemFallido, faltantesItem, completosItem) : '',
          linkWhatsApp: itemFallido ? construirWhatsAppRecordatorioLink(itemFallido, faltantesItem) : '',
        })
      } else {
        setAvisoExito('ℹ️ No hay preregistros pendientes con más de 24 horas sin documentación o sin recordatorio reciente.')
      }
    } finally {
      setEnviandoLote24h(false)
    }
  }

  async function sugerirFolios(anio, pendientesActuales, mapaCursos = {}) {
    const { data: base } = await supabase.rpc('siguiente_folio_curso', { anio })
    const match = base?.match(/TNM-054-(\d{2})-(\d{4})/)
    let n = match ? parseInt(match[1], 10) : 1
    const foliosOcupadosSet = new Set((todosLosCursos || []).map((c) => String(c.folio || '').trim()).filter(Boolean))

    const nuevos = {}
    pendientesActuales.forEach((item) => {
      const folioExistente = item.folio_asignado || mapaCursos[item.id]?.folio
      if (folioExistente) {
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
        } else if (prev[item.id] && !folioCambioAnioRef.current && !foliosOcupadosSet.has(String(prev[item.id]).trim())) {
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
    const cursoVinc =
      cursosAsociados[item.id] ||
      (item.curso_id ? todosLosCursos.find((c) => c.id === item.curso_id) : null) ||
      (item.folio_asignado ? todosLosCursos.find((c) => c.folio === item.folio_asignado) : null)

    const folioVinc = cursoVinc?.folio || item.folio_asignado || ''
    const mensaje = cursoVinc
      ? `La propuesta "${item.curso}" tiene un curso registrado en Convocatorias (Folio ${folioVinc}).\n\n¿Deseas eliminar también ese curso de Convocatorias para liberar su folio ${folioVinc}?\n\n(Esta acción borrará sus inscripciones si tuviera y dejará libre el folio).`
      : `¿Borrar la propuesta "${item.curso}"?`

    if (!confirm(mensaje)) return

    if (cursoVinc?.id) {
      const { error: errInsc } = await supabase.from('inscripciones').delete().eq('curso_id', cursoVinc.id)
      if (errInsc) {
        alert('No se pudieron limpiar las inscripciones del curso vinculado: ' + errInsc.message)
        return
      }
      const { error: errCursoDel } = await supabase.from('cursos').delete().eq('id', cursoVinc.id)
      if (errCursoDel) {
        alert('No se pudo eliminar el curso en Convocatorias para liberar el folio: ' + errCursoDel.message)
        return
      }
    }

    const { error: errPreregDel } = await supabase.from('preregistro_cursos').delete().eq('id', item.id)
    if (errPreregDel) {
      alert('No se pudo borrar el preregistro: ' + errPreregDel.message)
      return
    }

    if (folioVinc) {
      setAvisoExito(`🗑️ Se eliminó "${item.curso}" y quedó liberado el folio ${folioVinc}.`)
    }
    await cargar()
  }

  async function liberarCursoDeFolio(cursoOcupante) {
    if (!cursoOcupante?.id) return
    if (
      !confirm(
        `El folio ${cursoOcupante.folio} sigue ocupado por el curso:\n"${cursoOcupante.nombre}" (${cursoOcupante.status || 'borrador'}).\n\n¿Eliminar este curso de Convocatorias (y sus inscripciones si tuviera) para liberar el folio ${cursoOcupante.folio}?`
      )
    ) {
      return
    }

    setLiberandoCursoId(cursoOcupante.id)
    try {
      const { error: errInsc } = await supabase.from('inscripciones').delete().eq('curso_id', cursoOcupante.id)
      if (errInsc) {
        alert('No se pudieron limpiar las inscripciones: ' + errInsc.message)
        return
      }

      // Desvincular preregistros que apuntaran a este curso/folio antes de borrarlo
      const vinculados = (lista || []).filter(
        (p) => p.curso_id === cursoOcupante.id || (cursoOcupante.folio && p.folio_asignado === cursoOcupante.folio)
      )
      if (vinculados.length > 0) {
        const ids = vinculados.map((p) => p.id)
        let respPrereg = await supabase
          .from('preregistro_cursos')
          .update({ estado: 'pendiente', folio_asignado: null, curso_id: null })
          .in('id', ids)
        if (respPrereg.error && esErrorColumnaInexistente(respPrereg.error)) {
          await supabase.from('preregistro_cursos').update({ estado: 'pendiente' }).in('id', ids)
        }
      }

      const { error: errDel } = await supabase.from('cursos').delete().eq('id', cursoOcupante.id)
      if (errDel) {
        alert('No se pudo eliminar el curso para liberar el folio: ' + errDel.message)
        return
      }

      setAvisoExito(`🔓 Se eliminó "${cursoOcupante.nombre}" y quedó liberado el folio ${cursoOcupante.folio}.`)
      await cargar()
    } finally {
      setLiberandoCursoId(null)
    }
  }

  async function devolverARevision(item) {
    const cursoAsoc = cursosAsociados[item.id]
    const fueEliminado = !cursoAsoc
    const mensaje = fueEliminado
      ? `El curso "${item.curso}" ya no existe en Convocatorias.\n\n¿Devolverlo a Pendientes y liberar su folio (${item.folio_asignado || 'sin folio'}) para poder aprobarlo nuevamente con un folio nuevo?`
      : `¿Devolver "${item.curso}" a Pendientes de revisar para permitir edición/re-aprobación?`
    if (!confirm(mensaje)) return

    const payloadExt = fueEliminado
      ? { estado: 'pendiente', folio_asignado: null, curso_id: null }
      : {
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

  function abrirEdicionAdmin(item) {
    const cursoAsociado = cursosAsociados[item.id] || null
    const { fechaInicio, fechaFin } = resolverFechasPreregistro(item, cursoAsociado, convActiva)
    const esTodoItd = item.dirigido_a === 'INSTITUTO TECNOLÓGICO DE DURANGO'
    const deptoDefault = item.docentes?.departamento || DEPARTAMENTOS_PREREGISTRO[0]

    setFormEdit({
      curso: item.curso || '',
      objetivo: item.objetivo || '',
      periodo: normalizarSemanaPeriodo(item.periodo || ''),
      fecha_inicio: fechaInicio ? String(fechaInicio).slice(0, 10) : '',
      fecha_fin: fechaFin ? String(fechaFin).slice(0, 10) : '',
      horario: item.horario || '',
      duracion_horas: item.duracion_horas ? String(item.duracion_horas) : '',
      modalidad: item.modalidad || '',
      lugar: item.lugar || '',
      dirigido_a: esTodoItd ? deptoDefault : (item.dirigido_a || ''),
      nombre_jefe: item.nombre_jefe || '',
      jefatura_cargo: item.jefatura_cargo || '',
      oficio_no: String(item.oficio_no || '').split('/')[0].replace(/[^0-9]/g, ''),
    })
    setAlcanceEdit(esTodoItd ? 'TODO_ITD' : 'MISMO')
    setHorarioPersonalizadoEdit(Boolean(item.horario) && !HORARIOS_PREREGISTRO.includes(item.horario))
    setArchivosEdit({ cvu: null, fichaTecnica: null })
    setInfoArchivosEdit({
      cvu: { error: null, peso: null },
      fichaTecnica: { error: null, peso: null },
    })
    setErrorEdit('')
    setEditandoItem({
      item,
      cursoAsociado,
      folioOriginal: item.folio_asignado || cursoAsociado?.folio || null,
      cursoIdOriginal: item.curso_id || cursoAsociado?.id || null,
    })
  }

  function cerrarEdicionAdmin() {
    setEditandoItem(null)
    setFormEdit(null)
    setHorarioPersonalizadoEdit(false)
    setErrorEdit('')
  }

  function manejarArchivoEdit(e, tipo, etiqueta) {
    const file = e.target.files?.[0]
    if (!file) return
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      e.target.value = ''
      setArchivosEdit((p) => ({ ...p, [tipo]: null }))
      setInfoArchivosEdit((p) => ({ ...p, [tipo]: { error: `El archivo de ${etiqueta} debe ser PDF.`, peso: null } }))
      return
    }
    if (file.size > LIMITE_BYTES) {
      e.target.value = ''
      setArchivosEdit((p) => ({ ...p, [tipo]: null }))
      setInfoArchivosEdit((p) => ({ ...p, [tipo]: { error: `El archivo de ${etiqueta} supera el límite de ${LIMITE_MB} MB.`, peso: null } }))
      return
    }
    const peso = file.size >= 1024 * 1024 ? `${(file.size / (1024 * 1024)).toFixed(2)} MB` : `${(file.size / 1024).toFixed(0)} KB`
    setArchivosEdit((p) => ({ ...p, [tipo]: file }))
    setInfoArchivosEdit((p) => ({ ...p, [tipo]: { error: null, peso } }))
  }

  async function guardarEdicionAdmin(e) {
    e.preventDefault()
    if (!editandoItem || !formEdit) return
    setErrorEdit('')
    setAvisoExito('')

    if (!formEdit.curso.trim() || !formEdit.objetivo.trim() || !formEdit.periodo || !formEdit.fecha_inicio || !formEdit.fecha_fin || !formEdit.horario || !formEdit.duracion_horas || !formEdit.modalidad || !formEdit.dirigido_a || !formEdit.nombre_jefe.trim() || !formEdit.jefatura_cargo.trim() || !formEdit.oficio_no.trim()) {
      setErrorEdit('Por favor completa todos los campos obligatorios del oficio.')
      return
    }
    if (formEdit.modalidad !== 'Virtual' && !formEdit.lugar.trim()) {
      setErrorEdit('Captura el lugar del curso o cambia la modalidad a Virtual.')
      return
    }
    if (!validarLugar(formEdit.lugar, formEdit.modalidad)) {
      setErrorEdit('El "Lugar" debe iniciar con AULA, TALLER, SALA, LABORATORIO, EDIFICIO DE o AUDIOVISUAL.')
      return
    }
    if (formEdit.fecha_fin < formEdit.fecha_inicio) {
      setErrorEdit('La fecha de fin no puede ser anterior a la fecha de inicio.')
      return
    }

    setGuardandoEdit(true)
    try {
      const dirigidoAFinal = alcanceEdit === 'TODO_ITD' ? 'INSTITUTO TECNOLÓGICO DE DURANGO' : formEdit.dirigido_a
      const { item, folioOriginal, cursoIdOriginal } = editandoItem

      const periodoNorm = normalizarSemanaPeriodo(formEdit.periodo)
      const payloadBase = {
        curso: formEdit.curso,
        objetivo: formEdit.objetivo,
        periodo: periodoNorm,
        horario: formEdit.horario,
        duracion_horas: Number(formEdit.duracion_horas),
        modalidad: formEdit.modalidad,
        lugar: formEdit.modalidad === 'Virtual' ? '' : formEdit.lugar,
        dirigido_a: dirigidoAFinal,
        nombre_jefe: formEdit.nombre_jefe,
        jefatura_cargo: formEdit.jefatura_cargo,
        oficio_no: formEdit.oficio_no,
      }
      const payloadExt = {
        ...payloadBase,
        fecha_inicio: formEdit.fecha_inicio || null,
        fecha_fin: formEdit.fecha_fin || null,
        ...(folioOriginal ? { folio_asignado: folioOriginal } : {}),
        ...(cursoIdOriginal ? { curso_id: cursoIdOriginal } : {}),
      }

      let resp = await supabase
        .from('preregistro_cursos')
        .update(payloadExt)
        .eq('id', item.id)
        .select()

      if (resp.error && esErrorColumnaInexistente(resp.error)) {
        resp = await supabase
          .from('preregistro_cursos')
          .update(payloadBase)
          .eq('id', item.id)
          .select()
      }

      if (resp.error) {
        setErrorEdit('No se pudo guardar el oficio: ' + resp.error.message)
        return
      }

      // Si el curso ya estaba aprobado y tiene un curso vinculado en `cursos`, actualizarlo también conservando su folio
      if (item.estado === 'aprobado' && cursoIdOriginal) {
        const evEdit = evaluaciones[item.id]
        const { error: errCursoSync } = await supabase
          .from('cursos')
          .update({
            semana: periodoNorm || '',
            nombre: formEdit.curso,
            objetivo: formEdit.objetivo || '',
            ...(evEdit?.instructor_nombre?.trim()
              ? { instructor: evEdit.instructor_nombre.trim() }
              : {}),
            departamento: dirigidoAFinal || item.docentes?.departamento || '',
            fecha_inicio: formEdit.fecha_inicio || null,
            fecha_fin: formEdit.fecha_fin || null,
            horas: Number(formEdit.duracion_horas),
            horario: formEdit.horario || '',
            lugar: formEdit.modalidad === 'Virtual' ? 'VIRTUAL' : (formEdit.lugar || ''),
          })
          .eq('id', cursoIdOriginal)

        if (errCursoSync) {
          console.warn('Aviso al sincronizar tabla cursos:', errCursoSync)
        }
      }

      // Reemplazar o subir PDFs solo si se seleccionaron nuevos
      if (archivosEdit.cvu) {
        await subirPdfPreregistroAdmin(item.id, '1_cvu_instructor.pdf', archivosEdit.cvu)
      }
      if (archivosEdit.fichaTecnica) {
        await subirPdfPreregistroAdmin(item.id, '2_ficha_tecnica.pdf', archivosEdit.fichaTecnica)
      }

      // Sincronizar nombre del curso en evaluación si existe
      try {
        await supabase
          .from('evaluaciones_instructores')
          .update({ curso_nombre: formEdit.curso })
          .eq('preregistro_id', item.id)
      } catch {}

      cerrarEdicionAdmin()
      setAvisoExito(
        folioOriginal
          ? `✅ Oficio "${formEdit.curso}" actualizado correctamente conservando su folio ${folioOriginal}.`
          : `✅ Oficio "${formEdit.curso}" actualizado correctamente.`
      )
      await cargar()
    } catch (err) {
      setErrorEdit('Error al actualizar: ' + (err.message || err))
    } finally {
      setGuardandoEdit(false)
    }
  }

  function cerrarExpedienteModal() {
    if (expedienteModal?.blobUrl) {
      URL.revokeObjectURL(expedienteModal.blobUrl)
    }
    setExpedienteModal(null)
  }

  async function manejarImprimirTodos(itemParaImprimir, evaluacion, folio = null, archivosLocales = null) {
    setImprimiendoId(itemParaImprimir.id)
    try {
      const convDestino =
        [convActiva, ...convocatoriasActivas].filter(Boolean).find((c) => c.id === itemParaImprimir.convocatoria_id) ||
        convActiva
      const res = await imprimirExpedienteCompletoPDF({
        item: itemParaImprimir,
        evaluacion,
        convocatoria: convDestino,
        folio,
        archivosLocales,
        modo: 'modal',
      })
      if (expedienteModal?.blobUrl) {
        URL.revokeObjectURL(expedienteModal.blobUrl)
      }
      setExpedienteModal(res)
    } catch (e) {
      alert('No se pudo imprimir el expediente completo: ' + e.message)
    } finally {
      setImprimiendoId(null)
    }
  }

  function descargarCriteriosDeItem(item, ev) {
    if (!ev) return
    descargarCriteriosInstructor({
      ...ev,
      curso_nombre: ev.curso_nombre || item.curso,
      instructor_nombre: ev.instructor_nombre || item.docentes?.nombre_completo,
      jefe_departamento: ev.jefe_departamento || item.nombre_jefe,
      cargo_evaluador: ev.cargo_evaluador || item.jefatura_cargo,
    })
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

    const convDestinoId = convDestinoSeleccionada[item.id] || cursosAsociados[item.id]?.convocatoria_id || convActiva?.id
    const convDestino = convocatoriasActivas.find((c) => c.id === convDestinoId) || convActiva

    if (!convDestino) {
      alert('No hay una convocatoria activa para asignar este curso.')
      return
    }

    setAprobandoId(item.id)

    try {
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

      const periodoNorm = normalizarSemanaPeriodo(item.periodo || '')
      const esExt = esPeriodoExtemporaneo(periodoNorm)
      const fechaInicioPeriodo = esExt
        ? null
        : periodoNorm === 'PERIODO_2'
          ? convDestino.periodo2_inicio
          : periodoNorm === 'PERIODO_1'
            ? convDestino.periodo1_inicio
            : null
      const fechaFinPeriodo = esExt
        ? null
        : periodoNorm === 'PERIODO_2'
          ? convDestino.periodo2_fin
          : periodoNorm === 'PERIODO_1'
            ? convDestino.periodo1_fin
            : null

      const fechaInicio =
        item.fecha_inicio ||
        (cursoDestino && normalizarSemanaPeriodo(cursoDestino.semana) === periodoNorm ? cursoDestino.fecha_inicio : null) ||
        fechaInicioPeriodo ||
        null
      const fechaFin =
        item.fecha_fin ||
        (cursoDestino && normalizarSemanaPeriodo(cursoDestino.semana) === periodoNorm ? cursoDestino.fecha_fin : null) ||
        fechaFinPeriodo ||
        null

      const evAprobar = evaluaciones[item.id]
      const instructorOficial =
        evAprobar?.instructor_nombre?.trim() ||
        cursoDestino?.instructor ||
        item.docentes?.nombre_completo ||
        ''

      if (cursoDestinoId) {
        const { error: errorUpdateCurso } = await supabase
          .from('cursos')
          .update({
            convocatoria_id: convDestino.id,
            folio,
            semana: periodoNorm || '',
            nombre: item.curso,
            objetivo: item.objetivo || '',
            instructor: instructorOficial,
            departamento: item.dirigido_a || item.docentes?.departamento || '',
            fecha_inicio: fechaInicio,
            fecha_fin: fechaFin,
            horas: item.duracion_horas || '',
            horario: item.horario || '',
            lugar: item.modalidad === 'Virtual' ? 'VIRTUAL' : (item.lugar || ''),
            tipo,
          })
          .eq('id', cursoDestinoId)

        if (errorUpdateCurso) {
          alert('No se pudo actualizar el curso existente: ' + errorUpdateCurso.message)
          return
        }
      } else {
        const { data: cursoCreado, error: errorCurso } = await supabase
          .from('cursos')
          .insert({
            convocatoria_id: convDestino.id,
            folio,
            semana: periodoNorm || '',
            nombre: item.curso,
            objetivo: item.objetivo || '',
            instructor: instructorOficial,
            departamento: item.dirigido_a || item.docentes?.departamento || '',
            fecha_inicio: fechaInicio,
            fecha_fin: fechaFin,
            horas: item.duracion_horas || '',
            horario: item.horario || '',
            lugar: item.modalidad === 'Virtual' ? 'VIRTUAL' : (item.lugar || ''),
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
      } else if (esExt) {
        setAvisoExito(
          `✅ Curso extemporáneo "${item.curso}" aprobado con folio ${folio} en "${convDestino.nombre}". Permanecerá oculto (borrador) aunque publiques Periodo 1 y 2; cuando necesites que sus docentes se inscriban, abre su registro en Convocatorias y cursos.`
        )
      }

      cargar()
    } finally {
      setAprobandoId(null)
    }
  }

  function obtenerUrlArchivo(registroId, nombreArchivo) {
    const { data } = supabase.storage
      .from('documentos_preregistro')
      .getPublicUrl(`${registroId}/${nombreArchivo}`)
    return data.publicUrl
  }

  async function subirPdfPreregistroAdmin(registroId, nombreArchivo, archivo) {
    const bucket = 'documentos_preregistro'
    const ruta = `${registroId}/${nombreArchivo}`
    const resp = await supabase.storage.from(bucket).upload(ruta, archivo, {
      cacheControl: '3600',
      upsert: true,
    })
    if (resp.error) {
      const msgLower = String(resp.error.message || '').toLowerCase()
      const esRls =
        msgLower.includes('row-level security') ||
        msgLower.includes('policy') ||
        String(resp.error.statusCode) === '403'
      if (esRls) {
        const retry = await supabase.storage.from(bucket).upload(ruta, archivo, {
          cacheControl: '3600',
          upsert: false,
        })
        if (!retry.error) return
        throw new Error(
          'Permisos insuficientes en Supabase Storage (RLS). Ejecuta una vez el script `supabase/storage_superadmin_permisos.sql` en Supabase -> SQL Editor para habilitar la carga de PDFs al Superadministrador y docentes.'
        )
      }
      throw resp.error
    }
  }

  async function manejarSubidaDirectaAdmin(item, tipo, file, inputEl = null) {
    if (!file) return
    const etiqueta = tipo === 'cvu' ? 'CVU del Instructor' : 'Ficha Técnica'
    const nombreArchivo = tipo === 'cvu' ? '1_cvu_instructor.pdf' : '2_ficha_tecnica.pdf'

    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      if (inputEl) inputEl.value = ''
      setErrorSubidaStorage(`El archivo para "${etiqueta}" debe ser formato PDF.`)
      return
    }
    if (file.size > LIMITE_BYTES) {
      if (inputEl) inputEl.value = ''
      setErrorSubidaStorage(
        `El archivo para "${etiqueta}" pesa ${(file.size / (1024 * 1024)).toFixed(2)} MB y supera el límite de ${LIMITE_MB} MB.`
      )
      return
    }

    setErrorSubidaStorage('')
    setAvisoExito('')
    setSubiendoDocAdmin({ id: item.id, tipo })
    try {
      await subirPdfPreregistroAdmin(item.id, nombreArchivo, file)
      const { data: filesList } = await supabase.storage
        .from('documentos_preregistro')
        .list(item.id)
      if (Array.isArray(filesList)) {
        setArchivosStorageMap((prev) => ({
          ...prev,
          [item.id]: filesList.map((f) => f.name),
        }))
      } else {
        setArchivosStorageMap((prev) => {
          const actuales = Array.isArray(prev[item.id]) ? prev[item.id] : []
          return {
            ...prev,
            [item.id]: actuales.includes(nombreArchivo) ? actuales : [...actuales, nombreArchivo],
          }
        })
      }
      setAvisoExito(`✅ ${etiqueta} subida correctamente para "${item.curso}".`)
    } catch (err) {
      console.error('Error al subir PDF desde Administración:', err)
      setErrorSubidaStorage(
        `No se pudo subir "${etiqueta}" para "${item.curso}": ${err?.message || 'Error de permisos'}`
      )
    } finally {
      if (inputEl) inputEl.value = ''
      setSubiendoDocAdmin(null)
    }
  }

  const pendientes = lista ? lista.filter((i) => i.estado !== 'aprobado') : []
  const aprobados = lista ? lista.filter((i) => i.estado === 'aprobado') : []

  function renderBarraDocumentos(item, itemParaOficio, folioActual) {
    const ev = evaluaciones[item.id]
    return (
      <div className="mt-4 p-3 bg-itd-sand/20 rounded-lg border border-itd-navy/5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-semibold text-itd-navyDark/70">Expediente del Curso (4 Documentos):</p>
          <button
            type="button"
            disabled={imprimiendoId === item.id}
            onClick={() => manejarImprimirTodos(itemParaOficio, ev, folioActual)}
            className="text-xs font-bold text-white bg-[#1B396A] hover:bg-[#152e55] px-3 py-1.5 rounded-lg shadow-2xs transition-colors cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
            title="Une en un solo PDF los 4 documentos listos para imprimir"
          >
            <span>🖨️</span>
            <span>{imprimiendoId === item.id ? 'Preparando PDF…' : 'Imprimir todos (4 docs)'}</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {item.oficio_no && convActiva && (
            <button
              type="button"
              onClick={() => descargarOficioRegistro(itemParaOficio, convActiva)}
              className="text-xs text-purple-700 bg-purple-50 border border-purple-200 px-3 py-1.5 rounded-lg hover:bg-purple-100 transition cursor-pointer"
            >
              📄 1. Oficio de Registro
            </button>
          )}

          {ev ? (
            <div className="inline-flex items-center rounded-lg border border-green-200 bg-green-50 overflow-hidden">
              <button
                type="button"
                onClick={() => descargarCriteriosDeItem(item, ev)}
                className="text-xs text-green-700 px-3 py-1.5 hover:bg-green-100 transition cursor-pointer"
              >
                📄 2. Criterios Evaluados
              </button>
              {esSuperAdmin && (
                <button
                  type="button"
                  onClick={() => setEditandoCriterios({ item, evaluacion: ev })}
                  className="text-[11px] font-semibold text-green-800 border-l border-green-200 px-2.5 py-1.5 hover:bg-green-100 transition cursor-pointer"
                  title="Editar criterios evaluados (Superadministrador)"
                >
                  ✏️ Editar
                </button>
              )}
            </div>
          ) : (
            <div className="inline-flex items-center gap-1.5">
              <span className="text-xs text-red-500 font-medium px-2 py-1.5 bg-red-50 rounded-lg border border-red-100">
                ⚠️ El jefe aún no evalúa los criterios
              </span>
              {esSuperAdmin && (
                <button
                  type="button"
                  onClick={() => setEditandoCriterios({ item, evaluacion: null })}
                  className="text-[11px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2.5 py-1.5 rounded-lg hover:bg-emerald-100 transition cursor-pointer"
                  title="Capturar criterios evaluados (Superadministrador)"
                >
                  ✏️ Evaluar
                </button>
              )}
            </div>
          )}

          {(() => {
            const listaStorage = archivosStorageMap[item.id]
            const faltaCvu = Array.isArray(listaStorage) && !listaStorage.includes('1_cvu_instructor.pdf')
            const faltaFicha = Array.isArray(listaStorage) && !listaStorage.includes('2_ficha_tecnica.pdf')
            const subiendoCvu = subiendoDocAdmin?.id === item.id && subiendoDocAdmin?.tipo === 'cvu'
            const subiendoFicha = subiendoDocAdmin?.id === item.id && subiendoDocAdmin?.tipo === 'fichaTecnica'
            return (
              <>
                {faltaCvu ? (
                  <label
                    className={`inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-lg border transition cursor-pointer ${
                      subiendoCvu
                        ? 'bg-rose-200 text-rose-900 border-rose-300 opacity-70 pointer-events-none'
                        : 'bg-rose-600 hover:bg-rose-700 text-white border-rose-700 shadow-2xs'
                    }`}
                    title="Subir CVU del Instructor (PDF) directamente al expediente"
                  >
                    <span>{subiendoCvu ? 'Subiendo CVU…' : '⚠️ 3. Falta CVU · ⬆️ Subir PDF'}</span>
                    <input
                      type="file"
                      accept="application/pdf"
                      disabled={subiendoCvu}
                      className="hidden"
                      onChange={(e) => manejarSubidaDirectaAdmin(item, 'cvu', e.target.files?.[0], e.target)}
                    />
                  </label>
                ) : (
                  <div className="inline-flex items-center rounded-lg border border-blue-200 bg-blue-50 overflow-hidden">
                    <a
                      href={obtenerUrlArchivo(item.id, '1_cvu_instructor.pdf')}
                      target="_blank"
                      rel="noreferrer"
                      className="text-xs text-blue-600 px-3 py-1.5 hover:bg-blue-100 transition"
                    >
                      📄 3. Ver CVU (PDF)
                    </a>
                    <label
                      className={`text-[11px] font-semibold text-blue-800 border-l border-blue-200 px-2 py-1.5 hover:bg-blue-100 transition cursor-pointer ${
                        subiendoCvu ? 'opacity-60 pointer-events-none' : ''
                      }`}
                      title="Reemplazar CVU (PDF)"
                    >
                      {subiendoCvu ? '…' : '🔄'}
                      <input
                        type="file"
                        accept="application/pdf"
                        disabled={subiendoCvu}
                        className="hidden"
                        onChange={(e) => manejarSubidaDirectaAdmin(item, 'cvu', e.target.files?.[0], e.target)}
                      />
                    </label>
                  </div>
                )}

                {faltaFicha ? (
                  <label
                    className={`inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-lg border transition cursor-pointer ${
                      subiendoFicha
                        ? 'bg-rose-200 text-rose-900 border-rose-300 opacity-70 pointer-events-none'
                        : 'bg-rose-600 hover:bg-rose-700 text-white border-rose-700 shadow-2xs'
                    }`}
                    title="Subir Ficha Técnica del Curso (PDF) directamente al expediente"
                  >
                    <span>{subiendoFicha ? 'Subiendo Ficha…' : '⚠️ 4. Falta Ficha Técnica · ⬆️ Subir PDF'}</span>
                    <input
                      type="file"
                      accept="application/pdf"
                      disabled={subiendoFicha}
                      className="hidden"
                      onChange={(e) => manejarSubidaDirectaAdmin(item, 'fichaTecnica', e.target.files?.[0], e.target)}
                    />
                  </label>
                ) : (
                  <div className="inline-flex items-center rounded-lg border border-blue-200 bg-blue-50 overflow-hidden">
                    <a
                      href={obtenerUrlArchivo(item.id, '2_ficha_tecnica.pdf')}
                      target="_blank"
                      rel="noreferrer"
                      className="text-xs text-blue-600 px-3 py-1.5 hover:bg-blue-100 transition"
                    >
                      📄 4. Ver Ficha Técnica (PDF)
                    </a>
                    <label
                      className={`text-[11px] font-semibold text-blue-800 border-l border-blue-200 px-2 py-1.5 hover:bg-blue-100 transition cursor-pointer ${
                        subiendoFicha ? 'opacity-60 pointer-events-none' : ''
                      }`}
                      title="Reemplazar Ficha Técnica (PDF)"
                    >
                      {subiendoFicha ? '…' : '🔄'}
                      <input
                        type="file"
                        accept="application/pdf"
                        disabled={subiendoFicha}
                        className="hidden"
                        onChange={(e) => manejarSubidaDirectaAdmin(item, 'fichaTecnica', e.target.files?.[0], e.target)}
                      />
                    </label>
                  </div>
                )}
              </>
            )
          })()}
        </div>

        <EvidenciasDrivePanel
          item={item}
          cursoAsociado={cursosAsociados[item.id] || null}
          convocatoria={convocatoriasActivas.find((c) => c.id === item.convocatoria_id) || convActiva}
          compact
        />
      </div>
    )
  }

  return (
    <div className="bg-white rounded-2xl border border-itd-navy/10 shadow-sm p-6 sm:p-8">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
        <h2 className="font-display text-xl font-semibold text-itd-navy">Revisión de Propuestas (Preregistros)</h2>
        {esSuperAdmin && (
          <span className="text-[11px] font-bold bg-amber-100 text-amber-800 border border-amber-200 px-2.5 py-0.5 rounded-full">
            🛡️ Superadministrador · Carga directa de PDFs habilitada
          </span>
        )}
      </div>
      <p className="text-sm text-itd-navyDark/60 mb-6">
        Revisa los 4 documentos de cada curso, sube o reemplaza cualquier PDF faltante, edita el oficio conservando su folio, imprime el expediente completo o aprueba el curso.
      </p>

      {avisoExito && (
        <div className="mb-5 p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs sm:text-sm font-medium flex items-center justify-between gap-3">
          <span>{avisoExito}</span>
          <button
            type="button"
            onClick={() => setAvisoExito('')}
            className="text-emerald-700 hover:text-emerald-950 font-bold text-xs px-2 py-0.5 cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      {errorSubidaStorage && (
        <div className="mb-5 p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 text-xs sm:text-sm font-medium flex items-start justify-between gap-3">
          <span>⚠️ {errorSubidaStorage}</span>
          <button
            type="button"
            onClick={() => setErrorSubidaStorage('')}
            className="text-rose-700 hover:text-rose-950 font-bold text-xs px-2 py-0.5 cursor-pointer shrink-0"
          >
            ✕
          </button>
        </div>
      )}

      {errorRecordatorio && (
        <div className="mb-5 p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-950 text-xs sm:text-sm space-y-2.5">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1">
              <p className="font-semibold text-rose-900">
                ⚠️ No se pudo enviar el correo automático desde Supabase
              </p>
              <p className="text-xs text-rose-800">
                Detalle: <span className="font-mono">{errorRecordatorio.mensaje}</span>
              </p>
              <p className="text-xs text-rose-700">
                Puedes enviarlo de inmediato con 1 clic usando Gmail Web, tu app de correo o WhatsApp (el mensaje ya lleva el curso y el documento faltante redactados):
              </p>
            </div>
            <button
              type="button"
              onClick={() => setErrorRecordatorio(null)}
              className="text-rose-700 hover:text-rose-950 font-bold text-xs px-2 py-0.5 cursor-pointer shrink-0"
            >
              ✕
            </button>
          </div>
          {errorRecordatorio.item && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              {errorRecordatorio.linkGmail && (
                <a
                  href={errorRecordatorio.linkGmail}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => manejarEnvioExterno(errorRecordatorio.item)}
                  className="text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white px-3 py-1.5 rounded-lg shadow-2xs transition-colors"
                >
                  📧 Abrir en Gmail Web
                </a>
              )}
              {errorRecordatorio.linkMailto && (
                <a
                  href={errorRecordatorio.linkMailto}
                  onClick={() => manejarEnvioExterno(errorRecordatorio.item)}
                  className="text-xs font-semibold bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 px-3 py-1.5 rounded-lg transition-colors"
                >
                  ✉️ App de Correo
                </a>
              )}
              {errorRecordatorio.linkWhatsApp && (
                <a
                  href={errorRecordatorio.linkWhatsApp}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => manejarEnvioExterno(errorRecordatorio.item)}
                  className="text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 rounded-lg shadow-2xs transition-colors"
                >
                  💬 Enviar por WhatsApp
                </a>
              )}
            </div>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <h3 className="text-sm font-semibold text-itd-navyDark/70">
          Pendientes de revisar {lista && `(${pendientes.length})`}
        </h3>

        {pendientes.length > 0 && (
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={autoRecordatorio24h}
                onChange={(e) => {
                  const val = e.target.checked
                  setAutoRecordatorio24h(val)
                  setAutoRecordatorioActivo(val)
                }}
              />
              <span>Recordatorio automático (+24 hrs si falta documentación)</span>
            </label>
            <button
              type="button"
              disabled={enviandoLote24h}
              onClick={manejarEnviarLote24h}
              className="text-xs font-semibold text-amber-900 bg-amber-50 hover:bg-amber-100 border border-amber-300 px-3 py-1 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
              title="Revisar ahorita los expedientes incompletos con más de 24 horas y enviarles correo"
            >
              {enviandoLote24h ? 'Enviando…' : '🔔 Enviar recordatorios (+24h) ahora'}
            </button>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <div className="flex flex-wrap items-center gap-2 text-xs text-itd-navyDark/60">
          {mostrarAnioFolio && pendientes.length > 0 && (
            <>
              <span>Año del folio para cursos nuevos:</span>
              <select value={anioFolio} onChange={(e) => cambiarAnioFolio(Number(e.target.value))} className="rounded-lg border border-itd-navy/20 px-2 py-1 text-xs">
                <option value={new Date().getFullYear()}>{new Date().getFullYear()}</option>
                <option value={new Date().getFullYear() + 1}>{new Date().getFullYear() + 1}</option>
              </select>
            </>
          )}
          <button
            type="button"
            onClick={() => setVerMapaFolios((v) => !v)}
            className="text-xs font-medium text-itd-navy bg-slate-100 hover:bg-slate-200 border border-slate-300 px-2.5 py-1 rounded-lg transition-colors cursor-pointer"
            title="Consultar qué folios están libres y qué curso ocupa cada folio"
          >
            {verMapaFolios ? `▾ Ocultar mapa de folios ${anioFolio}` : `📋 Ver folios ${anioFolio} (ocupados y libres)`}
          </button>
          <button
            type="button"
            onClick={() => cargar()}
            className="text-xs font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 px-2.5 py-1 rounded-lg transition-colors cursor-pointer"
            title="Recargar cursos y folios desde la base de datos"
          >
            🔄 Actualizar folios
          </button>
        </div>
      </div>

      {verMapaFolios && (() => {
        const { ocupadosPorNum, maxN } = calcularFoliosLibres(todosLosCursos, anioFolio)
        const totalSlots = Math.max(maxN, 1)
        const slots = Array.from({ length: totalSlots }, (_, idx) => idx + 1)
        return (
          <div className="mb-5 rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold text-itd-navyDark">
                Estado de folios {anioFolio} (TNM-054-01-{anioFolio} a TNM-054-{String(totalSlots).padStart(2, '0')}-{anioFolio})
              </p>
              <span className="text-[11px] text-slate-500">
                Si un folio que eliminaste sigue ocupado aquí, puedes eliminarlo para liberarlo al instante.
              </span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-1.5 max-h-64 overflow-y-auto pr-1">
              {slots.map((num) => {
                const folioStr = `TNM-054-${String(num).padStart(2, '0')}-${anioFolio}`
                const cursoOc = ocupadosPorNum[num] || null
                if (!cursoOc) {
                  return (
                    <div key={folioStr} className="flex items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50/70 px-2.5 py-1.5 text-xs">
                      <span className="font-mono font-bold text-emerald-800">{folioStr}</span>
                      <span className="text-[11px] font-semibold text-emerald-700">✓ Disponible / libre</span>
                    </div>
                  )
                }
                return (
                  <div key={folioStr} className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs">
                    <div className="min-w-0">
                      <span className="font-mono font-bold text-itd-navy mr-1.5">{folioStr}</span>
                      <span className="text-[11px] text-slate-600 truncate inline-block max-w-[200px] align-bottom" title={cursoOc.nombre}>
                        {cursoOc.nombre}
                      </span>
                      <span className="ml-1.5 text-[10px] text-slate-400">({cursoOc.status || 'borrador'})</span>
                    </div>
                    <button
                      type="button"
                      disabled={liberandoCursoId === cursoOc.id}
                      onClick={() => liberarCursoDeFolio(cursoOc)}
                      className="text-[11px] font-semibold text-rose-700 hover:text-rose-900 bg-rose-50 hover:bg-rose-100 border border-rose-200 px-2 py-0.5 rounded shrink-0 cursor-pointer disabled:opacity-50"
                      title="Eliminar este curso de Convocatorias y liberar su folio"
                    >
                      {liberandoCursoId === cursoOc.id ? '…' : 'Liberar'}
                    </button>
                  </div>
                )
              })}
            </div>
          </div>
        )
      })()}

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
            const { faltantes, completos } = obtenerDocumentosFaltantes(
              item,
              evaluaciones[item.id] || null,
              archivosStorageMap[item.id] ?? null
            )
            const horasDesdeAlta = Math.floor(horasTranscurridasDesde(item.created_at))
            const { fechaISO: ultimoRecordatorioISO, total: totalRecordatorios } = obtenerUltimoRecordatorio(item)
            const linkGmailRec = faltantes.length > 0 ? construirGmailRecordatorioLink(item, faltantes, completos) : ''
            const linkWhatsAppRec = faltantes.length > 0 ? construirWhatsAppRecordatorioLink(item, faltantes) : ''

            return (
              <div key={item.id} className={`rounded-xl border p-4 ${esReaprobacion ? 'border-blue-300 bg-blue-50/20' : 'border-itd-navy/10'}`}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold text-itd-navyDark">{item.curso}</p>
                    <p className="text-xs text-itd-navyDark/60 mt-1 flex flex-wrap items-center gap-2">
                      {esPeriodoExtemporaneo(item.periodo) ? (
                        <span className="px-2 py-0.5 rounded-full bg-purple-100 text-purple-800 border border-purple-200 font-semibold">
                          📌 Extemporáneo (dirigido · no se publica automáticamente)
                        </span>
                      ) : (
                        <span>{etiquetaPeriodo(item.periodo)}</span>
                      )}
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
                      {item.docentes?.email && <span className="ml-2 text-slate-400">({item.docentes.email})</span>}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => abrirEdicionAdmin(item)}
                      className="text-xs font-semibold text-itd-navy bg-slate-100 hover:bg-blue-50 hover:text-blue-800 border border-slate-300 hover:border-blue-300 px-3 py-1 rounded-lg transition-colors cursor-pointer"
                    >
                      ✏️ Editar oficio
                    </button>
                    {esReaprobacion && (
                      <span className="text-[11px] font-bold bg-blue-100 text-blue-800 border border-blue-200 px-2.5 py-1 rounded-full">
                        🔄 Editado · Conserva folio {folioConservado}
                      </span>
                    )}
                  </div>
                </div>

                {renderBarraDocumentos(item, itemParaOficio, folioConservado)}

                {faltantes.length > 0 && (
                  <div className="mt-3 rounded-lg border border-amber-300 bg-amber-50/70 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="text-xs space-y-1">
                      <p className="font-semibold text-amber-950 flex flex-wrap items-center gap-2">
                        <span>⏳ Documentación incompleta (hace {horasDesdeAlta} hrs)</span>
                        {horasDesdeAlta >= 24 && (
                          <span className="text-[10px] font-bold uppercase bg-rose-100 text-rose-800 border border-rose-200 px-2 py-0.5 rounded-full">
                            +24 hrs sin completar
                          </span>
                        )}
                      </p>
                      <p className="text-rose-800 font-medium">
                        Falta: {faltantes.map((f) => f.etiqueta).join(' · ')}
                      </p>
                      {ultimoRecordatorioISO && (
                        <p className="text-[11px] text-amber-800/80">
                          ✉️ Último recordatorio enviado: {new Date(ultimoRecordatorioISO).toLocaleString('es-MX')} ({totalRecordatorios})
                        </p>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={enviandoRecordatorioId === item.id || !item.docentes?.email}
                        onClick={() => manejarEnviarRecordatorio(item, faltantes, completos)}
                        className="text-xs font-semibold bg-amber-600 hover:bg-amber-700 text-white px-3 py-1.5 rounded-lg shadow-2xs transition-colors cursor-pointer disabled:opacity-50"
                        title={item.docentes?.email ? `Enviar correo automático a ${item.docentes.email}` : 'El usuario no tiene correo registrado'}
                      >
                        {enviandoRecordatorioId === item.id
                          ? 'Enviando…'
                          : ultimoRecordatorioISO
                            ? '✉️ Reenviar automático'
                            : '✉️ Enviar recordatorio'}
                      </button>
                      {item.docentes?.email && (
                        <a
                          href={linkGmailRec}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() => manejarEnvioExterno(item)}
                          className="text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white px-3 py-1.5 rounded-lg shadow-2xs transition-colors"
                          title={`Redactar recordatorio en Gmail Web para ${item.docentes.email}`}
                        >
                          📧 Gmail
                        </a>
                      )}
                      <a
                        href={linkWhatsAppRec}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => manejarEnvioExterno(item)}
                        className="text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 rounded-lg shadow-2xs transition-colors"
                        title="Enviar recordatorio por WhatsApp indicando el documento faltante"
                      >
                        💬 WhatsApp
                      </a>
                    </div>
                  </div>
                )}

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
                  {convocatoriasActivas.length > 1 && (
                    <select
                      value={convDestinoSeleccionada[item.id] || convActiva?.id || ''}
                      onChange={(e) => setConvDestinoSeleccionada({ ...convDestinoSeleccionada, [item.id]: e.target.value })}
                      className="rounded-lg border border-itd-navy/20 px-2 py-1.5 text-xs max-w-[230px]"
                      title="Convocatoria donde se guardará el curso aprobado"
                    >
                      {convocatoriasActivas.map((c) => (
                        <option key={c.id} value={c.id}>
                          {esConvocatoriaExtemporanea(c) ? `📌 ${c.nombre}` : c.nombre}
                        </option>
                      ))}
                    </select>
                  )}
                  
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

                {!esReaprobacion && (() => {
                  const { huecos } = calcularFoliosLibres(todosLosCursos, anioFolio)
                  if (huecos.length === 0) return null
                  return (
                    <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-600">
                      <span>Folios liberados disponibles:</span>
                      {huecos.map((f) => (
                        <button
                          key={f}
                          type="button"
                          onClick={() => setFolioSeleccionado({ ...folioSeleccionado, [item.id]: f })}
                          className={`font-mono px-2 py-0.5 rounded border cursor-pointer transition-colors ${
                            folioSeleccionado[item.id] === f
                              ? 'bg-blue-600 text-white border-blue-600 font-bold'
                              : 'bg-slate-50 text-slate-700 border-slate-300 hover:bg-blue-50 hover:border-blue-300'
                          }`}
                          title="Usar este folio liberado al aprobar"
                        >
                          {f}
                        </button>
                      ))}
                    </div>
                  )
                })()}
              </div>
            )
          })}
        </div>
      )}

      {aprobados.length > 0 && (
        <div className="mt-8 border-t border-itd-navy/10 pt-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setVerAprobados((v) => !v)}
              className="text-sm font-semibold text-itd-navy bg-slate-100 hover:bg-slate-200 border border-slate-200 px-3.5 py-2 rounded-lg transition-colors cursor-pointer flex items-center gap-2"
            >
              <span>{verAprobados ? '▾ Ocultar' : '▸ Ver'} cursos registrados / aprobados ({aprobados.length})</span>
            </button>
            {verAprobados && (
              <input
                type="search"
                value={busquedaAprobados}
                onChange={(e) => setBusquedaAprobados(e.target.value)}
                placeholder="Buscar por curso, folio o instructor…"
                className="rounded-lg border border-itd-navy/20 px-3 py-1.5 text-xs w-full sm:w-72"
              />
            )}
          </div>
          {verAprobados && (
            <div className="mt-3 space-y-3">
              {aprobados
                .filter((item) => {
                  const q = busquedaAprobados.trim().toLowerCase()
                  if (!q) return true
                  const folioItem = (item.folio_asignado || cursosAsociados[item.id]?.folio || '').toLowerCase()
                  return (
                    (item.curso || '').toLowerCase().includes(q) ||
                    (item.docentes?.nombre_completo || '').toLowerCase().includes(q) ||
                    folioItem.includes(q)
                  )
                })
                .map((item) => {
                const cursoAsociado = cursosAsociados[item.id] || null
                const folioItem = item.folio_asignado || cursoAsociado?.folio || null
                const fueEliminadoDeCursos = !cursoAsociado
                const { fechaInicio, fechaFin } = resolverFechasPreregistro(item, cursoAsociado, convActiva)
                const rangoFechas = fechaInicio && fechaFin ? formatearRangoFechas(fechaInicio, fechaFin) : null
                const itemParaOficio = {
                  ...item,
                  fecha_inicio: fechaInicio,
                  fecha_fin: fechaFin,
                }
                return (
                  <div key={item.id} className={`rounded-xl border p-4 ${fueEliminadoDeCursos ? 'border-amber-300 bg-amber-50/40' : 'border-slate-200 bg-slate-50/40'}`}>
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-semibold text-itd-navyDark">
                          {item.curso}
                          {folioItem && (
                            <span className="ml-2 font-mono text-[11px] bg-blue-50 border border-blue-200 px-2 py-0.5 rounded text-blue-800">
                              {folioItem}
                            </span>
                          )}
                          {fueEliminadoDeCursos && (
                            <span className="ml-2 text-[11px] font-semibold bg-amber-100 border border-amber-300 text-amber-900 px-2 py-0.5 rounded-full">
                              ⚠️ Eliminado de Convocatorias
                            </span>
                          )}
                        </p>
                        <p className="text-xs text-itd-navyDark/60 mt-1 flex flex-wrap items-center gap-2">
                          <span>{item.docentes?.nombre_completo}</span>
                          <span>· {item.tipo}</span>
                          <span>· {etiquetaPeriodo(item.periodo)}</span>
                          {esPeriodoExtemporaneo(item.periodo) && (
                            <span className="px-1.5 py-0.5 rounded bg-purple-100 text-purple-800 border border-purple-200 text-[11px] font-semibold">
                              📌 Dirigido
                            </span>
                          )}
                          {rangoFechas && <span className="px-2 py-0.5 rounded bg-white border border-slate-200 text-slate-700 font-medium">📅 {rangoFechas}</span>}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <button
                          type="button"
                          onClick={() => abrirEdicionAdmin(item)}
                          className="font-semibold text-itd-navy bg-white hover:bg-blue-50 hover:text-blue-800 border border-slate-300 hover:border-blue-300 px-3 py-1 rounded-lg transition-colors cursor-pointer"
                        >
                          ✏️ Editar oficio
                        </button>
                        <button
                          onClick={() => devolverARevision(item)}
                          className={fueEliminadoDeCursos ? 'font-semibold text-amber-900 bg-amber-100 border border-amber-300 hover:bg-amber-200 px-2.5 py-1 rounded-lg cursor-pointer' : 'text-blue-700 hover:underline px-2 py-1 cursor-pointer'}
                        >
                          {fueEliminadoDeCursos ? '🔓 Liberar folio y devolver a revisión' : 'Devolver a revisión'}
                        </button>
                        <button onClick={() => borrar(item)} className="text-red-600 hover:underline px-2 py-1 cursor-pointer">
                          Borrar
                        </button>
                      </div>
                    </div>

                    {renderBarraDocumentos(item, itemParaOficio, folioItem)}
                  </div>
                )
              })}
            </div>
          )}
        </div>
      )}

      {/* MODAL: EDICIÓN DE OFICIO POR EL SUPERADMINISTRADOR */}
      {editandoItem && formEdit && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-3xl max-h-[92vh] overflow-y-auto p-5 sm:p-6 space-y-4">
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-3">
              <div>
                <h3 className="font-display text-lg font-bold text-itd-navy flex flex-wrap items-center gap-2">
                  <span>✏️ Editar Oficio de Registro (Superadministrador)</span>
                  {editandoItem.folioOriginal && (
                    <span className="text-xs font-mono bg-blue-600 text-white px-2.5 py-0.5 rounded-md">
                      Folio: {editandoItem.folioOriginal}
                    </span>
                  )}
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  {editandoItem.item.estado === 'aprobado'
                    ? 'Al guardar, se actualizará tanto el oficio de preregistro como el curso publicado/registrado conservando exactamente el mismo folio.'
                    : 'Actualiza los datos del oficio; permanecerá listo para aprobar conservando su folio si ya tenía uno.'}
                </p>
              </div>
              <button
                type="button"
                onClick={cerrarEdicionAdmin}
                className="text-slate-400 hover:text-slate-700 text-lg font-bold px-2 cursor-pointer"
              >
                ✕
              </button>
            </div>

            {errorEdit && (
              <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold">
                {errorEdit}
              </div>
            )}

            {/* Barra de impresión en vivo del curso en edición */}
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-bold text-slate-700">
                  🖨️ Imprimir documentos de este curso en edición (con los datos actuales)
                </p>
                <button
                  type="button"
                  disabled={imprimiendoId === editandoItem.item.id}
                  onClick={() => {
                    const dirigidoAFinal = alcanceEdit === 'TODO_ITD' ? 'INSTITUTO TECNOLÓGICO DE DURANGO' : formEdit.dirigido_a
                    const itemEnEdicion = {
                      ...editandoItem.item,
                      ...formEdit,
                      dirigido_a: dirigidoAFinal,
                      updated_at: new Date().toISOString(),
                    }
                    manejarImprimirTodos(
                      itemEnEdicion,
                      evaluaciones[editandoItem.item.id] || null,
                      editandoItem.folioOriginal,
                      archivosEdit
                    )
                  }}
                  className="text-xs font-bold bg-[#1B396A] hover:bg-[#152e55] text-white px-3.5 py-1.5 rounded-lg shadow-2xs transition-colors cursor-pointer disabled:opacity-50"
                >
                  {imprimiendoId === editandoItem.item.id ? 'Preparando PDF…' : '🖨️ Imprimir todos (4 docs)'}
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const dirigidoAFinal = alcanceEdit === 'TODO_ITD' ? 'INSTITUTO TECNOLÓGICO DE DURANGO' : formEdit.dirigido_a
                    descargarOficioRegistro(
                      {
                        ...editandoItem.item,
                        ...formEdit,
                        dirigido_a: dirigidoAFinal,
                        updated_at: new Date().toISOString(),
                      },
                      convActiva
                    )
                  }}
                  className="text-[11px] font-semibold bg-white border border-purple-200 text-purple-700 hover:bg-purple-50 px-2.5 py-1 rounded-lg cursor-pointer"
                >
                  📄 1. Oficio de Registro
                </button>
                {evaluaciones[editandoItem.item.id] && (
                  <div className="inline-flex items-center rounded-lg border border-emerald-200 bg-white overflow-hidden">
                    <button
                      type="button"
                      onClick={() => {
                        const ev = evaluaciones[editandoItem.item.id]
                        descargarCriteriosInstructor({
                          ...ev,
                          curso_nombre: formEdit.curso || ev.curso_nombre,
                          instructor_nombre: ev.instructor_nombre || editandoItem.item.docentes?.nombre_completo,
                          jefe_departamento: ev.jefe_departamento || formEdit.nombre_jefe,
                          cargo_evaluador: ev.cargo_evaluador || formEdit.jefatura_cargo,
                        })
                      }}
                      className="text-[11px] font-semibold text-emerald-700 hover:bg-emerald-50 px-2.5 py-1 cursor-pointer"
                    >
                      📄 2. Criterios Evaluados
                    </button>
                    {esSuperAdmin && (
                      <button
                        type="button"
                        onClick={() =>
                          setEditandoCriterios({
                            item: editandoItem.item,
                            evaluacion: evaluaciones[editandoItem.item.id],
                          })
                        }
                        className="text-[11px] font-semibold text-emerald-800 border-l border-emerald-200 hover:bg-emerald-50 px-2 py-1 cursor-pointer"
                        title="Editar criterios evaluados"
                      >
                        ✏️ Editar
                      </button>
                    )}
                  </div>
                )}
                {(() => {
                  const listaStorageEdit = archivosStorageMap[editandoItem.item.id]
                  const faltaCvuEdit = Array.isArray(listaStorageEdit) && !listaStorageEdit.includes('1_cvu_instructor.pdf')
                  const faltaFichaEdit = Array.isArray(listaStorageEdit) && !listaStorageEdit.includes('2_ficha_tecnica.pdf')
                  return (
                    <>
                      {faltaCvuEdit ? (
                        <span className="text-[11px] font-medium text-rose-700 bg-rose-50 border border-rose-200 px-2.5 py-1 rounded-lg">
                          ⚠️ 3. Falta CVU (PDF no subido)
                        </span>
                      ) : (
                        <a
                          href={obtenerUrlArchivo(editandoItem.item.id, '1_cvu_instructor.pdf')}
                          target="_blank"
                          rel="noreferrer"
                          className="text-[11px] font-semibold bg-white border border-blue-200 text-blue-700 hover:bg-blue-50 px-2.5 py-1 rounded-lg"
                        >
                          📄 3. Ver CVU
                        </a>
                      )}
                      {faltaFichaEdit ? (
                        <span className="text-[11px] font-medium text-rose-700 bg-rose-50 border border-rose-200 px-2.5 py-1 rounded-lg">
                          ⚠️ 4. Falta Ficha Técnica (PDF no subido)
                        </span>
                      ) : (
                        <a
                          href={obtenerUrlArchivo(editandoItem.item.id, '2_ficha_tecnica.pdf')}
                          target="_blank"
                          rel="noreferrer"
                          className="text-[11px] font-semibold bg-white border border-indigo-200 text-indigo-700 hover:bg-indigo-50 px-2.5 py-1 rounded-lg"
                        >
                          📄 4. Ver Ficha Técnica
                        </a>
                      )}
                    </>
                  )
                })()}
              </div>
            </div>

            <form onSubmit={guardarEdicionAdmin} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-600 mb-1">Nombre del curso *</label>
                <input
                  required
                  value={formEdit.curso}
                  onChange={(e) => setFormEdit({ ...formEdit, curso: aMayusculas(e.target.value) })}
                  className="w-full rounded-lg border border-itd-navy/20 px-3 py-2 text-sm uppercase"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-600 mb-1">Objetivo del curso *</label>
                <textarea
                  required
                  rows={3}
                  value={formEdit.objetivo}
                  onChange={(e) => setFormEdit({ ...formEdit, objetivo: e.target.value })}
                  className="w-full rounded-lg border border-itd-navy/20 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Periodo *</label>
                <select
                  required
                  value={formEdit.periodo}
                  onChange={(e) => {
                    const p = e.target.value
                    const esExt = esPeriodoExtemporaneo(p)
                    const autoIni = p === 'PERIODO_2' ? convActiva?.periodo2_inicio : p === 'PERIODO_1' ? convActiva?.periodo1_inicio : ''
                    const autoFin = p === 'PERIODO_2' ? convActiva?.periodo2_fin : p === 'PERIODO_1' ? convActiva?.periodo1_fin : ''
                    setFormEdit({
                      ...formEdit,
                      periodo: p,
                      fecha_inicio: esExt ? formEdit.fecha_inicio : (autoIni || formEdit.fecha_inicio),
                      fecha_fin: esExt ? formEdit.fecha_fin : (autoFin || formEdit.fecha_fin),
                    })
                  }}
                  className="w-full rounded-lg border border-itd-navy/20 px-3 py-2 text-sm"
                >
                  <option value="">Periodo…</option>
                  <option value="PERIODO_1">Periodo 1</option>
                  <option value="PERIODO_2">Periodo 2</option>
                  <option value="Extemporáneo">Extemporáneo (curso dirigido / fuera de periodo)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Horario *</label>
                {(() => {
                  const esHorarioEstandar = HORARIOS_PREREGISTRO.includes(formEdit.horario)
                  const mostrarCustom =
                    horarioPersonalizadoEdit || (Boolean(formEdit.horario) && !esHorarioEstandar)
                  return (
                    <div className="space-y-1.5">
                      <select
                        required={!mostrarCustom}
                        value={mostrarCustom ? '__OTRO__' : formEdit.horario}
                        onChange={(e) => {
                          const val = e.target.value
                          if (val === '__OTRO__') {
                            setHorarioPersonalizadoEdit(true)
                            setFormEdit((prev) => ({
                              ...prev,
                              horario: HORARIOS_PREREGISTRO.includes(prev.horario) ? '' : prev.horario,
                            }))
                            return
                          }
                          setHorarioPersonalizadoEdit(false)
                          setFormEdit((prev) => ({ ...prev, horario: val }))
                        }}
                        className="w-full rounded-lg border border-itd-navy/20 px-3 py-2 text-sm bg-white"
                      >
                        <option value="">Horario…</option>
                        {HORARIOS_PREREGISTRO.map((h) => <option key={h} value={h}>{h}</option>)}
                        <option value="__OTRO__">Otro horario (personalizado)…</option>
                      </select>
                      {mostrarCustom && (
                        <input
                          required
                          type="text"
                          placeholder="Ej. 17:00 A 19:00 HRS"
                          value={formEdit.horario || ''}
                          onChange={(e) => setFormEdit((prev) => ({ ...prev, horario: aMayusculas(e.target.value) }))}
                          className="w-full rounded-lg border border-purple-300 bg-purple-50/40 px-3 py-2 text-sm uppercase"
                        />
                      )}
                    </div>
                  )
                })()}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Fecha de inicio del curso *</label>
                <input
                  type="date"
                  required
                  value={formEdit.fecha_inicio || ''}
                  onChange={(e) => {
                    const nuevaIni = e.target.value
                    setFormEdit((prev) => ({
                      ...prev,
                      fecha_inicio: nuevaIni,
                      periodo: inferirPeriodoPorFechas(nuevaIni, prev.fecha_fin, convActiva, prev.periodo),
                    }))
                  }}
                  className="w-full rounded-lg border border-itd-navy/20 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Fecha de fin del curso *</label>
                <input
                  type="date"
                  required
                  value={formEdit.fecha_fin || ''}
                  onChange={(e) => {
                    const nuevaFin = e.target.value
                    setFormEdit((prev) => ({
                      ...prev,
                      fecha_fin: nuevaFin,
                      periodo: inferirPeriodoPorFechas(prev.fecha_inicio, nuevaFin, convActiva, prev.periodo),
                    }))
                  }}
                  className="w-full rounded-lg border border-itd-navy/20 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Duración (horas) *</label>
                <input
                  type="number"
                  required
                  value={formEdit.duracion_horas}
                  onChange={(e) => setFormEdit({ ...formEdit, duracion_horas: e.target.value })}
                  className="w-full rounded-lg border border-itd-navy/20 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Modalidad *</label>
                <select
                  required
                  value={formEdit.modalidad}
                  onChange={(e) => setFormEdit({ ...formEdit, modalidad: e.target.value, lugar: e.target.value === 'Virtual' ? '' : formEdit.lugar })}
                  className="w-full rounded-lg border border-itd-navy/20 px-3 py-2 text-sm"
                >
                  <option value="">Modalidad…</option>
                  {MODALIDADES_PREREGISTRO.map((m) => <option key={m} value={m}>{m}</option>)}
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-600 mb-1">Lugar</label>
                <input
                  required={formEdit.modalidad !== 'Virtual'}
                  disabled={formEdit.modalidad === 'Virtual'}
                  placeholder="Ej. AULA 3, TALLER DE ELECTRÓNICA..."
                  value={formEdit.lugar}
                  onChange={(e) => setFormEdit({ ...formEdit, lugar: aMayusculas(e.target.value) })}
                  className="w-full rounded-lg border border-itd-navy/20 px-3 py-2 text-sm uppercase disabled:opacity-40"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-600 mb-1">Departamento *</label>
                <select
                  required
                  value={formEdit.dirigido_a}
                  onChange={(e) => {
                    const depto = e.target.value
                    setFormEdit((prev) => ({
                      ...prev,
                      dirigido_a: depto,
                      jefatura_cargo: !prev.jefatura_cargo || CARGOS_JEFATURA_SUGERIDOS.includes(prev.jefatura_cargo) ? (depto ? `JEFE DEL ${depto}` : '') : prev.jefatura_cargo,
                    }))
                  }}
                  className="w-full rounded-lg border border-itd-navy/20 px-3 py-2 text-sm"
                >
                  <option value="">Departamento…</option>
                  {DEPARTAMENTOS_PREREGISTRO.map((d) => <option key={d} value={d}>{d}</option>)}
                </select>
              </div>

              <div className="sm:col-span-2 flex gap-4 text-xs">
                <label className="flex items-center gap-2"><input type="radio" checked={alcanceEdit === 'MISMO'} onChange={() => setAlcanceEdit('MISMO')} /> Personal del mismo departamento</label>
                <label className="flex items-center gap-2"><input type="radio" checked={alcanceEdit === 'TODO_ITD'} onChange={() => setAlcanceEdit('TODO_ITD')} /> Todo el personal del ITD</label>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-600 mb-1">Nombre del jefe(a) de departamento *</label>
                <AutocompleteInput
                  value={formEdit.nombre_jefe}
                  onChange={(v) => setFormEdit({ ...formEdit, nombre_jefe: aMayusculas(v) })}
                  sugerencias={docentesNombres}
                  placeholder="Nombre del jefe(a)"
                  className="w-full rounded-lg border border-itd-navy/20 px-3 py-2 text-sm uppercase"
                  required
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-600 mb-1">Cargo del jefe(a) *</label>
                <AutocompleteInput
                  value={formEdit.jefatura_cargo}
                  onChange={(v) => setFormEdit({ ...formEdit, jefatura_cargo: aMayusculas(v) })}
                  sugerencias={CARGOS_JEFATURA_SUGERIDOS}
                  placeholder="Cargo del jefe(a)"
                  className="w-full rounded-lg border border-itd-navy/20 px-3 py-2 text-sm"
                  required
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-600 mb-1">No. de oficio *</label>
                <div className="flex items-stretch rounded-lg border border-itd-navy/20 overflow-hidden">
                  <input
                    required
                    value={formEdit.oficio_no}
                    onChange={(e) => setFormEdit({ ...formEdit, oficio_no: e.target.value.replace(/[^0-9]/g, '') })}
                    className="flex-1 px-3 py-2 text-sm outline-none"
                  />
                  <span className="flex items-center px-3 text-sm text-itd-navyDark/50 bg-itd-sand/40 border-l border-itd-navy/10">/{new Date().getFullYear()}</span>
                </div>
              </div>

              <div className="sm:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50 rounded-xl p-3 border border-slate-200">
                {(() => {
                  const listaStorageEdit = archivosStorageMap[editandoItem.item.id]
                  const faltaCvuEdit = Array.isArray(listaStorageEdit) && !listaStorageEdit.includes('1_cvu_instructor.pdf')
                  const faltaFichaEdit = Array.isArray(listaStorageEdit) && !listaStorageEdit.includes('2_ficha_tecnica.pdf')
                  return (
                    <>
                      <div>
                        <label className={`block text-xs font-medium mb-1 ${faltaCvuEdit ? 'text-rose-700 font-bold' : 'text-slate-600'}`}>
                          {faltaCvuEdit ? '⚠️ Subir CVU faltante (PDF)' : 'Reemplazar CVU (Opcional PDF)'}
                        </label>
                        <input type="file" accept="application/pdf" onChange={(e) => manejarArchivoEdit(e, 'cvu', 'CVU')} className="text-xs w-full" />
                        {infoArchivosEdit.cvu.error && <p className="text-xs text-rose-600 mt-1">{infoArchivosEdit.cvu.error}</p>}
                        {infoArchivosEdit.cvu.peso && <p className="text-xs text-emerald-700 mt-1">✅ Listo ({infoArchivosEdit.cvu.peso})</p>}
                      </div>
                      <div>
                        <label className={`block text-xs font-medium mb-1 ${faltaFichaEdit ? 'text-rose-700 font-bold' : 'text-slate-600'}`}>
                          {faltaFichaEdit ? '⚠️ Subir Ficha Técnica faltante (PDF)' : 'Reemplazar Ficha Técnica (Opcional PDF)'}
                        </label>
                        <input type="file" accept="application/pdf" onChange={(e) => manejarArchivoEdit(e, 'fichaTecnica', 'Ficha Técnica')} className="text-xs w-full" />
                        {infoArchivosEdit.fichaTecnica.error && <p className="text-xs text-rose-600 mt-1">{infoArchivosEdit.fichaTecnica.error}</p>}
                        {infoArchivosEdit.fichaTecnica.peso && <p className="text-xs text-emerald-700 mt-1">✅ Listo ({infoArchivosEdit.fichaTecnica.peso})</p>}
                      </div>
                    </>
                  )
                })()}
              </div>

              <div className="sm:col-span-2 flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={cerrarEdicionAdmin}
                  className="rounded-lg border border-slate-300 bg-white text-slate-700 px-4 py-2 text-sm font-semibold hover:bg-slate-50 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={guardandoEdit}
                  className="rounded-lg bg-itd-navy text-white px-5 py-2 text-sm font-semibold hover:bg-itd-navyDark disabled:opacity-50 cursor-pointer"
                >
                  {guardandoEdit ? 'Guardando…' : '💾 Guardar cambios del oficio'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ModalExpedientePDF
        expediente={expedienteModal}
        onCerrar={cerrarExpedienteModal}
      />

      {editandoCriterios && (
        <EvaluacionInstructor
          preregistro={editandoCriterios.item}
          docente={{ id: editandoCriterios.item.docente_id }}
          evaluacionExistente={editandoCriterios.evaluacion}
          permitirEdicion={esSuperAdmin}
          onCerrar={() => setEditandoCriterios(null)}
          onEvaluacionGuardada={async (saved) => {
            if (saved?.preregistro_id) {
              setEvaluaciones((prev) => ({ ...prev, [saved.preregistro_id]: saved }))
            }
            setAvisoExito(
              `✅ Criterios evaluados de "${editandoCriterios.item.curso}" actualizados correctamente.`
            )
            await cargar()
          }}
        />
      )}
    </div>
  )
}