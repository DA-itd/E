import { useState, useEffect, useMemo } from 'react'
import {
  calcularReporte,
  calcularHistoricoMultianual,
  canonizarDepartamento,
  CATALOGO_DEPARTAMENTOS_ITD,
  obtenerPadronInscritos,
  obtenerCatalogoFiltrosReporte,
  CAMPOS_PADRON_INSCRITOS,
} from '../lib/reportes'
import * as XLSX from 'xlsx'
import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import ReportesGraficas from './ReportesGraficas'
import { dibujarEncabezadoPDF, opcionesTablaMembrete, crearDocumentoCarta } from '../lib/pdfEncabezado'
import { generarOficioDOC, generarOficioPDF, obtenerFilasIndicadores } from '../lib/oficioOficialITD'
import { HEADER_OFICIO_BASE64, FOOTER_OFICIO_BASE64 } from '../lib/plantillaMembrete'
import { supabase } from '../lib/supabaseClient'
import {
  exportarPDFHistoricoMultianual,
  generarCanvasEvolucionAcumulado,
  generarCanvasBarrasDobles,
} from '../lib/reportesGraficasPDF'

const ANIO_ACTUAL = new Date().getFullYear()
const ANIOS = Array.from({ length: 7 }, (_, i) => ANIO_ACTUAL + 1 - i)

function formatearFechaSegura(fechaRaw, fallback = 'Reciente') {
  if (!fechaRaw) return fallback
  try {
    const d = new Date(fechaRaw)
    if (isNaN(d.getTime())) return String(fechaRaw)
    return d.toLocaleString('es-MX', {
      dateStyle: 'short',
      timeStyle: 'short',
    })
  } catch {
    return String(fechaRaw || fallback)
  }
}

export default function AdminReportes() {
  const [modoPantalla, setModoPantalla] = useState('estadisticas') // 'estadisticas' | 'padron'

  // Estadísticas y Oficio ITD (no se auto-genera al entrar hasta que el usuario elija y consulte)
  const [tipoPeriodo, setTipoPeriodo] = useState('') // '' | 'trimestre' | 'acumulado' | 'anio' | 'actual'
  const [anio, setAnio] = useState(ANIO_ACTUAL)
  const [trimestre, setTrimestre] = useState(1)
  const [cargando, setCargando] = useState(false)
  const [reporte, setReporte] = useState(null)
  const [errorMsg, setErrorMsg] = useState('')
  const [mensajeExito, setMensajeExito] = useState('')
  const [generandoGraficasPDF, setGenerandoGraficasPDF] = useState(false)

  // Vista y filtros dentro de Estadísticas
  const [vista, setVista] = useState('oficio') // 'oficio' | 'asistencia' | 'tabla' | 'graficas' | 'participantes'
  const [filtroDepartamento, setFiltroDepartamento] = useState('')
  const [busquedaNombre, setBusquedaNombre] = useState('')
  const [filtroEstatusAsistencia, setFiltroEstatusAsistencia] = useState('')

  // Padrón completo ("Base de Inscritos")
  const [padronAnio, setPadronAnio] = useState(String(ANIO_ACTUAL))
  const [padronPeriodo, setPadronPeriodo] = useState('todos')
  const [padronDepto, setPadronDepto] = useState('')
  const [padronEstado, setPadronEstado] = useState('todos')
  const [padronBusqueda, setPadronBusqueda] = useState('')
  const [padronCargando, setPadronCargando] = useState(false)
  const [padronFilas, setPadronFilas] = useState(null)

  // Reporte Personalizado (Año, Trimestre, Curso, Folio curso, Departamento -> PDF / Excel)
  const [persAnio, setPersAnio] = useState('todos')
  const [persTrimestre, setPersTrimestre] = useState('todos')
  const [persCurso, setPersCurso] = useState('')
  const [persFolioCurso, setPersFolioCurso] = useState('')
  const [persDepto, setPersDepto] = useState('')
  const [persTipo, setPersTipo] = useState('') // '' | 'Docente' | 'Profesional'
  const [persEstado, setPersEstado] = useState('activo') // 'activo' | 'aprobada' | 'todos' | 'cancelado'
  const [persCatalogo, setPersCatalogo] = useState({
    cursos: [],
    folios: [],
    departamentos: CATALOGO_DEPARTAMENTOS_ITD,
  })
  const [persCatalogoCargando, setPersCatalogoCargando] = useState(false)
  const [persCargando, setPersCargando] = useState(false)
  const [persFilas, setPersFilas] = useState(null)
  const [persColumnas, setPersColumnas] = useState({
    folioCurso: true,
    curso: true,
    anio: true,
    periodo: true,
    tipoCurso: false,
    totalParticipantes: false,
    departamento: false,
    horas: false,
    incluirPersonas: false,
  })

  // Configuración personalizada para el Oficio Oficial Institucional (editable)
  const [numOficio, setNumOficio] = useState('416')
  const [fechaOficio, setFechaOficio] = useState(() => {
    return `Durango, Dgo., ${new Date().toLocaleDateString('es-MX', { day: 'numeric', month: 'long', year: 'numeric' })}`
  })
  const [nombreJefe, setNombreJefe] = useState('M.C. MÓNICA ROSALES PÉREZ')
  const [cargoJefe, setCargoJefe] = useState('JEFA DEL DEPTO. DESARROLLO ACADÉMICO')
  const [nombreFirma, setNombreFirma] = useState('M.C. Alejandro Calderón Rentería')
  const [cargoFirma, setCargoFirma] = useState('Coordinador de Actualización Docente')
  const [modoConteo, setModoConteo] = useState('unicos') // 'unicos' | 'registros'

  const [historialReportes, setHistorialReportes] = useState(() => {
    try {
      const guardado = localStorage.getItem('itd_historial_reportes_tecnm')
      return guardado ? JSON.parse(guardado) : []
    } catch {
      return []
    }
  })

  const [regenerando, setRegenerando] = useState('')

  useEffect(() => {
    cargarHistorialSupabase()
  }, [])

  useEffect(() => {
    if (modoPantalla !== 'personalizado') return
    let cancelado = false
    setPersCatalogoCargando(true)
    obtenerCatalogoFiltrosReporte({
      anio: persAnio,
      periodo: persTrimestre,
      departamento: persDepto,
    })
      .then((cat) => {
        if (!cancelado) setPersCatalogo(cat)
      })
      .catch((err) => console.warn('Catálogo personalizado:', err))
      .finally(() => {
        if (!cancelado) setPersCatalogoCargando(false)
      })
    return () => {
      cancelado = true
    }
  }, [modoPantalla, persAnio, persTrimestre, persDepto])

  async function cargarHistorialSupabase() {
    try {
      const { data, error } = await supabase
        .from('historial_reportes_tecnm')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(25)

      if (!error && Array.isArray(data) && data.length > 0) {
        setHistorialReportes(data)
        try {
          localStorage.setItem('itd_historial_reportes_tecnm', JSON.stringify(data))
        } catch {}
      }
    } catch (err) {
      console.warn('Bitácora en Supabase aún no configurada, usando registro local persistente:', err)
    }
  }

  async function registrarReporteGenerado(registro) {
    const nuevoHistorial = [
      registro,
      ...historialReportes.filter((r) => r.folio !== registro.folio || r.fecha !== registro.fecha),
    ].slice(0, 30)
    setHistorialReportes(nuevoHistorial)
    try {
      localStorage.setItem('itd_historial_reportes_tecnm', JSON.stringify(nuevoHistorial))
    } catch {}

    try {
      await supabase.from('historial_reportes_tecnm').insert([
        {
          folio: registro.folio,
          tipo: registro.tipo,
          periodo: registro.periodo,
          anio: registro.anio,
          trimestre: registro.trimestre,
          total_inscripciones: registro.totalInscripciones,
          total_horas: registro.totalHoras,
          porcentaje_aprobacion: registro.porcentajeAprobacion,
          elaboro: registro.elaboro,
          created_at: new Date().toISOString(),
        },
      ])
    } catch (err) {
      console.warn('Guardado en registro local completado (Supabase opcional):', err)
    }
  }

  function periodoDesdeRegistro(item) {
    const texto = String(item.periodo || '').toLowerCase()
    const a = Number(item.anio) || Number((texto.match(/(20\d{2})/) || [])[1]) || anio
    let t = Number(item.trimestre) || Number((texto.match(/(\d)\s*°?\s*(?:trimestre|periodo)/) || [])[1]) || 0
    if (!t) {
      if (texto.includes('enero')) t = 1
      else if (texto.includes('junio')) t = 2
      else if (texto.includes('agosto')) t = 3
    }

    if (/año\s+completo|acumulado\s+anual/.test(texto)) return { tipo: 'anio', anio: a }
    if (/anual\s+acumulado/.test(texto)) return { tipo: 'acumulado_trimestre', anio: a, trimestre: 3 }
    if (/acumulado\s+(?:al|a)/.test(texto)) return { tipo: 'acumulado_trimestre', anio: a, trimestre: Math.min(t || 3, 3) }
    if (/periodo\s+actual/.test(texto)) return { tipo: 'actual', anio: a }
    if (/trimestre|periodo/.test(texto)) return { tipo: 'trimestre', anio: a, trimestre: Math.min(t || 1, 3) }
    return null
  }

  function textoOficioDesdePeriodo(per, datos) {
    const nombres = { 1: 'Enero', 2: 'Junio', 3: 'Agosto' }
    if (per.tipo === 'anio') return `Año Completo ${per.anio}`
    if (per.tipo === 'acumulado_trimestre') {
      const tAcum = Math.min(per.trimestre || 3, 3)
      return tAcum >= 3
        ? `Periodo Anual Acumulado ${per.anio}`
        : `Periodo Acumulado a ${nombres[tAcum] || `${tAcum}° Periodo`} ${per.anio}`
    }
    const t = Math.min(per.trimestre || datos?.trimestre || 3, 3)
    return `Periodo ${nombres[t] || t} ${per.anio}`
  }

  async function regenerarOficioDeRegistro(item, formato, clave) {
    const per = periodoDesdeRegistro(item)
    if (!per) {
      setErrorMsg(`No se pudo identificar el periodo de "${item.periodo}". Genera el oficio desde las opciones de arriba.`)
      return
    }
    setRegenerando(clave)
    setErrorMsg('')
    try {
      const datos = await calcularReporte(per)
      const ind = modoConteo === 'unicos' ? (datos.indicadoresOficio || {}) : (datos.indicadoresRegistros || {})

      const m = String(item.folio || '').match(/Oficio\s+No\.\s*([^/\s]+)\s*\/\s*(\d{4})/i)
      const numOf = m ? m[1] : numOficio
      const anioOf = m ? Number(m[2]) : Number(item.anio) || anio

      const fechaReg = item.created_at || item.fecha
      const fechaValida = fechaReg && !Number.isNaN(new Date(fechaReg).getTime())
      const fechaTexto = fechaValida
        ? `Durango, Dgo., ${new Date(fechaReg).toLocaleDateString('es-MX', { day: 'numeric', month: 'long', year: 'numeric' })}`
        : fechaOficio

      const parametros = {
        numOficio: numOf,
        anio: anioOf,
        fechaTexto,
        nombreJefe,
        cargoJefe,
        periodoTexto: textoOficioDesdePeriodo(per, datos),
        nombreFirma: item.elaboro || nombreFirma,
        cargoFirma,
        indicadores: ind,
        anioMembrete: fechaValida ? new Date(fechaReg).getFullYear() : undefined,
      }

      if (formato === 'pdf') await generarOficioPDF({ ...parametros, descargar: true })
      else await generarOficioDOC(parametros)

      setMensajeExito(`Oficio ${numOf}/${anioOf} regenerado (${parametros.periodoTexto}) con los datos actuales de ese periodo.`)
      setTimeout(() => setMensajeExito(''), 7000)
    } catch (err) {
      console.error(err)
      setErrorMsg('No se pudo regenerar el oficio: ' + err.message)
    }
    setRegenerando('')
  }

  async function eliminarRegistroBitacora(item) {
    if (!window.confirm(`¿Eliminar de la bitácora "${item.folio}" (${item.periodo})?\nEsto no borra archivos ya descargados.`)) return
    let errorRemoto = null
    if (item.id) {
      const { error } = await supabase.from('historial_reportes_tecnm').delete().eq('id', item.id)
      errorRemoto = error
    }
    const nuevo = historialReportes.filter((r) => r !== item)
    setHistorialReportes(nuevo)
    try {
      localStorage.setItem('itd_historial_reportes_tecnm', JSON.stringify(nuevo))
    } catch {}
    if (errorRemoto) {
      setErrorMsg('Se quitó de esta pantalla, pero Supabase no permitió borrarlo (revisa la política DELETE de la tabla). Podría reaparecer al sincronizar.')
    }
  }

  async function vaciarBitacora() {
    if (historialReportes.length === 0) return
    if (!window.confirm(`¿Vaciar TODA la bitácora (${historialReportes.length} registros)?\nEsta acción no se puede deshacer y no borra archivos ya descargados.`)) return
    const { error } = await supabase.from('historial_reportes_tecnm').delete().not('id', 'is', null)
    setHistorialReportes([])
    try {
      localStorage.removeItem('itd_historial_reportes_tecnm')
    } catch {}
    if (error) {
      setErrorMsg('Se vació en esta pantalla, pero Supabase no permitió borrar los registros (revisa la política DELETE de la tabla). Podrían reaparecer al sincronizar.')
    } else {
      setErrorMsg('')
      setMensajeExito('Bitácora vaciada correctamente.')
    }
  }

  async function generar(periodoOverride = null) {
    const tipoElegido = periodoOverride?.tipo || tipoPeriodo
    if (!tipoElegido) {
      setErrorMsg('Selecciona primero el tipo de periodo que deseas consultar.')
      return
    }
    setCargando(true)
    setErrorMsg('')
    try {
      const esOverrideValido =
        periodoOverride &&
        typeof periodoOverride === 'object' &&
        typeof periodoOverride.tipo === 'string'

      const periodo = esOverrideValido
        ? periodoOverride
        : tipoElegido === 'anio'
        ? { tipo: 'anio', anio }
        : tipoElegido === 'acumulado' || tipoElegido === 'acumulado_trimestre'
        ? { tipo: 'acumulado_trimestre', anio, trimestre: Math.min(trimestre || 3, 3) }
        : tipoElegido === 'actual'
        ? { tipo: 'actual' }
        : { tipo: 'trimestre', anio, trimestre: Math.min(trimestre || 1, 3) }

      const datos = await calcularReporte(periodo)
      setReporte(datos)
      if (datos.trimestre && !periodoOverride && tipoElegido === 'actual') {
        setTrimestre(datos.trimestre)
      }
    } catch (err) {
      console.error(err)
      setErrorMsg('No se pudo generar el reporte: ' + err.message)
    }
    setCargando(false)
  }

  async function consultarPadron() {
    setPadronCargando(true)
    setErrorMsg('')
    try {
      const filas = await obtenerPadronInscritos({
        anio: padronAnio,
        periodo: padronPeriodo,
        departamento: padronDepto,
        incluirCancelados: padronEstado !== 'activo',
      })
      setPadronFilas(filas || [])
    } catch (err) {
      console.error(err)
      setErrorMsg('No se pudo consultar la base de inscritos: ' + err.message)
    }
    setPadronCargando(false)
  }

  const padronFiltrado = useMemo(() => {
    if (!Array.isArray(padronFilas)) return []
    const q = padronBusqueda.trim().toLowerCase()
    return padronFilas.filter((f) => {
      if (padronEstado === 'activo' && String(f.Estado || '').toLowerCase() !== 'activo') return false
      if (padronEstado === 'cancelado' && !['cancelado', 'baja'].includes(String(f.Estado || '').toLowerCase())) return false
      if (padronDepto && canonizarDepartamento(f.Departamento) !== padronDepto) return false
      if (!q) return true
      return (
        String(f.NombreCompleto || '').toLowerCase().includes(q) ||
        String(f.Curp || '').toLowerCase().includes(q) ||
        String(f['Folio personal'] || '').toLowerCase().includes(q) ||
        String(f.Id_Curso || '').toLowerCase().includes(q) ||
        String(f.Curso || '').toLowerCase().includes(q) ||
        String(f.Email || '').toLowerCase().includes(q)
      )
    })
  }, [padronFilas, padronEstado, padronDepto, padronBusqueda])

  function descargarPadronExcel() {
    if (padronFiltrado.length === 0) return
    const cols = [...CAMPOS_PADRON_INSCRITOS, 'Estado']
    const aoa = [
      cols,
      ...padronFiltrado.map((row) => cols.map((c) => row[c] ?? '')),
    ]
    const ws = XLSX.utils.aoa_to_sheet(aoa)
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, 'Base_Inscritos')
    XLSX.writeFile(wb, `Base_Inscritos_${padronAnio}_${padronPeriodo}.xlsx`)
  }

  function descargarPadronCSV() {
    if (padronFiltrado.length === 0) return
    const cols = [...CAMPOS_PADRON_INSCRITOS, 'Estado']
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`
    const csv = [
      cols.map(esc).join(','),
      ...padronFiltrado.map((row) => cols.map((c) => esc(row[c])).join(',')),
    ].join('\n')
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `Base_Inscritos_${padronAnio}_${padronPeriodo}.csv`
    document.body.appendChild(a)
    a.click()
    a.remove()
    URL.revokeObjectURL(url)
  }

  async function descargarPadronPDF() {
    if (padronFiltrado.length === 0) return
    const doc = crearDocumentoCarta(jsPDF, { orientation: 'landscape' })
    const startY = await dibujarEncabezadoPDF(
      doc,
      'Base de Personal Inscrito',
      [
        `Año: ${padronAnio === 'todos' ? 'Todos' : padronAnio} · Periodo: ${
          padronPeriodo === 'todos'
            ? 'Todo el año (Enero, Junio, Agosto)'
            : `Periodo ${NOMBRES_TRIMESTRE[padronPeriodo] || padronPeriodo}`
        }`,
        `Departamento: ${padronDepto || 'Todos los departamentos'} · Total: ${padronFiltrado.length} registros`,
      ],
      padronAnio !== 'todos' ? Number(padronAnio) : undefined
    )
    autoTable(doc, {
      startY,
      ...opcionesTablaMembrete(doc),
      head: [['Folio Personal', 'Nombre', 'CURP', 'Departamento', 'Curso', 'Horario', 'Estado']],
      body: padronFiltrado.map((r) => [
        r['Folio personal'] || '',
        r.NombreCompleto || '',
        r.Curp || '',
        r.Departamento || '',
        r.Curso || '',
        r.Horario || '',
        r.Estado || '',
      ]),
      styles: { fontSize: 7 },
      headStyles: { fillColor: [27, 57, 106] },
    })
    doc.save(`Base_Inscritos_${padronAnio}_${padronPeriodo}.pdf`)
  }

  // --- Lógica Reporte Personalizado (PDF / Excel) ---
  const foliosDisponiblesPers = useMemo(() => {
    if (!persCurso) return persCatalogo.folios || []
    const cNorm = persCurso.trim().toLowerCase()
    const filtrados = (persCatalogo.folios || []).filter(
      (item) => String(item.curso || '').trim().toLowerCase() === cNorm
    )
    return filtrados.length > 0 ? filtrados : persCatalogo.folios || []
  }, [persCatalogo.folios, persCurso])

  function filtrarFilasPersonalizado(filasBase, estadoFiltro = persEstado, tipoFiltro = persTipo) {
    if (!Array.isArray(filasBase)) return []
    const tNorm = String(tipoFiltro || '').toLowerCase().trim()
    return filasBase.filter((f) => {
      const est = String(f.Estado || 'activo').toLowerCase().trim()
      const asist = String(f.Asistencia || '').toLowerCase().trim()
      if (estadoFiltro === 'activo' && (est === 'cancelado' || est === 'baja')) return false
      if (estadoFiltro === 'aprobada' && (est === 'cancelado' || est === 'baja' || asist !== 'aprobada')) return false
      if (estadoFiltro === 'cancelado' && est !== 'cancelado' && est !== 'baja') return false
      if (tNorm && !String(f.tipo || '').toLowerCase().includes(tNorm)) return false
      return true
    })
  }

  const persFiltrado = useMemo(
    () => filtrarFilasPersonalizado(persFilas, persEstado, persTipo),
    [persFilas, persEstado, persTipo]
  )

  function calcularResumenPersonalizado(lista) {
    const docentesUnicos = new Set()
    const cursosUnicos = new Set()
    const porDepto = new Map()
    const porCurso = new Map()
    let hombres = 0
    let mujeres = 0
    let docente = 0
    let profesional = 0
    let aprobados = 0

    for (const f of lista) {
      const claveDoc = (f.Curp || f.Email || f.NombreCompleto || '').toLowerCase().trim()
      if (claveDoc) docentesUnicos.add(claveDoc)
      if (f.Curso) {
        cursosUnicos.add(f.Curso)
        const keyCurso = `${f.Id_Curso || 'S/F'}|||${f.Curso}`
        porCurso.set(keyCurso, (porCurso.get(keyCurso) || 0) + 1)
      }
      const dep = f.Departamento || 'Sin especificar'
      porDepto.set(dep, (porDepto.get(dep) || 0) + 1)

      if (f.Genero === 'Hombre') hombres++
      else if (f.Genero === 'Mujer') mujeres++
      if (f.tipo === 'Docente') docente++
      else if (f.tipo === 'Profesional') profesional++
      if (f.Asistencia === 'Aprobada') aprobados++
    }

    return {
      total: lista.length,
      docentesUnicos: docentesUnicos.size,
      cursosUnicos: cursosUnicos.size,
      hombres,
      mujeres,
      docente,
      profesional,
      aprobados,
      porDepto: [...porDepto.entries()].sort((a, b) => b[1] - a[1]),
      porCurso: [...porCurso.entries()]
        .map(([k, n]) => {
          const [folio, nombre] = k.split('|||')
          return { folio, nombre, cantidad: n }
        })
        .sort((a, b) => b.cantidad - a.cantidad),
    }
  }

  const persResumen = useMemo(() => calcularResumenPersonalizado(persFiltrado), [persFiltrado])

  function agruparPorCursoPersonalizado(lista, deptoFiltro = persDepto) {
    const mapa = new Map()
    const normKey = (v) =>
      String(v || '')
        .toUpperCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim()

    for (const r of lista) {
      const k = `${normKey(r.Id_Curso || 'S/F')}|||${normKey(r.Curso || '')}|||${r.Anio || ''}|||${r.Trimestre || ''}`
      if (!mapa.has(k)) {
        const deptosParticipantes = new Set()
        if (r.Departamento && r.Departamento !== 'Sin especificar') {
          deptosParticipantes.add(r.Departamento)
        }
        mapa.set(k, {
          Id_Curso: r.Id_Curso || '—',
          Curso: r.Curso || '—',
          Anio: r.Anio || '—',
          Trimestre: r.Trimestre || null,
          FechaCurso: r.FechaCurso || '',
          PeriodoTexto: r.Trimestre
            ? `${NOMBRES_TRIMESTRE[r.Trimestre] || `Periodo ${r.Trimestre}`}${r.EsExtemporaneo ? ' (Extemp.)' : ''}${
                r.FechaCurso ? ` · ${r.FechaCurso}` : ''
              }`
            : r.FechaCurso || '—',
          Departamento:
            r.DepartamentoOferente && r.DepartamentoOferente !== 'Sin especificar'
              ? r.DepartamentoOferente
              : deptoFiltro || r.Departamento || 'Sin especificar',
          _deptosParticipantes: deptosParticipantes,
          Horas: r.Horas ?? '',
          tipo: r.tipo || '',
          Total: 0,
        })
      }
      const item = mapa.get(k)
      item.Total += 1
      if (r.Departamento && r.Departamento !== 'Sin especificar') {
        item._deptosParticipantes.add(r.Departamento)
      }
    }

    const agrupados = [...mapa.values()].map((item) => {
      if (!deptoFiltro && item.Departamento === 'Sin especificar' && item._deptosParticipantes.size > 0) {
        const listaDeptos = [...item._deptosParticipantes]
        item.Departamento =
          listaDeptos.length <= 2 ? listaDeptos.join(' / ') : `${listaDeptos[0]} (+${listaDeptos.length - 1})`
      }
      delete item._deptosParticipantes
      return item
    })

    agrupados.sort(
      (a, b) =>
        (Number(a.Anio) || 0) - (Number(b.Anio) || 0) ||
        (Number(a.Trimestre) || 9) - (Number(b.Trimestre) || 9) ||
        String(a.Id_Curso || '').localeCompare(String(b.Id_Curso || ''), 'es') ||
        String(a.Curso || '').localeCompare(String(b.Curso || ''), 'es')
    )
    return agrupados
  }

  const persCursosAgrupados = useMemo(
    () => agruparPorCursoPersonalizado(persFiltrado, persDepto),
    [persFiltrado, persDepto]
  )

  function construirColumnasPersonalizadas(colsCfg = persColumnas) {
    const cols = [
      {
        id: 'num',
        label: '#',
        wch: 6,
        widthMm: 10,
        align: 'center',
        valor: (_r, i) => String(i + 1),
      },
    ]

    if (colsCfg.incluirPersonas) {
      cols.push({
        id: 'folioPersonal',
        label: 'Folio Personal',
        wch: 22,
        widthMm: 30,
        valor: (r) => r['Folio personal'] || '—',
      })
      cols.push({
        id: 'docente',
        label: 'Docente',
        wch: 32,
        widthMm: 44,
        valor: (r) => r.NombreCompleto || '—',
      })
    }

    if (colsCfg.folioCurso) {
      cols.push({
        id: 'folioCurso',
        label: 'ID / Folio Curso',
        wch: 22,
        widthMm: 34,
        valor: (r) => r.Id_Curso || '—',
      })
    }

    if (colsCfg.curso) {
      cols.push({
        id: 'curso',
        label: 'Nombre del Curso',
        wch: 48,
        widthMm: 70,
        valor: (r) => r.Curso || '—',
      })
    }

    if (colsCfg.anio) {
      cols.push({
        id: 'anio',
        label: 'Año',
        wch: 9,
        widthMm: 14,
        align: 'center',
        valor: (r) => (r.Anio ? String(r.Anio) : '—'),
      })
    }

    if (colsCfg.periodo) {
      cols.push({
        id: 'periodo',
        label: 'Periodo oficial',
        wch: 34,
        widthMm: 44,
        valor: (r) =>
          r.PeriodoTexto ||
          (r.Trimestre
            ? `${NOMBRES_TRIMESTRE[r.Trimestre] || `Periodo ${r.Trimestre}`}${r.EsExtemporaneo ? ' (Extemp.)' : ''}${
                r.FechaCurso ? ` · ${r.FechaCurso}` : ''
              }`
            : r.FechaCurso || '—'),
      })
    }

    if (colsCfg.tipoCurso) {
      cols.push({
        id: 'tipoCurso',
        label: 'Tipo',
        wch: 16,
        widthMm: 22,
        align: 'center',
        valor: (r) => r.tipo || '—',
      })
    }

    if (colsCfg.departamento) {
      cols.push({
        id: 'departamento',
        label: 'Departamento',
        wch: 38,
        widthMm: 42,
        valor: (r) => r.Departamento || '—',
      })
    }

    if (colsCfg.horas) {
      cols.push({
        id: 'horas',
        label: 'Horas',
        wch: 10,
        widthMm: 14,
        align: 'center',
        valor: (r) => (r.Horas !== undefined && r.Horas !== '' ? `${r.Horas} hrs` : '—'),
      })
    }

    if (colsCfg.totalParticipantes && !colsCfg.incluirPersonas) {
      cols.push({
        id: 'total',
        label: 'Inscritos por curso',
        wch: 18,
        widthMm: 24,
        align: 'center',
        valor: (r) => String(r.Total ?? 0),
      })
    }

    if (colsCfg.incluirPersonas) {
      cols.push({
        id: 'asistencia',
        label: 'Asistencia',
        wch: 14,
        widthMm: 20,
        align: 'center',
        valor: (r) => r.Asistencia || r.Estado || '—',
      })
    }

    // Si desmarcó todas las columnas opcionales, al menos mostrar Nombre del Curso
    if (cols.length === 1) {
      cols.push({
        id: 'curso',
        label: 'Nombre del Curso',
        wch: 48,
        widthMm: 120,
        valor: (r) => r.Curso || '—',
      })
    }

    return cols
  }

  const persColumnasActivas = useMemo(() => construirColumnasPersonalizadas(persColumnas), [persColumnas])

  function etiquetaFiltrosPers() {
    return {
      anio: persAnio === 'todos' ? 'Todos los años' : persAnio,
      trimestre:
        persTrimestre === 'todos'
          ? 'Todos los periodos'
          : `Periodo ${NOMBRES_TRIMESTRE[persTrimestre] || persTrimestre}`,
      curso: persCurso || 'Todos los cursos',
      folio: persFolioCurso || 'Todos los folios',
      depto: persDepto || 'Todos los departamentos',
      tipo: persTipo || 'Todos (Docente y Profesional)',
      estado:
        persEstado === 'activo'
          ? 'Solo activos'
          : persEstado === 'aprobada'
          ? 'Solo asistencia aprobada'
          : persEstado === 'cancelado'
          ? 'Cancelados / Baja'
          : 'Todos los estados',
    }
  }

  async function consultarPersonalizado() {
    setPersCargando(true)
    setErrorMsg('')
    try {
      const filas = await obtenerPadronInscritos({
        anio: persAnio,
        periodo: persTrimestre,
        departamento: persDepto,
        tipoFiltroDepartamento: 'oferente',
        curso: persCurso,
        folioCurso: persFolioCurso,
        incluirCancelados: true,
      })
      setPersFilas(filas || [])
      setPersCargando(false)
      return filas || []
    } catch (err) {
      console.error(err)
      setErrorMsg('No se pudo generar el reporte personalizado: ' + err.message)
      setPersCargando(false)
      return null
    }
  }

  function limpiarFiltrosPersonalizado() {
    setPersAnio('todos')
    setPersTrimestre('todos')
    setPersCurso('')
    setPersFolioCurso('')
    setPersDepto('')
    setPersTipo('')
    setPersEstado('activo')
    setPersFilas(null)
    setErrorMsg('')
  }

  async function descargarPersonalizadoExcel() {
    let lista = persFilas !== null ? persFiltrado : null
    if (lista === null) {
      const crudas = await consultarPersonalizado()
      if (!crudas) return
      lista = filtrarFilasPersonalizado(crudas, persEstado, persTipo)
    }
    if (lista.length === 0) {
      setErrorMsg('No hay registros que coincidan con los filtros seleccionados para exportar a Excel.')
      return
    }
    const f = etiquetaFiltrosPers()
    const filasSalida = persColumnas.incluirPersonas ? lista : agruparPorCursoPersonalizado(lista, persDepto)
    const cols = construirColumnasPersonalizadas(persColumnas)

    const aoaDetalle = [
      [
        persColumnas.incluirPersonas
          ? 'REPORTE PERSONALIZADO DE CAPACITACIÓN DOCENTE (POR PARTICIPANTE) · ITD'
          : 'REPORTE DE CURSOS DE CAPACITACIÓN DOCENTE · ITD',
      ],
      [`Año: ${f.anio}`, `Periodo: ${f.trimestre}`, `Departamento: ${f.depto}`, `Tipo: ${f.tipo}`],
      [
        `Curso: ${f.curso}`,
        `Folio curso: ${f.folio}`,
        `Total de filas: ${filasSalida.length}`,
        persColumnas.totalParticipantes && !persColumnas.incluirPersonas
          ? `Total inscritos: ${lista.length}`
          : '',
      ],
      [],
      cols.map((c) => c.label),
      ...filasSalida.map((r, i) => cols.map((c) => c.valor(r, i))),
    ]

    const wsDetalle = XLSX.utils.aoa_to_sheet(aoaDetalle)
    wsDetalle['!cols'] = cols.map((c) => ({ wch: c.wch || 20 }))

    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(
      wb,
      wsDetalle,
      persColumnas.incluirPersonas ? 'Detalle_Participantes' : 'Cursos'
    )
    XLSX.writeFile(wb, `Reporte_${persColumnas.incluirPersonas ? 'Detalle' : 'Cursos'}_${persAnio}_${persTrimestre}.xlsx`)
  }

  async function descargarPersonalizadoPDF() {
    let lista = persFilas !== null ? persFiltrado : null
    if (lista === null) {
      const crudas = await consultarPersonalizado()
      if (!crudas) return
      lista = filtrarFilasPersonalizado(crudas, persEstado, persTipo)
    }
    if (lista.length === 0) {
      setErrorMsg('No hay registros que coincidan con los filtros seleccionados para imprimir en PDF.')
      return
    }
    const f = etiquetaFiltrosPers()
    const filasSalida = persColumnas.incluirPersonas ? lista : agruparPorCursoPersonalizado(lista, persDepto)
    const cols = construirColumnasPersonalizadas(persColumnas)

    const usarHorizontal = persColumnas.incluirPersonas || cols.length > 6
    const doc = crearDocumentoCarta(jsPDF, { orientation: usarHorizontal ? 'landscape' : 'portrait' })
    const usableWidth = (usarHorizontal ? 279.4 : 215.9) - 28

    const subtitulos = [
      `Año: ${f.anio} · Periodo: ${f.trimestre} · Departamento: ${f.depto} · Tipo: ${f.tipo}`,
    ]
    if (persCurso || persFolioCurso) {
      subtitulos.push(`Curso: ${f.curso} · Folio curso: ${f.folio}`)
    }
    subtitulos.push(
      persColumnas.incluirPersonas
        ? `Total participantes: ${filasSalida.length}`
        : `Total de cursos: ${filasSalida.length}${
            persColumnas.totalParticipantes ? ` · Total de inscritos sumados: ${lista.length}` : ''
          }`
    )

    const startY = await dibujarEncabezadoPDF(
      doc,
      persColumnas.incluirPersonas
        ? 'Reporte Personalizado de Capacitación Docente'
        : 'Reporte de Cursos de Capacitación Docente',
      subtitulos,
      persAnio !== 'todos' ? Number(persAnio) : undefined
    )

    const sumaW = cols.reduce((acc, c) => acc + (c.widthMm || 25), 0)
    const columnStyles = {}
    cols.forEach((c, idx) => {
      columnStyles[idx] = {
        cellWidth: Number((((c.widthMm || 25) / sumaW) * usableWidth).toFixed(1)),
        ...(c.align ? { halign: c.align } : {}),
      }
    })

    autoTable(doc, {
      startY,
      ...opcionesTablaMembrete(doc),
      head: [cols.map((c) => c.label)],
      body: filasSalida.map((r, i) => cols.map((c) => c.valor(r, i))),
      styles: { fontSize: usarHorizontal ? 7 : 8, cellPadding: 2, overflow: 'linebreak' },
      headStyles: { fillColor: [27, 57, 106], textColor: 255, fontStyle: 'bold' },
      columnStyles,
    })

    doc.save(`Reporte_${persColumnas.incluirPersonas ? 'Detalle' : 'Cursos'}_${persAnio}_${persTrimestre}.pdf`)
  }

  function filasPlanas(r) {
    if (!r) return []
    return [
      ['TOTAL DE INSCRIPCIONES', r.totalInscripciones],
      ['Hombres', r.porGenero?.Hombre || 0],
      ['Mujeres', r.porGenero?.Mujer || 0],
      ['Tipo Docente', r.porTipo?.Docente || 0],
      ['Tipo Profesional', r.porTipo?.Profesional || 0],
      [],
      ['LICENCIATURA', r.licenciatura?.total || 0],
      ['  Hombres', r.licenciatura?.porGenero?.Hombre || 0],
      ['  Mujeres', r.licenciatura?.porGenero?.Mujer || 0],
      ['  Tipo Docente', r.licenciatura?.porTipo?.Docente || 0],
      ['  Tipo Profesional', r.licenciatura?.porTipo?.Profesional || 0],
      ['  Habilidades Digitales', r.licenciatura?.habilidadesDigitales || 0],
      ['  Estrategias Tutoriales / Salud Emocional', r.licenciatura?.saludEmocional || 0],
      [],
      ['POSGRADO (Maestría/Doctorado)', r.posgrado?.total || 0],
      ['  Hombres', r.posgrado?.porGenero?.Hombre || 0],
      ['  Mujeres', r.posgrado?.porGenero?.Mujer || 0],
      ['  Tipo Docente', r.posgrado?.porTipo?.Docente || 0],
      ['  Tipo Profesional', r.posgrado?.porTipo?.Profesional || 0],
      ['  Habilidades Digitales', r.posgrado?.habilidadesDigitales || 0],
      ['  Estrategias Tutoriales / Salud Emocional', r.posgrado?.saludEmocional || 0],
      [],
      ['DOCENTES ÚNICOS EN EL PERIODO', r.docentesUnicos || 0],
      ['  Hombres', r.docentesUnicosPorGenero?.Hombre || 0],
      ['  Mujeres', r.docentesUnicosPorGenero?.Mujer || 0],
      ['  Tipo Docente', r.docentesUnicosPorTipo?.Docente || 0],
      ['  Tipo Profesional', r.docentesUnicosPorTipo?.Profesional || 0],
      ['Total de docentes en la institución (plantilla activa)', r.totalDocentesInstitucion || 417],
      ['% de participación (cobertura de plantilla)', `${r.porcentajeParticipacion || 0}%`],
      [],
      ['SIN PARTICIPAR EN EL PERIODO', r.sinParticipar?.total || 0],
      ['  Hombres', r.sinParticipar?.porGenero?.Hombre || 0],
      ['  Mujeres', r.sinParticipar?.porGenero?.Mujer || 0],
      [],
      ['DISTRIBUCIÓN POR NÚMERO DE CURSOS TOMADOS', ''],
      ['1 curso', r.distribucionPorNumeroCursos?.[1] || 0],
      ['2 cursos', r.distribucionPorNumeroCursos?.[2] || 0],
      ['3 cursos', r.distribucionPorNumeroCursos?.[3] || 0],
      ['4 cursos', r.distribucionPorNumeroCursos?.[4] || 0],
      ['5 cursos', r.distribucionPorNumeroCursos?.[5] || 0],
      ['6 o más cursos', r.distribucionPorNumeroCursos?.['6+'] || 0],
      [],
      ['CURSOS MÁS DEMANDADOS', ''],
      ...(r.cursosMasDemandados || []).map((c) => [`  ${c.nombre}`, c.cantidad]),
      [],
      ['PARTICIPACIÓN POR DEPARTAMENTO', ''],
      ...(r.porDepartamento || []).map((d) => [`  ${d.nombre}`, d.cantidad]),
    ]
  }

  const NOMBRES_TRIMESTRE = { 1: 'Enero', 2: 'Junio', 3: 'Agosto' }

  function tituloPeriodo() {
    const t = Math.min(reporte?.trimestre || trimestre || 3, 3)
    const nomPer = NOMBRES_TRIMESTRE[t] || `Periodo ${t}`
    const esAcum = tipoPeriodo === 'anio' || tipoPeriodo === 'acumulado' || tipoPeriodo === 'acumulado_trimestre' || Boolean(reporte?.esAcumulado)
    if (tipoPeriodo === 'anio') return `Reporte Acumulado Anual ${anio} (Enero, Junio y Agosto)`
    if (esAcum) {
      return t >= 3
        ? `Reporte Acumulado Anual ${anio} (Enero, Junio y Agosto)`
        : `Reporte Acumulado a ${nomPer} ${anio}`
    }
    if (tipoPeriodo === 'actual') return `Periodo actual (${nomPer} ${reporte?.rango?.fin?.slice(0, 4) || anio})`
    return `Periodo ${nomPer} ${anio}`
  }

  function periodoTextoOficio() {
    const t = Math.min(reporte?.trimestre || trimestre || 3, 3)
    const nomPer = NOMBRES_TRIMESTRE[t] || `${t}° Periodo`
    if (tipoPeriodo === 'anio') return `el Año Completo ${anio}`
    if (tipoPeriodo === 'acumulado' || Boolean(reporte?.esAcumulado)) {
      return t >= 3 ? `el Periodo Anual Acumulado ${anio}` : `el Periodo Acumulado a ${nomPer} ${anio}`
    }
    return `el Periodo ${nomPer} ${reporte?.rango?.fin?.slice(0, 4) || anio}`
  }

  async function descargarOficioWord() {
    if (!reporte) return
    const ind = modoConteo === 'unicos'
      ? (reporte.indicadoresOficio || {})
      : (reporte.indicadoresRegistros || {})
    await generarOficioDOC({
      numOficio,
      anio,
      fechaTexto: fechaOficio,
      nombreJefe,
      cargoJefe,
      periodoTexto: periodoTextoOficio().replace(/^el\s+/i, ''),
      nombreFirma,
      cargoFirma,
      indicadores: ind,
    })
    const folio = `Oficio No. ${numOficio}/${anio}`
    await registrarReporteGenerado({
      id: `${folio}_${Date.now()}`,
      folio,
      tipo: 'Formato .DOC (Word)',
      periodo: periodoTextoOficio(),
      anio,
      trimestre: Math.min(reporte?.trimestre || trimestre || 3, 3),
      totalInscripciones: ind.totalRegistros || 0,
      totalHoras: 40,
      porcentajeAprobacion: ind.coberturaPorcentaje || 100,
      elaboro: nombreFirma,
      fecha: new Date().toISOString(),
    })
    setMensajeExito(`¡${folio} generado, registrado en bitácora y descargado en .DOC (Word) con éxito!`)
    setTimeout(() => setMensajeExito(''), 7000)
  }

  async function descargarOficioPDF() {
    if (!reporte) return
    const ind = modoConteo === 'unicos'
      ? (reporte.indicadoresOficio || {})
      : (reporte.indicadoresRegistros || {})
    await generarOficioPDF({
      numOficio,
      anio,
      fechaTexto: fechaOficio,
      nombreJefe,
      cargoJefe,
      periodoTexto: periodoTextoOficio().replace(/^el\s+/i, ''),
      nombreFirma,
      cargoFirma,
      indicadores: ind,
      descargar: true,
    })
    const folio = `Oficio No. ${numOficio}/${anio}`
    await registrarReporteGenerado({
      id: `${folio}_${Date.now()}`,
      folio,
      tipo: 'Formato Oficial PDF',
      periodo: periodoTextoOficio(),
      anio,
      trimestre: Math.min(reporte?.trimestre || trimestre || 3, 3),
      totalInscripciones: ind.totalRegistros || 0,
      totalHoras: 40,
      porcentajeAprobacion: ind.coberturaPorcentaje || 100,
      elaboro: nombreFirma,
      fecha: new Date().toISOString(),
    })
    setMensajeExito(`¡${folio} generado, registrado en bitácora y descargado en PDF oficial con éxito!`)
    setTimeout(() => setMensajeExito(''), 7000)
  }

  function participantesFiltrados(r, incluirEstatusAsistencia = false) {
    if (!r?.detalleParticipantes) return []
    const q = busquedaNombre.trim().toLowerCase()
    return r.detalleParticipantes.filter((p) => {
      const coincideDepto =
        !filtroDepartamento ||
        (p.departamentoCanon || canonizarDepartamento(p.departamento)) === filtroDepartamento
      const coincideTexto =
        !q ||
        String(p.nombre || '').toLowerCase().includes(q) ||
        String(p.curso || '').toLowerCase().includes(q) ||
        String(p.folioPersonal || p.folio || '').toLowerCase().includes(q) ||
        String(p.folioCurso || '').toLowerCase().includes(q)
      const coincideEstatus =
        !incluirEstatusAsistencia ||
        !filtroEstatusAsistencia ||
        p.asistencia === filtroEstatusAsistencia
      return coincideDepto && coincideTexto && coincideEstatus
    })
  }

  function exportarParticipantesExcel(incluirAsistencia = false) {
    if (!reporte) return
    const lista = participantesFiltrados(reporte, incluirAsistencia)
    const tituloDepto = filtroDepartamento || 'Todos los departamentos'
    const encabezados = incluirAsistencia
      ? ['Folio Personal', 'Nombre', 'Departamento', 'Curso', 'Clave / Folio Curso', 'Asistencia']
      : ['Folio', 'Nombre', 'Curso', 'Departamento oferente']
    const filas = incluirAsistencia
      ? lista.map((p) => [p.folioPersonal || p.folio, p.nombre, p.departamentoCanon || p.departamento, p.curso, p.folioCurso, p.asistencia])
      : lista.map((p) => [p.folio, p.nombre, p.curso, p.departamentoOferente])

    const ws = XLSX.utils.aoa_to_sheet([
      [`Departamento: ${tituloDepto}`],
      [`Periodo: ${tituloPeriodo()} (${reporte.rango.inicio} a ${reporte.rango.fin})`],
      [],
      encabezados,
      ...filas,
    ])
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, incluirAsistencia ? 'ListaAsistencia' : 'Participantes')
    const sufijo = filtroDepartamento ? `_${filtroDepartamento}` : ''
    XLSX.writeFile(
      wb,
      `${incluirAsistencia ? 'ListaAsistencia' : 'Participantes'}_${reporte.rango.inicio}_a_${reporte.rango.fin}${sufijo}.xlsx`
    )
  }

  async function exportarParticipantesPDF(incluirAsistencia = false) {
    if (!reporte) return
    const lista = participantesFiltrados(reporte, incluirAsistencia)
    const tituloDepto = filtroDepartamento || 'Todos los departamentos'
    const doc = crearDocumentoCarta(jsPDF)

    const startY = await dibujarEncabezadoPDF(
      doc,
      incluirAsistencia ? 'Lista de Asistencia por Departamento' : 'Listado de Participantes',
      [
        `Departamento: ${tituloDepto}`,
        `Periodo: ${tituloPeriodo()} (${reporte.rango.inicio} a ${reporte.rango.fin})`,
      ]
    )

    autoTable(doc, {
      startY,
      ...opcionesTablaMembrete(doc),
      head: [
        incluirAsistencia
          ? ['Folio Personal', 'Docente', 'Departamento', 'Curso', 'Clave Curso', 'Asistencia']
          : ['Folio', 'Nombre', 'Curso', 'Departamento oferente'],
      ],
      body: incluirAsistencia
        ? lista.map((p) => [p.folioPersonal || p.folio, p.nombre, p.departamentoCanon || p.departamento, p.curso, p.folioCurso, p.asistencia])
        : lista.map((p) => [p.folio, p.nombre, p.curso, p.departamentoOferente]),
      styles: { fontSize: 7.5 },
      headStyles: { fillColor: [27, 57, 106] },
    })

    const sufijo = filtroDepartamento ? `_${filtroDepartamento}` : ''
    doc.save(
      `${incluirAsistencia ? 'ListaAsistencia' : 'Participantes'}_${reporte.rango.inicio}_a_${reporte.rango.fin}${sufijo}.pdf`
    )
  }

  function exportarExcel() {
    if (!reporte) return
    const ws = XLSX.utils.aoa_to_sheet([
      ['Reporte de Inscripciones', `${reporte.rango.inicio} a ${reporte.rango.fin}`],
      [],
      ...filasPlanas(reporte),
    ])
    ws['!cols'] = [{ wch: 38 }, { wch: 16 }]
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, 'Reporte')
    XLSX.writeFile(wb, `Reporte_${reporte.rango.inicio}_a_${reporte.rango.fin}.xlsx`)
  }

  async function exportarGraficasPDF() {
    if (!reporte) return
    setGenerandoGraficasPDF(true)
    setErrorMsg('')
    try {
      const hist = await calcularHistoricoMultianual([2022, 2023, 2024, 2025, 2026])
      const archivo = await exportarPDFHistoricoMultianual({
        historico: hist,
        anio,
        reporte,
      })
      setMensajeExito(`¡Reporte oficial con gráficas multianuales (${archivo}) generado y descargado con éxito!`)
      setTimeout(() => setMensajeExito(''), 7000)
    } catch (err) {
      console.error('Error al exportar gráficas a PDF:', err)
      setErrorMsg('No se pudo generar el documento PDF con las gráficas: ' + (err.message || 'Error desconocido'))
    } finally {
      setGenerandoGraficasPDF(false)
    }
  }

  async function exportarPDF() {
    if (!reporte) return
    const doc = crearDocumentoCarta(jsPDF)

    const tituloDoc = tipoPeriodo === 'anio' ? `Reporte Anual de Capacitación ${anio}` : 'Reporte de Inscripciones y Capacitación Docente'
    const startY = await dibujarEncabezadoPDF(doc, tituloDoc, [
      `Periodo: ${tituloPeriodo()} (${reporte.rango.inicio} a ${reporte.rango.fin})`,
      `Fecha de emisión: ${new Date().toLocaleDateString('es-MX', { year: 'numeric', month: 'long', day: 'numeric' })}`,
    ])

    autoTable(doc, {
      startY,
      ...opcionesTablaMembrete(doc),
      head: [['Indicador / Desglose', 'Total Registros']],
      body: filasPlanas(reporte).map(([a, b]) => [a || '', b === undefined ? '' : String(b)]),
      styles: { fontSize: 8.5, cellPadding: 2.2 },
      headStyles: { fillColor: [27, 57, 106], fontStyle: 'bold' },
      didParseCell: function (data) {
        if (
          data.row.raw[0] &&
          (data.row.raw[0].startsWith('TOTAL') ||
            data.row.raw[0].startsWith('LICENCIATURA') ||
            data.row.raw[0].startsWith('POSGRADO') ||
            data.row.raw[0].startsWith('DOCENTES ÚNICOS') ||
            data.row.raw[0].startsWith('SIN PARTICIPAR') ||
            data.row.raw[0].startsWith('DISTRIBUCIÓN') ||
            data.row.raw[0].startsWith('CURSOS MÁS') ||
            data.row.raw[0].startsWith('PARTICIPACIÓN'))
        ) {
          data.cell.styles.fontStyle = 'bold'
          data.cell.styles.fillColor = [241, 245, 249]
          data.cell.styles.textColor = [27, 57, 106]
        }
      },
    })

    try {
      const hist = await calcularHistoricoMultianual([2022, 2023, 2024, 2025, 2026])
      doc.addPage()
      const startYGraf = await dibujarEncabezadoPDF(
        doc,
        'Evolución Histórica y Acumulado Multianual de Capacitación Docente',
        [
          `Periodo evaluado: ${tituloPeriodo()} | Ciclo: ${anio}`,
          'Instituto Tecnológico de Durango · TecNM',
        ],
        anio
      )
      const imgEvol = generarCanvasEvolucionAcumulado(hist)
      doc.addImage(imgEvol, 'JPEG', 14, startYGraf + 2, 188, 76, 'GRAF_EVOLUCION_DETALLE', 'FAST')
      const imgTipo = generarCanvasBarrasDobles(hist, {
        clave1: 'tipoDocente',
        nombre1: 'Formación Docente',
        color1: '#16A34A',
        clave2: 'tipoProfesional',
        nombre2: 'Actualización Profesional',
        color2: '#D97706',
        titulo: '2. Inscripciones por Tipo de Curso por Año (2022 - 2026)',
        subtitulo: 'Formación Docente (Verde) vs Actualización Profesional (Ámbar)',
      })
      doc.addImage(imgTipo, 'JPEG', 14, startYGraf + 81, 188, 72, 'GRAF_TIPO_DETALLE', 'FAST')
    } catch (e) {
      console.warn('No se pudieron incrustar las gráficas al reporte detallado:', e)
    }

    const nombreArchivo =
      tipoPeriodo === 'anio'
        ? `Reporte_Capacitacion_Anual_${anio}.pdf`
        : `Reporte_Inscripciones_${reporte.rango.inicio}_a_${reporte.rango.fin}.pdf`
    doc.save(nombreArchivo)
  }

  const departamentosCatalogo = reporte?.departamentosDisponibles || CATALOGO_DEPARTAMENTOS_ITD

  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 sm:p-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500"></span>
            <span className="text-xs font-bold text-slate-500 tracking-wide uppercase">Módulo de Administración</span>
          </div>
          <h2 className="text-2xl font-bold text-itd-navy">Reportes de Capacitación y Actualización</h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Estadísticas consolidadas, listas de asistencia por departamento y descarga de padrón TecNM / ITD.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 bg-slate-100 p-1 rounded-xl border border-slate-200">
          <button
            type="button"
            onClick={() => {
              setModoPantalla('estadisticas')
              setErrorMsg('')
            }}
            className={`px-3.5 py-2 text-xs font-bold rounded-lg transition-all cursor-pointer ${
              modoPantalla === 'estadisticas'
                ? 'bg-itd-navy text-white shadow-xs'
                : 'text-slate-700 hover:bg-white'
            }`}
          >
            📊 Estadísticas y Oficio ITD
          </button>
          <button
            type="button"
            onClick={() => {
              setModoPantalla('personalizado')
              setErrorMsg('')
            }}
            className={`px-3.5 py-2 text-xs font-bold rounded-lg transition-all cursor-pointer ${
              modoPantalla === 'personalizado'
                ? 'bg-itd-guinda text-white shadow-xs'
                : 'text-slate-700 hover:bg-white'
            }`}
          >
            🎛️ Reporte Personalizado (PDF / Excel)
          </button>
          <button
            type="button"
            onClick={() => {
              setModoPantalla('padron')
              setErrorMsg('')
            }}
            className={`px-3.5 py-2 text-xs font-bold rounded-lg transition-all cursor-pointer ${
              modoPantalla === 'padron'
                ? 'bg-emerald-700 text-white shadow-xs'
                : 'text-slate-700 hover:bg-white'
            }`}
          >
            📥 Base de Inscritos (Excel / CSV / PDF)
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="p-3.5 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl text-sm flex items-center gap-2">
          <span>⚠️</span>
          <span>{errorMsg}</span>
        </div>
      )}

      {mensajeExito && (
        <div className="p-3.5 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl text-sm flex items-center gap-2">
          <span>✅</span>
          <span>{mensajeExito}</span>
        </div>
      )}

      {modoPantalla === 'personalizado' ? (
        <div className="space-y-4">
          <div className="bg-slate-50/70 p-4 sm:p-5 rounded-xl border border-slate-200 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
              <div>
                <h3 className="text-sm font-bold text-itd-navy">
                  🎛️ Constructor de Reporte Personalizado
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Combina libremente Año, Periodo oficial (Enero, Junio, Agosto), Departamento que ofrece el curso, Tipo, Curso o Folio para previsualizar e imprimir en PDF o Excel.
                </p>
              </div>
              {persCatalogoCargando && (
                <span className="text-[11px] font-semibold text-slate-500">Actualizando listas…</span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Año</label>
                <select
                  value={persAnio}
                  onChange={(e) => {
                    setPersAnio(e.target.value)
                    setPersCurso('')
                    setPersFolioCurso('')
                    setPersFilas(null)
                  }}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800"
                >
                  <option value="todos">Todos los años</option>
                  {ANIOS.map((a) => (
                    <option key={a} value={String(a)}>{a}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Periodo oficial</label>
                <select
                  value={persTrimestre}
                  onChange={(e) => {
                    setPersTrimestre(e.target.value)
                    setPersCurso('')
                    setPersFolioCurso('')
                    setPersFilas(null)
                  }}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800"
                >
                  <option value="todos">Todos los periodos (Enero, Junio, Agosto)</option>
                  <option value="1">Periodo Enero (incl. extemp. Sep - Dic año previo)</option>
                  <option value="2">Periodo Junio (incl. extemp. Feb - May)</option>
                  <option value="3">Periodo Agosto (Jul - Ago)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Departamento que ofrece el curso</label>
                <select
                  value={persDepto}
                  onChange={(e) => {
                    setPersDepto(e.target.value)
                    setPersCurso('')
                    setPersFolioCurso('')
                    setPersFilas(null)
                  }}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800"
                >
                  <option value="">Todos los departamentos</option>
                  {(persCatalogo.departamentos || CATALOGO_DEPARTAMENTOS_ITD).map((d) => (
                    <option key={d} value={d}>{d}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Tipo de curso</label>
                <select
                  value={persTipo}
                  onChange={(e) => setPersTipo(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800"
                >
                  <option value="">Todos (Docente y Profesional)</option>
                  <option value="Docente">Formación Docente</option>
                  <option value="Profesional">Actualización Profesional</option>
                </select>
              </div>

              <div className="sm:col-span-2 lg:col-span-2">
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Curso ({persCatalogo.cursos?.length || 0})
                </label>
                <select
                  value={persCurso}
                  onChange={(e) => {
                    setPersCurso(e.target.value)
                    setPersFolioCurso('')
                    setPersFilas(null)
                  }}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800"
                >
                  <option value="">Todos los cursos</option>
                  {(persCatalogo.cursos || []).map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Folio del curso ({foliosDisponiblesPers.length})
                </label>
                <select
                  value={persFolioCurso}
                  onChange={(e) => {
                    setPersFolioCurso(e.target.value)
                    setPersFilas(null)
                  }}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 font-mono"
                >
                  <option value="">Todos los folios</option>
                  {foliosDisponiblesPers.map((item) => (
                    <option key={item.folio} value={item.folio}>
                      {item.folio}{item.curso ? ` · ${item.curso.slice(0, 48)}` : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Estatus / Asistencia</label>
                <select
                  value={persEstado}
                  onChange={(e) => setPersEstado(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800"
                >
                  <option value="activo">Solo activos</option>
                  <option value="aprobada">Solo asistencia aprobada</option>
                  <option value="todos">Todos (incluye cancelados)</option>
                  <option value="cancelado">Cancelados / Baja</option>
                </select>
              </div>
            </div>

            <div className="bg-white rounded-lg border border-slate-200 p-3 space-y-2">
              <p className="text-xs font-bold text-slate-700">
                Columnas a mostrar e imprimir (PDF y Excel):
              </p>
              <div className="flex flex-wrap gap-x-4 gap-y-2 text-xs text-slate-700">
                {[
                  { key: 'folioCurso', label: 'ID / Folio del curso' },
                  { key: 'curso', label: 'Nombre del curso' },
                  { key: 'anio', label: 'Año' },
                  { key: 'periodo', label: 'Periodo oficial' },
                  { key: 'tipoCurso', label: 'Tipo (Docente / Profesional)' },
                  { key: 'totalParticipantes', label: 'Número de inscritos por curso' },
                  { key: 'departamento', label: 'Departamento' },
                  { key: 'horas', label: 'Horas' },
                  { key: 'incluirPersonas', label: 'Incluir nombres de personas' },
                ].map((opt) => {
                  const disabled = opt.key === 'totalParticipantes' && persColumnas.incluirPersonas
                  return (
                    <label
                      key={opt.key}
                      className={`inline-flex items-center gap-1.5 select-none ${
                        disabled ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={Boolean(persColumnas[opt.key])}
                        disabled={disabled}
                        onChange={(e) =>
                          setPersColumnas((prev) => ({
                            ...prev,
                            [opt.key]: e.target.checked,
                          }))
                        }
                        className="rounded border-slate-300 text-itd-navy focus:ring-itd-navy"
                      />
                      <span className={opt.key === 'incluirPersonas' ? 'font-semibold text-itd-guinda' : ''}>
                        {opt.label}
                      </span>
                    </label>
                  )
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={consultarPersonalizado}
                  disabled={persCargando}
                  className="rounded-lg bg-itd-navy hover:bg-itd-navyDark text-white px-4 py-2 text-xs font-bold shadow-xs disabled:opacity-50 cursor-pointer"
                >
                  {persCargando ? 'Consultando…' : '🔍 Generar vista previa'}
                </button>
                <button
                  type="button"
                  onClick={limpiarFiltrosPersonalizado}
                  disabled={persCargando}
                  className="rounded-lg bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 px-3 py-2 text-xs font-semibold cursor-pointer"
                >
                  🧹 Limpiar filtros
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={descargarPersonalizadoPDF}
                  disabled={persCargando}
                  className="rounded-lg bg-itd-guinda hover:bg-itd-guinda/90 text-white px-3.5 py-2 text-xs font-bold shadow-xs disabled:opacity-50 cursor-pointer"
                >
                  📕 Imprimir / Descargar PDF
                </button>
                <button
                  type="button"
                  onClick={descargarPersonalizadoExcel}
                  disabled={persCargando}
                  className="rounded-lg bg-green-700 hover:bg-green-800 text-white px-3.5 py-2 text-xs font-bold shadow-xs disabled:opacity-50 cursor-pointer"
                >
                  📊 Descargar Excel (.xlsx)
                </button>
              </div>
            </div>
          </div>

          {persFilas === null && !persCargando ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/50 p-10 text-center space-y-1.5">
              <p className="text-sm font-semibold text-slate-700">
                Selecciona cualquier combinación de Año, Periodo oficial, Curso, Folio o Departamento
              </p>
              <p className="text-xs text-slate-500">
                Por defecto muestra solo la lista de <strong>Cursos</strong> (sin nombres de docentes). Presiona <strong>Generar vista previa</strong> o descarga directo en <strong>PDF</strong> / <strong>Excel</strong>.
              </p>
            </div>
          ) : persCargando ? (
            <p className="text-center text-sm text-slate-500 py-10">Consultando registros para tu reporte personalizado…</p>
          ) : (
            <div className="space-y-4">
              {(() => {
                const filasVista = persColumnas.incluirPersonas ? persFiltrado : persCursosAgrupados
                return (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5">
                      <p className="text-xs font-bold text-itd-navy">
                        {persColumnas.incluirPersonas
                          ? `${filasVista.length} participante(s) encontrado(s) en ${persResumen.cursosUnicos} curso(s)`
                          : `${filasVista.length} curso(s) encontrado(s)`}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Vista actual: {persColumnas.incluirPersonas ? 'Detalle por persona' : 'Solo cursos (sin nombres de docentes)'}
                      </p>
                    </div>

                    <div className="overflow-x-auto max-h-[520px] overflow-y-auto rounded-xl border border-slate-200">
                      <table className="w-full text-xs border-collapse">
                        <thead className="sticky top-0 bg-itd-navy text-white">
                          <tr>
                            {persColumnasActivas.map((col) => (
                              <th key={col.id} className="text-left py-2.5 px-3 whitespace-nowrap">
                                {col.label}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {filasVista.slice(0, 250).map((row, idx) => (
                            <tr key={idx} className="hover:bg-slate-50/70">
                              {persColumnasActivas.map((col) => (
                                <td
                                  key={col.id}
                                  className={`py-2 px-3 ${
                                    col.id === 'folioCurso' || col.id === 'folioPersonal'
                                      ? 'font-mono whitespace-nowrap text-slate-700'
                                      : col.id === 'curso' || col.id === 'docente'
                                      ? 'font-semibold text-slate-800'
                                      : 'text-slate-600'
                                  }`}
                                >
                                  {col.valor(row, idx)}
                                </td>
                              ))}
                            </tr>
                          ))}
                          {filasVista.length === 0 && (
                            <tr>
                              <td colSpan={persColumnasActivas.length} className="py-8 text-center text-slate-400">
                                No se encontraron registros con los filtros seleccionados.
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                    {filasVista.length > 250 && (
                      <p className="text-[11px] text-slate-500 text-right">
                        Mostrando primeros 250 en vista previa; las descargas PDF y Excel incluyen los {filasVista.length} registros.
                      </p>
                    )}
                  </>
                )
              })()}
            </div>
          )}
        </div>
      ) : modoPantalla === 'padron' ? (
        <div className="space-y-4">
          <div className="bg-slate-50/70 p-4 rounded-xl border border-slate-200 space-y-3">
            <div className="flex flex-wrap items-end gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Año</label>
                <select
                  value={padronAnio}
                  onChange={(e) => {
                    setPadronAnio(e.target.value)
                    setPadronFilas(null)
                  }}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800"
                >
                  <option value="todos">Todos los años</option>
                  {ANIOS.map((a) => (
                    <option key={a} value={String(a)}>{a}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Periodo oficial</label>
                <select
                  value={padronPeriodo}
                  onChange={(e) => {
                    setPadronPeriodo(e.target.value)
                    setPadronFilas(null)
                  }}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800"
                >
                  <option value="todos">Todo el año (Enero, Junio y Agosto)</option>
                  <option value="1">Periodo Enero (incl. extemp. Sep - Dic año previo)</option>
                  <option value="2">Periodo Junio (incl. extemp. Feb - May)</option>
                  <option value="3">Periodo Agosto (Jul - Ago)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Departamento</label>
                <select
                  value={padronDepto}
                  onChange={(e) => setPadronDepto(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 max-w-xs"
                >
                  <option value="">Todos los departamentos</option>
                  {CATALOGO_DEPARTAMENTOS_ITD.map((d) => (
                    <option key={d} value={d}>{d}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Estado</label>
                <select
                  value={padronEstado}
                  onChange={(e) => setPadronEstado(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800"
                >
                  <option value="todos">Todos</option>
                  <option value="activo">Solo activos</option>
                  <option value="cancelado">Cancelados / Baja</option>
                </select>
              </div>

              <div className="flex-1 min-w-[190px]">
                <label className="block text-xs font-semibold text-slate-600 mb-1">Buscar</label>
                <input
                  type="text"
                  value={padronBusqueda}
                  onChange={(e) => setPadronBusqueda(e.target.value)}
                  placeholder="Nombre, CURP, folio o curso…"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800"
                />
              </div>

              <button
                type="button"
                onClick={consultarPadron}
                disabled={padronCargando}
                className="rounded-lg bg-itd-navy text-white px-4 py-2 text-xs font-bold hover:bg-itd-navyDark disabled:opacity-50 cursor-pointer shadow-xs"
              >
                {padronCargando ? 'Consultando…' : '🔍 Consultar base'}
              </button>
            </div>
          </div>

          {padronFilas === null && !padronCargando ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/50 p-10 text-center text-sm text-slate-500">
              Elige el <strong>Año</strong>, <strong>Periodo</strong>, <strong>Departamento</strong> y haz clic en{' '}
              <strong>Consultar base</strong> para cargar y exportar los registros.
            </div>
          ) : padronCargando ? (
            <p className="text-center text-sm text-slate-500 py-10">Consultando base de inscritos…</p>
          ) : (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-bold text-itd-navy">
                  {padronFiltrado.length} registro(s) encontrado(s)
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={descargarPadronExcel}
                    disabled={padronFiltrado.length === 0}
                    className="rounded-lg bg-green-700 hover:bg-green-800 text-white px-3 py-1.5 text-xs font-semibold disabled:opacity-40 cursor-pointer"
                  >
                    📊 Descargar Excel (.xlsx)
                  </button>
                  <button
                    type="button"
                    onClick={descargarPadronCSV}
                    disabled={padronFiltrado.length === 0}
                    className="rounded-lg bg-blue-600 hover:bg-blue-700 text-white px-3 py-1.5 text-xs font-semibold disabled:opacity-40 cursor-pointer"
                  >
                    📄 Descargar CSV (.csv)
                  </button>
                  <button
                    type="button"
                    onClick={descargarPadronPDF}
                    disabled={padronFiltrado.length === 0}
                    className="rounded-lg bg-itd-guinda hover:bg-itd-guinda/90 text-white px-3 py-1.5 text-xs font-semibold disabled:opacity-40 cursor-pointer"
                  >
                    📕 Descargar PDF (.pdf)
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto max-h-[520px] overflow-y-auto rounded-xl border border-slate-200">
                <table className="w-full text-xs border-collapse">
                  <thead className="sticky top-0 bg-itd-navy text-white">
                    <tr>
                      <th className="text-left py-2.5 px-3">Folio personal</th>
                      <th className="text-left py-2.5 px-3">NombreCompleto</th>
                      <th className="text-left py-2.5 px-3">Curp</th>
                      <th className="text-left py-2.5 px-3">Departamento</th>
                      <th className="text-left py-2.5 px-3">Curso</th>
                      <th className="text-left py-2.5 px-3">Email</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {padronFiltrado.slice(0, 200).map((row, idx) => (
                      <tr key={idx} className="hover:bg-slate-50/70">
                        <td className="py-2 px-3 font-mono whitespace-nowrap text-slate-700">{row['Folio personal'] || '—'}</td>
                        <td className="py-2 px-3 font-semibold text-slate-800">{row.NombreCompleto}</td>
                        <td className="py-2 px-3 font-mono text-slate-600">{row.Curp}</td>
                        <td className="py-2 px-3 text-slate-600">{row.Departamento}</td>
                        <td className="py-2 px-3 text-slate-700">{row.Curso}</td>
                        <td className="py-2 px-3 text-slate-500">{row.Email}</td>
                      </tr>
                    ))}
                    {padronFiltrado.length === 0 && (
                      <tr>
                        <td colSpan={6} className="py-8 text-center text-slate-400">
                          No hay registros que coincidan con estos filtros.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
              {padronFiltrado.length > 200 && (
                <p className="text-[11px] text-slate-500 text-right">
                  Mostrando primeros 200 en vista previa; las descargas Excel / CSV / PDF incluyen los {padronFiltrado.length} registros.
                </p>
              )}
            </div>
          )}
        </div>
      ) : (
        <>
          {/* Controles de Selección de Periodo (Estadísticas) */}
          <div className="flex flex-wrap items-end gap-3 bg-slate-50/70 p-4 rounded-xl border border-slate-200">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Tipo de Periodo</label>
              <select
                value={tipoPeriodo}
                onChange={(e) => {
                  const val = e.target.value
                  setTipoPeriodo(val)
                  if (val === 'acumulado' && (!trimestre || trimestre > 3)) {
                    setTrimestre(3)
                  } else if (val === 'trimestre' && (!trimestre || trimestre > 3)) {
                    setTrimestre(1)
                  }
                  setReporte(null)
                  setErrorMsg('')
                }}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 shadow-2xs focus:ring-2 focus:ring-itd-navy focus:outline-hidden"
              >
                <option value="">-- Selecciona un periodo --</option>
                <option value="trimestre">Por Periodo oficial (Enero / Junio / Agosto)</option>
                <option value="acumulado">Acumulado al Periodo</option>
                <option value="anio">Acumulado Anual (3 periodos oficiales)</option>
                <option value="actual">Periodo actual en curso</option>
              </select>
            </div>

            {tipoPeriodo && tipoPeriodo !== 'actual' && (
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Año</label>
                <select
                  value={anio}
                  onChange={(e) => {
                    setAnio(Number(e.target.value))
                    setReporte(null)
                  }}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 shadow-2xs focus:ring-2 focus:ring-itd-navy focus:outline-hidden"
                >
                  {ANIOS.map((a) => (
                    <option key={a} value={a}>{a}</option>
                  ))}
                </select>
              </div>
            )}

            {tipoPeriodo === 'trimestre' && (
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Periodo oficial</label>
                <select
                  value={Math.min(trimestre || 1, 3)}
                  onChange={(e) => {
                    setTrimestre(Number(e.target.value))
                    setReporte(null)
                  }}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 shadow-2xs focus:ring-2 focus:ring-itd-navy focus:outline-hidden"
                >
                  <option value={1}>Periodo 1: Enero (incl. extemp. Sep - Dic año previo)</option>
                  <option value={2}>Periodo 2: Junio (incl. extemp. Feb - May)</option>
                  <option value={3}>Periodo 3: Agosto (Jul - Ago)</option>
                </select>
              </div>
            )}

            {tipoPeriodo === 'acumulado' && (
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Corte Acumulado</label>
                <select
                  value={Math.min(trimestre || 3, 3)}
                  onChange={(e) => {
                    setTrimestre(Number(e.target.value))
                    setReporte(null)
                  }}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 shadow-2xs focus:ring-2 focus:ring-itd-navy focus:outline-hidden"
                >
                  <option value={1}>Acumulado a Periodo Enero</option>
                  <option value={2}>Acumulado a Periodo Junio (Enero + Junio)</option>
                  <option value={3}>Acumulado Anual (Enero, Junio y Agosto)</option>
                </select>
              </div>
            )}

            <button
              type="button"
              onClick={() => generar()}
              disabled={cargando || !tipoPeriodo}
              className="rounded-lg bg-itd-navy text-white px-5 py-2 text-sm font-semibold hover:bg-itd-navyDark transition-colors disabled:opacity-40 cursor-pointer shadow-xs flex items-center gap-1.5"
            >
              {cargando ? (
                <>
                  <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin"></span>
                  <span>Generando…</span>
                </>
              ) : (
                <>
                  <span>⚡</span>
                  <span>Generar reporte</span>
                </>
              )}
            </button>
          </div>

          {!reporte && !cargando && (
            <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/50 p-10 text-center space-y-2">
              <p className="text-sm font-semibold text-slate-700">
                Selecciona el tipo de periodo y presiona <strong>Generar reporte</strong>
              </p>
              <p className="text-xs text-slate-500">
                No se cargan datos automáticamente para evitar mostrar cifras de otro periodo antes de elegir tus filtros.
                También puedes cambiar a <strong>Base de Inscritos (Excel / CSV / PDF)</strong> arriba a la derecha.
              </p>
            </div>
          )}

          {reporte && (
            <div className="space-y-5">
              {/* Métricas Resumen */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
                  <p className="text-2xl font-bold text-itd-navy">{reporte.totalInscripciones}</p>
                  <p className="text-xs font-medium text-slate-500 mt-0.5">Total inscripciones</p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
                  <p className="text-2xl font-bold text-green-700">{reporte.docentesUnicos}</p>
                  <p className="text-xs font-medium text-slate-500 mt-0.5">Docentes únicos</p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
                  <p className="text-2xl font-bold text-amber-600">{reporte.porcentajeParticipacion}%</p>
                  <p className="text-xs font-medium text-slate-500 mt-0.5">Cobertura de plantilla</p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
                  <p className="text-2xl font-bold text-itd-guinda">{reporte.sinParticipar?.total || 0}</p>
                  <p className="text-xs font-medium text-slate-500 mt-0.5">
                    Sin participar (H:{reporte.sinParticipar?.porGenero?.Hombre || 0} M:{reporte.sinParticipar?.porGenero?.Mujer || 0})
                  </p>
                </div>
              </div>

              {/* Barra de Acciones y Pestañas */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    onClick={descargarOficioWord}
                    className="rounded-lg bg-blue-700 hover:bg-blue-800 text-white px-3.5 py-2 text-xs font-semibold shadow-xs flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <span>📝</span> Oficio (.DOC Word)
                  </button>
                  <button
                    onClick={descargarOficioPDF}
                    className="rounded-lg bg-itd-guinda hover:bg-itd-guinda/90 text-white px-3.5 py-2 text-xs font-bold shadow-xs flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <span>📜</span> Descargar Oficio (PDF)
                  </button>
                  <button
                    onClick={exportarExcel}
                    className="rounded-lg bg-green-700 hover:bg-green-800 text-white px-3.5 py-2 text-xs font-semibold shadow-xs flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <span>📊</span> Excel
                  </button>
                  <button
                    onClick={exportarPDF}
                    className="rounded-lg bg-slate-700 hover:bg-slate-800 text-white px-3.5 py-2 text-xs font-semibold shadow-xs flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <span>📄</span> Reporte Detallado (PDF)
                  </button>
                  <button
                    type="button"
                    onClick={exportarGraficasPDF}
                    disabled={generandoGraficasPDF}
                    className="rounded-lg bg-itd-navy hover:bg-itd-navy/90 text-white px-3.5 py-2 text-xs font-bold shadow-xs flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50"
                  >
                    <span>{generandoGraficasPDF ? '⏳' : '📈'}</span>
                    <span>{generandoGraficasPDF ? 'Generando…' : 'Evolución y Gráficas (PDF)'}</span>
                  </button>
                </div>

                <div className="flex flex-wrap rounded-lg border border-slate-200 overflow-hidden bg-slate-100 p-0.5">
                  <button
                    onClick={() => setVista('oficio')}
                    className={`px-3 py-1.5 text-xs font-bold rounded-md transition-all cursor-pointer flex items-center gap-1.5 ${
                      vista === 'oficio' ? 'bg-itd-navy text-white shadow-xs' : 'text-slate-700 hover:text-slate-900'
                    }`}
                  >
                    <span>📜</span> Oficio Oficial ITD
                  </button>
                  <button
                    onClick={() => setVista('asistencia')}
                    className={`px-3 py-1.5 text-xs font-bold rounded-md transition-all cursor-pointer flex items-center gap-1.5 ${
                      vista === 'asistencia' ? 'bg-itd-navy text-white shadow-xs' : 'text-slate-700 hover:text-slate-900'
                    }`}
                  >
                    <span>📋</span> Lista de Asistencia (por Depto)
                  </button>
                  <button
                    onClick={() => setVista('tabla')}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-all cursor-pointer ${
                      vista === 'tabla' ? 'bg-white text-itd-navy shadow-xs' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Tabla
                  </button>
                  <button
                    onClick={() => setVista('graficas')}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-all cursor-pointer ${
                      vista === 'graficas' ? 'bg-white text-itd-navy shadow-xs' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Gráficas
                  </button>
                  <button
                    onClick={() => setVista('participantes')}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-all cursor-pointer ${
                      vista === 'participantes' ? 'bg-white text-itd-navy shadow-xs' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Participantes
                  </button>
                </div>
              </div>

              {/* VISTAS */}
              {vista === 'oficio' ? (
                <div className="space-y-6 animate-fade-in">
                  <div className="bg-slate-50 p-5 rounded-2xl border border-slate-200 shadow-2xs space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-3">
                      <div>
                        <h3 className="text-sm font-bold text-itd-navy flex items-center gap-2">
                          <span>⚙️</span> Parámetros del Oficio Institucional (Personalización en tiempo real)
                        </h3>
                        <p className="text-xs text-slate-500 mt-0.5">
                          Personaliza número de oficio, fecha en encabezado, nombre de la jefa/jefe y firmante.
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          onClick={descargarOficioWord}
                          className="rounded-lg bg-blue-700 hover:bg-blue-800 text-white px-3.5 py-1.5 text-xs font-bold shadow-xs flex items-center gap-1.5 cursor-pointer transition-all"
                        >
                          <span>📝</span> Descargar .DOC (Word)
                        </button>
                        <button
                          onClick={descargarOficioPDF}
                          className="rounded-lg bg-itd-guinda hover:bg-itd-guinda/90 text-white px-3.5 py-1.5 text-xs font-bold shadow-xs flex items-center gap-1.5 cursor-pointer transition-all"
                        >
                          <span>📄</span> Descargar PDF Oficial
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          Número de Oficio (Oficio No. XXX/{anio})
                        </label>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-semibold text-slate-500 bg-white border border-slate-300 px-2.5 py-2 rounded-lg">Oficio No.</span>
                          <input
                            type="text"
                            value={numOficio}
                            onChange={(e) => setNumOficio(e.target.value)}
                            placeholder="Ej. 416"
                            className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-itd-navy focus:ring-2 focus:ring-itd-navy focus:outline-hidden"
                          />
                          <span className="text-xs font-bold text-slate-600">/{anio}</span>
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          Fecha en Encabezado Superior Derecho
                        </label>
                        <input
                          type="text"
                          value={fechaOficio}
                          onChange={(e) => setFechaOficio(e.target.value)}
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 focus:ring-2 focus:ring-itd-navy focus:outline-hidden"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          Cálculo de Indicadores
                        </label>
                        <select
                          value={modoConteo}
                          onChange={(e) => setModoConteo(e.target.value)}
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 focus:ring-2 focus:ring-itd-navy focus:outline-hidden"
                        >
                          <option value="unicos">Docentes Únicos (1 docente = 1 conteo · Recomendado)</option>
                          <option value="registros">Total de Registros / Inscripciones</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          Nombre de Jefa/Jefe de Depto. Desarrollo Académico
                        </label>
                        <input
                          type="text"
                          value={nombreJefe}
                          onChange={(e) => setNombreJefe(e.target.value)}
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-800 focus:ring-2 focus:ring-itd-navy focus:outline-hidden"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          Cargo del Destinatario
                        </label>
                        <input
                          type="text"
                          value={cargoJefe}
                          onChange={(e) => setCargoJefe(e.target.value)}
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 focus:ring-2 focus:ring-itd-navy focus:outline-hidden"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          Quien Firma (Nombre)
                        </label>
                        <input
                          type="text"
                          value={nombreFirma}
                          onChange={(e) => setNombreFirma(e.target.value)}
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-800 focus:ring-2 focus:ring-itd-navy focus:outline-hidden"
                        />
                      </div>

                      <div className="sm:col-span-2 lg:col-span-1">
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          Cargo de Quien Firma
                        </label>
                        <input
                          type="text"
                          value={cargoFirma}
                          onChange={(e) => setCargoFirma(e.target.value)}
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 focus:ring-2 focus:ring-itd-navy focus:outline-hidden"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Vista Previa Hoja Membretada */}
                  <div className="bg-slate-200/80 p-4 sm:p-8 rounded-2xl flex justify-center overflow-x-auto shadow-inner">
                    <div className="bg-white text-slate-900 shadow-2xl border border-slate-300 w-full max-w-[760px] text-xs sm:text-sm font-sans relative overflow-hidden flex flex-col justify-between min-h-[920px]">
                      <div className="w-full bg-white select-none">
                        <img
                          src={HEADER_OFICIO_BASE64}
                          alt="Membrete Superior Oficial TecNM / ITD"
                          className="w-full h-auto block pointer-events-none"
                        />
                      </div>

                      <div className="p-8 sm:p-12 pt-5 pb-4 flex-1">
                        <div className="text-right mb-6 space-y-0.5">
                          <p className="font-bold text-slate-900 text-xs sm:text-sm">Instituto Tecnológico de Durango</p>
                          <p className="text-slate-700 text-[11px] sm:text-xs mb-1.5">Departamento de desarrollo académico</p>
                          <p className="text-slate-800 text-xs sm:text-sm">{fechaOficio}</p>
                          <p className="font-bold text-slate-900 text-xs sm:text-sm">Oficio No. {numOficio}/{anio}</p>
                        </div>

                        <div className="mb-5 space-y-0.5 font-bold text-slate-900 text-xs sm:text-sm">
                          <p className="tracking-wide">{nombreJefe.toUpperCase()}</p>
                          <p>{cargoJefe.toUpperCase()}</p>
                          <p>PRESENTE</p>
                        </div>

                        <p className="text-justify text-slate-800 text-xs sm:text-sm mb-4 leading-relaxed">
                          Sirva la presente para informarle que durante {periodoTextoOficio()}, el programa de Formación y Actualización Docente presenta los siguientes resultados:
                        </p>

                        <div className="border border-slate-300 rounded-xs overflow-hidden mb-4 shadow-2xs">
                          <table className="w-full text-xs border-collapse">
                            <thead>
                              <tr className="bg-slate-100/90 text-slate-800 border-b border-slate-300 font-bold">
                                <th className="text-left py-2 px-3">Indicador / Concepto</th>
                                <th className="text-right py-2 px-3 w-36">Valor / Cantidad</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200">
                              {obtenerFilasIndicadores(
                                modoConteo === 'unicos'
                                  ? (reporte.indicadoresOficio || {})
                                  : (reporte.indicadoresRegistros || {})
                              ).map((row, i) => (
                                <tr key={i} className={i % 2 === 1 ? 'bg-slate-50/50' : 'bg-white'}>
                                  <td className="py-1.5 px-3 text-slate-800">{row.concepto}</td>
                                  <td className="py-1.5 px-3 text-right font-bold text-slate-900">{row.valor}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>

                        <p className="text-justify text-slate-800 text-xs sm:text-sm mb-8 leading-relaxed">
                          Los indicadores muestran una participación en las actividades de actualización docente, alcanzando una cobertura del{' '}
                          <strong className="text-slate-900 font-bold">
                            {(modoConteo === 'unicos'
                              ? reporte.indicadoresOficio?.coberturaPorcentaje
                              : reporte.indicadoresRegistros?.coberturaPorcentaje) || reporte.porcentajeParticipacion}%
                          </strong>
                          .
                        </p>

                        <div className="space-y-0.5 mb-8 text-xs sm:text-sm">
                          <p className="font-bold tracking-widest text-slate-900">A T E N T A M E N T E</p>
                          <p className="italic text-slate-700 text-[11px]">Excelencia en Educación Tecnológica®</p>
                          <p className="italic text-slate-700 text-[11px] mb-8">La Técnica al Servicio de la Patria</p>

                          <div className="pt-8">
                            <p className="font-bold text-slate-900">{nombreFirma}</p>
                            <p className="font-bold text-slate-700 text-[11px]">{cargoFirma}</p>
                          </div>
                        </div>

                        <p className="text-[11px] text-slate-500 mb-6">c.c.p Archivo</p>
                      </div>

                      <div className="w-full mt-auto bg-white select-none">
                        <img
                          src={FOOTER_OFICIO_BASE64}
                          alt="Pie de Página Oficial ITD"
                          className="w-full h-auto block pointer-events-none"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              ) : vista === 'asistencia' ? (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-end gap-3 bg-slate-50/70 p-3.5 rounded-xl border border-slate-200">
                    <div>
                      <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">
                        Departamento ({departamentosCatalogo.length})
                      </label>
                      <select
                        value={filtroDepartamento}
                        onChange={(e) => setFiltroDepartamento(e.target.value)}
                        className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-800 max-w-xs"
                      >
                        <option value="">Todos los departamentos ({departamentosCatalogo.length})</option>
                        {departamentosCatalogo.map((deptoNombre) => (
                          <option key={deptoNombre} value={deptoNombre}>{deptoNombre}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">
                        Buscar docente / curso / folio
                      </label>
                      <input
                        type="text"
                        value={busquedaNombre}
                        onChange={(e) => setBusquedaNombre(e.target.value)}
                        placeholder="Nombre, curso, clave o folio…"
                        className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-800"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">
                        Estatus asistencia
                      </label>
                      <select
                        value={filtroEstatusAsistencia}
                        onChange={(e) => setFiltroEstatusAsistencia(e.target.value)}
                        className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-800"
                      >
                        <option value="">Todas las asistencias</option>
                        <option value="Aprobada">Aprobada</option>
                        <option value="En proceso">En proceso</option>
                      </select>
                    </div>
                    <button
                      onClick={() => exportarParticipantesExcel(true)}
                      className="rounded-lg bg-green-700 hover:bg-green-800 text-white px-3 py-1.5 text-xs font-semibold shadow-xs cursor-pointer"
                    >
                      📊 Descargar Excel
                    </button>
                    <button
                      onClick={() => exportarParticipantesPDF(true)}
                      className="rounded-lg bg-itd-guinda hover:bg-itd-guinda/90 text-white px-3 py-1.5 text-xs font-semibold shadow-xs cursor-pointer"
                    >
                      📕 Descargar PDF
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-slate-600">{tituloPeriodo()}</p>
                    <span className="text-xs font-bold text-itd-navy bg-blue-50 border border-blue-200 px-3 py-1 rounded-lg">
                      {participantesFiltrados(reporte, true).length} docente(s) encontrado(s)
                    </span>
                  </div>

                  <div className="overflow-x-auto max-h-[500px] overflow-y-auto rounded-xl border border-slate-200">
                    <table className="w-full text-xs border-collapse">
                      <thead className="sticky top-0 bg-itd-navy text-white">
                        <tr>
                          <th className="text-left py-2.5 px-3">Docente</th>
                          <th className="text-left py-2.5 px-3">Curso</th>
                          <th className="text-left py-2.5 px-3">Departamento</th>
                          <th className="text-left py-2.5 px-3">Clave / Folio del Curso</th>
                          <th className="text-left py-2.5 px-3">Folio Personal</th>
                          <th className="text-left py-2.5 px-3">Asistencia</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {participantesFiltrados(reporte, true).map((p, i) => (
                          <tr key={i} className="hover:bg-slate-50/70">
                            <td className="py-2 px-3 font-semibold text-slate-800">{p.nombre}</td>
                            <td className="py-2 px-3 text-slate-700">{p.curso}</td>
                            <td className="py-2 px-3 text-slate-600">{p.departamentoCanon || p.departamento}</td>
                            <td className="py-2 px-3 font-mono text-slate-600 whitespace-nowrap">{p.folioCurso}</td>
                            <td className="py-2 px-3 font-mono text-slate-600 whitespace-nowrap">{p.folioPersonal || p.folio}</td>
                            <td className="py-2 px-3">
                              <span
                                className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                                  p.asistencia === 'Aprobada'
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : 'bg-amber-100 text-amber-800'
                                }`}
                              >
                                {p.asistencia}
                              </span>
                            </td>
                          </tr>
                        ))}
                        {participantesFiltrados(reporte, true).length === 0 && (
                          <tr>
                            <td colSpan={6} className="py-8 text-center text-slate-400">
                              No hay participantes registrados para este filtro.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : vista === 'tabla' ? (
                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="w-full text-xs border-collapse">
                    <tbody>
                      {filasPlanas(reporte).map(([label, valor], i) => (
                        <tr key={i} className={label ? 'border-b border-slate-100 hover:bg-slate-50/70' : 'h-3 bg-slate-50/40'}>
                          <td className="py-2 px-4 text-slate-700 font-medium">{label}</td>
                          <td className="py-2 px-4 font-bold text-slate-900 text-right">{valor}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : vista === 'graficas' ? (
                <ReportesGraficas reporte={reporte} anioSeleccionado={anio} tipoPeriodo={tipoPeriodo} />
              ) : (
                /* VISTA PARTICIPANTES */
                <div className="space-y-3">
                  <div className="flex flex-wrap items-end gap-3 bg-slate-50/70 p-3.5 rounded-xl border border-slate-200">
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">Departamento</label>
                      <select
                        value={filtroDepartamento}
                        onChange={(e) => setFiltroDepartamento(e.target.value)}
                        className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-800"
                      >
                        <option value="">Todos los departamentos ({departamentosCatalogo.length})</option>
                        {departamentosCatalogo.map((deptoNombre) => (
                          <option key={deptoNombre} value={deptoNombre}>{deptoNombre}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">Buscar por nombre</label>
                      <input
                        type="text"
                        value={busquedaNombre}
                        onChange={(e) => setBusquedaNombre(e.target.value)}
                        placeholder="Nombre del docente…"
                        className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-800"
                      />
                    </div>
                    <button
                      onClick={() => exportarParticipantesExcel(false)}
                      className="rounded-lg bg-green-700 hover:bg-green-800 text-white px-3 py-1.5 text-xs font-semibold shadow-xs cursor-pointer"
                    >
                      ⬇ Excel
                    </button>
                    <button
                      onClick={() => exportarParticipantesPDF(false)}
                      className="rounded-lg bg-itd-guinda hover:bg-itd-guinda/90 text-white px-3 py-1.5 text-xs font-semibold shadow-xs cursor-pointer"
                    >
                      ⬇ PDF
                    </button>
                    <p className="text-xs text-slate-500 ml-auto">
                      {participantesFiltrados(reporte).length} de {reporte.detalleParticipantes.length} participantes
                    </p>
                  </div>

                  <div className="overflow-x-auto max-h-[500px] overflow-y-auto rounded-xl border border-slate-200">
                    <table className="w-full text-xs border-collapse">
                      <thead className="sticky top-0 bg-slate-100 text-slate-700 border-b border-slate-200">
                        <tr>
                          <th className="text-left py-2 px-3">Folio</th>
                          <th className="text-left py-2 px-3">Nombre</th>
                          {!filtroDepartamento && <th className="text-left py-2 px-3">Departamento</th>}
                          <th className="text-left py-2 px-3">Curso</th>
                          <th className="text-left py-2 px-3">Departamento Oferente</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {participantesFiltrados(reporte).map((p, i) => (
                          <tr key={i} className="hover:bg-slate-50/70">
                            <td className="py-2 px-3 font-mono text-slate-600 whitespace-nowrap">{p.folio}</td>
                            <td className="py-2 px-3 font-semibold text-slate-800">{p.nombre}</td>
                            {!filtroDepartamento && <td className="py-2 px-3 text-slate-600">{p.departamentoCanon || p.departamento}</td>}
                            <td className="py-2 px-3 text-slate-700">{p.curso}</td>
                            <td className="py-2 px-3 text-slate-500">{p.departamentoOferente}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Bitácora de Oficios Oficiales */}
          <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 mb-3 border-b border-slate-100">
              <div>
                <h4 className="font-bold text-xs text-itd-navy uppercase tracking-wider flex items-center gap-1.5">
                  <span>📋</span> Bitácora de Oficios Oficiales Emitidos
                </h4>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Registro de oficios generados para archivo institucional y constancia. Los botones PDF y Word de cada fila regeneran el oficio de ese periodo con los datos actuales.
                </p>
              </div>
              <div className="flex items-center gap-2 self-start sm:self-auto">
                {historialReportes.length > 0 && (
                  <button
                    type="button"
                    onClick={vaciarBitacora}
                    className="px-2.5 py-1 text-xs font-semibold rounded bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 flex items-center gap-1 cursor-pointer"
                  >
                    <span>🗑</span> Vaciar bitácora
                  </button>
                )}
                <button
                  type="button"
                  onClick={cargarHistorialSupabase}
                  className="px-2.5 py-1 text-xs font-semibold rounded bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center gap-1 cursor-pointer"
                >
                  <span>🔄</span> Sincronizar
                </button>
              </div>
            </div>

            {historialReportes.length === 0 ? (
              <div className="text-center py-6 text-slate-400 bg-slate-50/50 rounded-lg border border-dashed border-slate-200">
                <p className="text-xs">No hay oficios registrados en la bitácora todavía.</p>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Al presionar &quot;Descargar .DOC (Word)&quot; o &quot;Descargar PDF Oficial&quot;, el oficio se registrará aquí automáticamente.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
                    <tr>
                      <th className="p-2">Folio Oficio</th>
                      <th className="p-2">Periodo</th>
                      <th className="p-2 text-center">Registros</th>
                      <th className="p-2">Fecha Emisión</th>
                      <th className="p-2">Elaboró</th>
                      <th className="p-2 text-right">Descargar</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {historialReportes.map((item, idx) => (
                      <tr key={item.id || item.folio || idx} className="hover:bg-slate-50/80">
                        <td className="p-2 font-bold text-itd-navy flex items-center gap-1.5">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 inline-block"></span>
                          {item.folio}
                        </td>
                        <td className="p-2 text-slate-700">{item.periodo}</td>
                        <td className="p-2 text-center font-bold">{item.total_inscripciones || item.totalInscripciones || '—'}</td>
                        <td className="p-2 text-slate-500">
                          {formatearFechaSegura(item.created_at || item.fecha)}
                        </td>
                        <td className="p-2 text-slate-600 truncate max-w-[150px]">{item.elaboro || nombreFirma}</td>
                        <td className="p-2 text-right space-x-1.5">
                          <button
                            type="button"
                            onClick={() => regenerarOficioDeRegistro(item, 'pdf', `${item.id || item.folio || idx}-${idx}-pdf`)}
                            disabled={Boolean(regenerando)}
                            className="text-itd-guinda font-bold hover:underline text-[11px] cursor-pointer disabled:opacity-40 disabled:cursor-wait"
                          >
                            {regenerando === `${item.id || item.folio || idx}-${idx}-pdf` ? '…' : 'PDF'}
                          </button>
                          <span className="text-slate-300">·</span>
                          <button
                            type="button"
                            onClick={() => regenerarOficioDeRegistro(item, 'word', `${item.id || item.folio || idx}-${idx}-word`)}
                            disabled={Boolean(regenerando)}
                            className="text-blue-700 font-bold hover:underline text-[11px] cursor-pointer disabled:opacity-40 disabled:cursor-wait"
                          >
                            {regenerando === `${item.id || item.folio || idx}-${idx}-word` ? '…' : 'Word'}
                          </button>
                          <span className="text-slate-300">·</span>
                          <button
                            type="button"
                            onClick={() => eliminarRegistroBitacora(item)}
                            className="text-red-600 font-bold hover:underline text-[11px] cursor-pointer"
                          >
                            Eliminar
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  )
}