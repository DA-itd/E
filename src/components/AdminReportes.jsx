import { useState, useEffect, useMemo } from 'react'
import {
  calcularReporte,
  calcularHistoricoMultianual,
  obtenerPadronInscritos,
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
  exportarPDFGraficasPeriodo,
  generarCanvasEvolucionAcumulado,
  generarCanvasBarrasDobles,
} from '../lib/reportesGraficasPDF'

const ANIO_ACTUAL = new Date().getFullYear()
const ANIOS = Array.from({ length: 6 }, (_, i) => ANIO_ACTUAL - i)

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
  const [tipoPeriodo, setTipoPeriodo] = useState('actual') // 'actual' | 'trimestre' | 'anio' | 'acumulado'
  const [anio, setAnio] = useState(ANIO_ACTUAL)
  const [trimestre, setTrimestre] = useState(4)
  const [cargando, setCargando] = useState(false)
  const [reporte, setReporte] = useState(null)
  const [errorMsg, setErrorMsg] = useState('')
  const [mensajeExito, setMensajeExito] = useState('')
  const [generandoGraficasPDF, setGenerandoGraficasPDF] = useState(false)

  // Configuración personalizada para el Oficio Oficial Institucional (editable)
  const [numOficio, setNumOficio] = useState('416')
  const [fechaOficio, setFechaOficio] = useState(() => {
    return `Durango, Dgo., ${new Date().toLocaleDateString('es-MX', { day: 'numeric', month: 'long', year: 'numeric' })}`
  })
  const [nombreJefe, setNombreJefe] = useState('M.C. MÓNICA ROSALES PÉREZ')
  const [cargoJefe, setCargoJefe] = useState('JEFA DEL DEPTO. DESARROLLO ACADÉMICO')
  const [nombreFirma, setNombreFirma] = useState('M.C. Alejandro Calderón Rentería')
  const [cargoFirma, setCargoFirma] = useState('Coordinador de Actualización Docente')
  const [modoConteo, setModoConteo] = useState('unicos') // 'unicos' (solo docentes únicos) | 'registros'

  // Historial y registro de reportes ejecutivos generados (para persistencia en Vercel/Supabase)
  const [historialReportes, setHistorialReportes] = useState(() => {
    try {
      const guardado = localStorage.getItem('itd_historial_reportes_tecnm')
      return guardado ? JSON.parse(guardado) : []
    } catch {
      return []
    }
  })

  const [regenerando, setRegenerando] = useState('') // clave de la fila/formato en proceso

  // Pestaña actual y filtros para la lista de asistencia
  const [vista, setVista] = useState('oficio') // 'oficio' | 'asistencia' | 'inscritos' | 'tabla' | 'graficas' | 'participantes'
  const [filtroDepartamento, setFiltroDepartamento] = useState('')
  const [busquedaNombre, setBusquedaNombre] = useState('')
  const [filtroEstatusAsistencia, setFiltroEstatusAsistencia] = useState('')

  // Estados y filtros para la descarga de Padrón de Inscritos (Excel, CSV y PDF)
  const [padronAnio, setPadronAnio] = useState(String(ANIO_ACTUAL))
  const [padronPeriodo, setPadronPeriodo] = useState('todos') // 'todos' | '1' | '2' | '3' | '4'
  const [padronDepto, setPadronDepto] = useState('')
  const [padronEstado, setPadronEstado] = useState('todos') // 'todos' | 'activo' | 'cancelado'
  const [padronBusqueda, setPadronBusqueda] = useState('')
  const [padronInscritos, setPadronInscritos] = useState([])
  const [cargandoPadron, setCargandoPadron] = useState(false)

  useEffect(() => {
    cargarHistorialSupabase()
    // Generar reporte inicial al cargar
    generar()
  }, [])

  useEffect(() => {
    if (vista === 'inscritos') {
      cargarPadronInscritos()
    }
  }, [vista, padronAnio, padronPeriodo])

  async function cargarPadronInscritos() {
    setCargandoPadron(true)
    setErrorMsg('')
    try {
      const lista = await obtenerPadronInscritos({
        anio: padronAnio,
        periodo: padronPeriodo,
        incluirCancelados: true,
      })
      setPadronInscritos(lista)
    } catch (err) {
      console.error(err)
      setErrorMsg('No se pudo cargar el padrón de inscritos: ' + err.message)
    } finally {
      setCargandoPadron(false)
    }
  }

  const deptosPadron = useMemo(() => {
    const s = new Set(padronInscritos.map((r) => r.Departamento).filter(Boolean))
    return Array.from(s).sort((a, b) => a.localeCompare(b, 'es'))
  }, [padronInscritos])

  const padronFiltrado = useMemo(() => {
    const q = padronBusqueda.trim().toLowerCase()
    return padronInscritos.filter((r) => {
      if (padronDepto && r.Departamento !== padronDepto) return false
      if (padronEstado !== 'todos' && String(r.Estado).toLowerCase() !== padronEstado) return false
      if (q) {
        const coincide =
          (r.NombreCompleto || '').toLowerCase().includes(q) ||
          (r.Curp || '').toLowerCase().includes(q) ||
          (r.Email || '').toLowerCase().includes(q) ||
          (r['Folio personal'] || '').toLowerCase().includes(q) ||
          (r.Curso || '').toLowerCase().includes(q) ||
          String(r.Id_Curso || '').toLowerCase().includes(q)
        if (!coincide) return false
      }
      return true
    })
  }, [padronInscritos, padronDepto, padronEstado, padronBusqueda])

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

  // Reconstruye el periodo a calcular a partir del texto/año/trimestre guardados en la bitácora
  function periodoDesdeRegistro(item) {
    const texto = String(item.periodo || '').toLowerCase()
    const a = Number(item.anio) || Number((texto.match(/(20\d{2})/) || [])[1]) || anio
    const t = Number(item.trimestre) || Number((texto.match(/(\d)\s*°?\s*trimestre/) || [])[1]) || 4

    if (/año\s+completo|acumulado\s+anual/.test(texto)) return { tipo: 'anio', anio: a }
    if (/anual\s+acumulado/.test(texto)) return { tipo: 'acumulado_trimestre', anio: a, trimestre: 4 }
    if (/acumulado\s+al/.test(texto)) return { tipo: 'acumulado_trimestre', anio: a, trimestre: t }
    if (/periodo\s+actual/.test(texto)) return { tipo: 'actual', anio: a }
    if (/trimestre/.test(texto)) return { tipo: 'trimestre', anio: a, trimestre: t }
    return null
  }

  // Texto "durante el ___" del oficio, según el periodo reconstruido
  function textoOficioDesdePeriodo(per, datos) {
    if (per.tipo === 'anio') return `Año Completo ${per.anio}`
    if (per.tipo === 'acumulado_trimestre') {
      return per.trimestre >= 4
        ? `Periodo Anual Acumulado ${per.anio}`
        : `Periodo Acumulado al ${per.trimestre}° Trimestre ${per.anio}`
    }
    const t = per.trimestre || datos?.trimestre || 4
    return `${t}° Trimestre ${per.anio}`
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
    setCargando(true)
    setErrorMsg('')
    try {
      const esOverrideValido =
        periodoOverride &&
        typeof periodoOverride === 'object' &&
        typeof periodoOverride.tipo === 'string'

      const periodo = esOverrideValido
        ? periodoOverride
        : tipoPeriodo === 'anio'
        ? { tipo: 'anio', anio }
        : tipoPeriodo === 'acumulado' || tipoPeriodo === 'acumulado_trimestre'
        ? { tipo: 'acumulado_trimestre', anio, trimestre: trimestre || 4 }
        : tipoPeriodo === 'actual'
        ? { tipo: 'actual', anio }
        : { tipo: 'trimestre', anio, trimestre: trimestre || 4 }

      const datos = await calcularReporte(periodo)
      setReporte(datos)
      if (datos.trimestre && !periodoOverride) {
        setTrimestre(datos.trimestre)
      }
    } catch (err) {
      console.error(err)
      setErrorMsg('No se pudo generar el reporte: ' + err.message)
    }
    setCargando(false)
  }

  const NOMBRES_TRIMESTRE = { 1: 'Enero', 2: 'Junio', 3: 'Agosto', 4: 'Octubre - Diciembre' }

  function tituloPeriodo() {
    const t = reporte?.trimestre || trimestre || 4
    const esAcum = tipoPeriodo === 'anio' || tipoPeriodo === 'acumulado' || tipoPeriodo === 'acumulado_trimestre' || Boolean(reporte?.esAcumulado)
    if (tipoPeriodo === 'anio') return `Reporte Acumulado Anual ${anio}`
    if (esAcum) {
      return t >= 4
        ? `Reporte Acumulado Anual ${anio} (1°T al 4°T)`
        : `Reporte Acumulado al ${t}° Trimestre ${anio} (1°T al ${t}°T)`
    }
    if (tipoPeriodo === 'actual') return `Periodo actual (${NOMBRES_TRIMESTRE[t] || '4°T'} ${anio})`
    return `Trimestre ${t} (${NOMBRES_TRIMESTRE[t] || 'Actual'}) ${anio}`
  }

  function periodoTextoOficio() {
    const t = reporte?.trimestre || trimestre || 4
    if (tipoPeriodo === 'anio') return `el Año Completo ${anio}`
    if (tipoPeriodo === 'acumulado' || Boolean(reporte?.esAcumulado)) {
      return t >= 4 ? `el Periodo Anual Acumulado ${anio}` : `el Periodo Acumulado al ${t}° Trimestre ${anio}`
    }
    return `el ${t}° Trimestre ${anio}`
  }

  // Departamentos disponibles para selector
  const departamentosDisponibles = useMemo(() => {
    if (!reporte?.detalleParticipantes) return []
    const setDeptos = new Set(
      reporte.detalleParticipantes.map((p) => p.departamento).filter(Boolean)
    )
    return Array.from(setDeptos).sort((a, b) => a.localeCompare(b, 'es'))
  }, [reporte])

  // Filtrado de lista de asistencia (por departamento, nombre/curso y estatus)
  const listaAsistenciaFiltrada = useMemo(() => {
    if (!reporte?.detalleParticipantes) return []
    const q = busquedaNombre.trim().toLowerCase()
    return reporte.detalleParticipantes.filter((p) => {
      const coincideDepto = !filtroDepartamento || p.departamento === filtroDepartamento
      const coincideTexto =
        !q ||
        (p.nombre && p.nombre.toLowerCase().includes(q)) ||
        (p.curso && p.curso.toLowerCase().includes(q)) ||
        (p.folioCurso && p.folioCurso.toLowerCase().includes(q)) ||
        (p.folioPersonal && p.folioPersonal.toLowerCase().includes(q)) ||
        (p.folio && String(p.folio).toLowerCase().includes(q))
      const coincideAsistencia =
        !filtroEstatusAsistencia ||
        (filtroEstatusAsistencia === 'aprobada' && (p.asistencia === 'Aprobada' || p.asistencia === 'Acreditado')) ||
        (filtroEstatusAsistencia === 'pendiente' && p.asistencia !== 'Aprobada' && p.asistencia !== 'Acreditado')
      return coincideDepto && coincideTexto && coincideAsistencia
    })
  }, [reporte, filtroDepartamento, busquedaNombre, filtroEstatusAsistencia])

  // ============================================================
  // EXPORTACIÓN EXCEL: LISTA DE ASISTENCIA POR DEPARTAMENTO
  // ============================================================
  function exportarListaAsistenciaExcel() {
    if (!reporte) return
    const lista = listaAsistenciaFiltrada
    const tituloDepto = filtroDepartamento || 'Todos los departamentos'
    const periodoTxt = `${tituloPeriodo()} (${reporte.rango.inicio} a ${reporte.rango.fin})`

    const ws = XLSX.utils.aoa_to_sheet([
      ['INSTITUTO TECNOLÓGICO DE DURANGO'],
      ['DEPARTAMENTO DE DESARROLLO ACADÉMICO · COORDINACIÓN DE ACTUALIZACIÓN DOCENTE'],
      ['LISTA DE ASISTENCIA POR DEPARTAMENTO'],
      [],
      [`Departamento: ${tituloDepto}`],
      [`Periodo: ${periodoTxt}`],
      [`Fecha de emisión: ${new Date().toLocaleDateString('es-MX')}`],
      [`Total de registros: ${lista.length}`],
      [],
      ['No.', 'Nombre del Docente', 'Curso', 'Departamento', 'Clave / Folio del Curso', 'Folio Personal', 'Asistencia'],
      ...lista.map((p, idx) => [
        idx + 1,
        p.nombre,
        p.curso,
        p.departamento,
        p.folioCurso || p.folio || 'S/F',
        p.folioPersonal || p.folio || 'S/F',
        p.asistencia || 'Aprobada',
      ]),
    ])

    ws['!cols'] = [
      { wch: 6 },
      { wch: 36 },
      { wch: 48 },
      { wch: 38 },
      { wch: 24 },
      { wch: 22 },
      { wch: 16 },
    ]

    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, 'Lista Asistencia')

    const sufijoDepto = filtroDepartamento
      ? `_${filtroDepartamento.replace(/[^a-zA-Z0-9]/g, '_').substring(0, 25)}`
      : '_Todos'
    const sufijoPeriodo = tipoPeriodo === 'anio' ? `_${anio}` : `_${reporte.rango.inicio}_${reporte.rango.fin}`
    XLSX.writeFile(wb, `Lista_Asistencia${sufijoDepto}${sufijoPeriodo}.xlsx`)
  }

  // ============================================================
  // EXPORTACIÓN PDF: LISTA DE ASISTENCIA POR DEPARTAMENTO
  // ============================================================
  async function exportarListaAsistenciaPDF() {
    if (!reporte) return
    const lista = listaAsistenciaFiltrada
    const tituloDepto = filtroDepartamento || 'Todos los departamentos'
    const periodoTxt = `${tituloPeriodo()} (${reporte.rango.inicio} a ${reporte.rango.fin})`

    const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'letter' })

    const startY = await dibujarEncabezadoPDF(doc, 'LISTA DE ASISTENCIA POR DEPARTAMENTO', [
      `Departamento: ${tituloDepto}`,
      `Periodo: ${periodoTxt} · Total de registros: ${lista.length}`,
    ])

    autoTable(doc, {
      startY,
      head: [['#', 'Nombre del Docente', 'Curso', 'Departamento', 'Clave / Folio Curso', 'Folio Personal', 'Asistencia']],
      body: lista.map((p, idx) => [
        idx + 1,
        p.nombre,
        p.curso,
        p.departamento,
        p.folioCurso || p.folio || 'S/F',
        p.folioPersonal || p.folio || 'S/F',
        p.asistencia || 'Aprobada',
      ]),
      styles: { fontSize: 7.5, cellPadding: 2, textColor: [30, 41, 59] },
      headStyles: { fillColor: [27, 57, 106], textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 7.5 },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      columnStyles: {
        0: { cellWidth: 8, halign: 'center' },
        1: { cellWidth: 50 },
        2: { cellWidth: 68 },
        3: { cellWidth: 52 },
        4: { cellWidth: 32 },
        5: { cellWidth: 26 },
        6: { cellWidth: 20, halign: 'center' },
      },
      didParseCell: function (data) {
        if (data.section === 'body' && data.column.index === 6) {
          if (data.cell.raw === 'Aprobada' || data.cell.raw === 'Acreditado') {
            data.cell.styles.textColor = [22, 101, 52]
            data.cell.styles.fontStyle = 'bold'
          } else {
            data.cell.styles.textColor = [194, 65, 12]
          }
        }
      },
    })

    const sufijoDepto = filtroDepartamento
      ? `_${filtroDepartamento.replace(/[^a-zA-Z0-9]/g, '_').substring(0, 25)}`
      : '_Todos'
    const sufijoPeriodo = tipoPeriodo === 'anio' ? `_${anio}` : `_${reporte.rango.inicio}_${reporte.rango.fin}`
    doc.save(`Lista_Asistencia${sufijoDepto}${sufijoPeriodo}.pdf`)
  }

  // ============================================================
  // EXPORTACIÓN EXCEL / CSV / PDF: PADRÓN DE PERSONAL INSCRITO
  // ============================================================
  function sufijoArchivoPadron() {
    const a = padronAnio === 'todos' ? 'TodosAnios' : padronAnio
    const p = padronPeriodo === 'todos' ? 'TodosPeriodos' : `T${padronPeriodo}`
    const d = padronDepto
      ? `_${padronDepto.replace(/[^a-zA-Z0-9]/g, '_').slice(0, 25)}`
      : '_TodosDeptos'
    return `${a}_${p}${d}`
  }

  function exportarPadronExcel() {
    if (padronFiltrado.length === 0) return
    const filasLimpias = padronFiltrado.map((row) => {
      const obj = {}
      for (const col of CAMPOS_PADRON_INSCRITOS) obj[col] = row[col] ?? ''
      return obj
    })
    const ws = XLSX.utils.json_to_sheet(filasLimpias, { header: CAMPOS_PADRON_INSCRITOS })
    ws['!cols'] = [
      { wch: 20 }, { wch: 20 }, { wch: 34 }, { wch: 20 }, { wch: 30 },
      { wch: 10 }, { wch: 36 }, { wch: 18 }, { wch: 44 }, { wch: 30 },
      { wch: 24 }, { wch: 20 }, { wch: 8 },  { wch: 14 }, { wch: 12 },
      { wch: 10 }, { wch: 15 },
    ]
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, 'Personal Inscrito')
    XLSX.writeFile(wb, `Personal_Inscrito_${sufijoArchivoPadron()}.xlsx`)
  }

  function exportarPadronCSV() {
    if (padronFiltrado.length === 0) return
    const escapar = (val) => {
      const str = String(val ?? '')
      return /[",\n\r]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str
    }
    const lineas = [
      CAMPOS_PADRON_INSCRITOS.map(escapar).join(','),
      ...padronFiltrado.map((row) =>
        CAMPOS_PADRON_INSCRITOS.map((col) => escapar(row[col])).join(',')
      ),
    ]
    const blob = new Blob(['\uFEFF' + lineas.join('\r\n')], {
      type: 'text/csv;charset=utf-8;',
    })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `Personal_Inscrito_${sufijoArchivoPadron()}.csv`
    document.body.appendChild(a)
    a.click()
    a.remove()
    URL.revokeObjectURL(url)
  }

  async function exportarPadronPDF() {
    if (padronFiltrado.length === 0) return
    const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'legal' })
    const anioMembrete = padronAnio === 'todos' ? ANIO_ACTUAL : Number(padronAnio)
    const descPeriodo =
      padronPeriodo === 'todos'
        ? 'Todos los periodos'
        : `Trimestre ${padronPeriodo} (${NOMBRES_TRIMESTRE[Number(padronPeriodo)] || ''})`
    const descDepto = padronDepto || 'Todos los departamentos'

    const startY = await dibujarEncabezadoPDF(
      doc,
      'PADRÓN DE PERSONAL INSCRITO A CURSOS DE ACTUALIZACIÓN DOCENTE',
      [
        `Año: ${padronAnio === 'todos' ? 'Todos' : padronAnio} · Periodo: ${descPeriodo} · Departamento: ${descDepto}`,
        `Total de registros: ${padronFiltrado.length} · Emisión: ${new Date().toLocaleDateString('es-MX')}`,
      ],
      anioMembrete
    )

    const optsMembrete = opcionesTablaMembrete(doc)

    autoTable(doc, {
      startY,
      ...optsMembrete,
      margin: {
        ...optsMembrete.margin,
        left: 6,
        right: 6,
      },
      head: [CAMPOS_PADRON_INSCRITOS],
      body: padronFiltrado.map((row) =>
        CAMPOS_PADRON_INSCRITOS.map((col) => String(row[col] ?? ''))
      ),
      styles: {
        fontSize: 5.2,
        cellPadding: 1.1,
        overflow: 'linebreak',
        textColor: [30, 41, 59],
      },
      headStyles: {
        fillColor: [27, 57, 106],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        fontSize: 5.2,
      },
      alternateRowStyles: { fillColor: [248, 250, 252] },
    })

    doc.save(`Personal_Inscrito_${sufijoArchivoPadron()}.pdf`)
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
      trimestre: reporte?.trimestre || trimestre || 4,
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
      trimestre: reporte?.trimestre || trimestre || 4,
      totalInscripciones: ind.totalRegistros || 0,
      totalHoras: 40,
      porcentajeAprobacion: ind.coberturaPorcentaje || 100,
      elaboro: nombreFirma,
      fecha: new Date().toISOString(),
    })
    setMensajeExito(`¡${folio} generado, registrado en bitácora y descargado en PDF oficial con éxito!`)
    setTimeout(() => setMensajeExito(''), 7000)
  }

  function participantesFiltrados(r) {
    if (!r?.detalleParticipantes) return []
    return r.detalleParticipantes.filter((p) => {
      const coincideDepto = !filtroDepartamento || p.departamento === filtroDepartamento
      const coincideNombre = !busquedaNombre || p.nombre.toLowerCase().includes(busquedaNombre.toLowerCase())
      return coincideDepto && coincideNombre
    })
  }

  function exportarParticipantesExcel() {
    if (!reporte) return
    const lista = participantesFiltrados(reporte)
    const tituloDepto = filtroDepartamento || 'Todos los departamentos'
    const ws = XLSX.utils.aoa_to_sheet([
      [`Departamento: ${tituloDepto}`],
      [`Periodo: ${tituloPeriodo()} (${reporte.rango.inicio} a ${reporte.rango.fin})`],
      [],
      ['Folio', 'Nombre', 'Curso', 'Departamento oferente'],
      ...lista.map((p) => [p.folio, p.nombre, p.curso, p.departamentoOferente]),
    ])
    ws['!cols'] = [{ wch: 22 }, { wch: 32 }, { wch: 60 }, { wch: 30 }]
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, 'Participantes')
    const sufijo = filtroDepartamento ? `_${filtroDepartamento}` : ''
    XLSX.writeFile(wb, `Participantes_${reporte.rango.inicio}_a_${reporte.rango.fin}${sufijo}.xlsx`)
  }

  async function exportarParticipantesPDF() {
    if (!reporte) return
    const lista = participantesFiltrados(reporte)
    const tituloDepto = filtroDepartamento || 'Todos los departamentos'
    const doc = crearDocumentoCarta(jsPDF)

    const startY = await dibujarEncabezadoPDF(doc, 'Listado de Participantes', [
      `Departamento: ${tituloDepto}`,
      `Periodo: ${tituloPeriodo()} (${reporte.rango.inicio} a ${reporte.rango.fin})`,
    ])

    autoTable(doc, {
      startY,
      ...opcionesTablaMembrete(doc),
      head: [['Folio', 'Nombre', 'Curso', 'Departamento oferente']],
      body: lista.map((p) => [p.folio, p.nombre, p.curso, p.departamentoOferente]),
      styles: { fontSize: 8 },
      headStyles: { fillColor: [27, 57, 106] },
    })

    const sufijo = filtroDepartamento ? `_${filtroDepartamento}` : ''
    doc.save(`Participantes_${reporte.rango.inicio}_a_${reporte.rango.fin}${sufijo}.pdf`)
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

    // Adjuntar página con visualizaciones de evolución y acumulado multianual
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
            Estadísticas consolidadas, listas de asistencia e indicadores institucionales del TecNM / ITD.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs px-2.5 py-1 rounded-full font-semibold bg-blue-50 text-itd-navy border border-blue-200">
            Ciclo Institucional {anio}
          </span>
        </div>
      </div>

      {/* Controles de Selección de Periodo */}
      <div className="flex flex-wrap items-end gap-3 bg-slate-50/70 p-4 rounded-xl border border-slate-200">
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">Tipo de Periodo</label>
          <select
            value={tipoPeriodo}
            onChange={(e) => setTipoPeriodo(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 shadow-2xs focus:ring-2 focus:ring-itd-navy focus:outline-hidden"
          >
            <option value="actual">Periodo actual (Automático)</option>
            <option value="trimestre">Por Trimestre (individual)</option>
            <option value="acumulado">Acumulado al Trimestre</option>
            <option value="anio">Acumulado Anual (Año completo)</option>
          </select>
        </div>

        {tipoPeriodo !== 'actual' && (
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Año</label>
            <select
              value={anio}
              onChange={(e) => setAnio(Number(e.target.value))}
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
            <label className="block text-xs font-semibold text-slate-600 mb-1">Trimestre específico</label>
            <select
              value={trimestre}
              onChange={(e) => setTrimestre(Number(e.target.value))}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 shadow-2xs focus:ring-2 focus:ring-itd-navy focus:outline-hidden"
            >
              <option value={1}>Trimestre 1 (Enero)</option>
              <option value={2}>Trimestre 2 (Junio)</option>
              <option value={3}>Trimestre 3 (Agosto)</option>
              <option value={4}>Trimestre 4 (Octubre - Diciembre)</option>
            </select>
          </div>
        )}

        {tipoPeriodo === 'acumulado' && (
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Corte Acumulado</label>
            <select
              value={trimestre}
              onChange={(e) => setTrimestre(Number(e.target.value))}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 shadow-2xs focus:ring-2 focus:ring-itd-navy focus:outline-hidden"
            >
              <option value={1}>Acumulado al 1° Trimestre (Enero)</option>
              <option value={2}>Acumulado al 2° Trimestre (Enero a Junio)</option>
              <option value={3}>Acumulado al 3° Trimestre (Enero a Agosto)</option>
              <option value={4}>Acumulado al 4° Trimestre / Anual (Todo el año)</option>
            </select>
          </div>
        )}

        <button
          type="button"
          onClick={() => generar()}
          disabled={cargando}
          className="rounded-lg bg-itd-navy text-white px-5 py-2 text-sm font-semibold hover:bg-itd-navyDark transition-colors disabled:opacity-50 cursor-pointer shadow-xs flex items-center gap-1.5"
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

        <button
          type="button"
          onClick={() => setVista(vista === 'inscritos' ? 'oficio' : 'inscritos')}
          className={`rounded-lg px-4 py-2 text-sm font-bold transition-colors cursor-pointer shadow-xs flex items-center gap-1.5 border ${
            vista === 'inscritos'
              ? 'bg-emerald-700 text-white border-emerald-800'
              : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border-emerald-300'
          }`}
          title="Abrir descarga directa de personal inscrito en Excel, CSV o PDF"
        >
          <span>📥</span>
          <span>{vista === 'inscritos' ? 'Volver a Reportes' : 'Descargar Base de Inscritos (Excel / CSV / PDF)'}</span>
        </button>
      </div>

      {errorMsg && (
        <div className="p-3.5 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl text-sm flex items-center gap-2">
          <span>⚠️</span>
          <span>{errorMsg}</span>
        </div>
      )}

      {mensajeExito && (
        <div className="p-3.5 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl text-sm flex items-center gap-2">
          <span>✓</span>
          <span>{mensajeExito}</span>
        </div>
      )}

      {vista === 'inscritos' && (
        <div className="space-y-4 animate-fade-in">
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Año</label>
                <select
                  value={padronAnio}
                  onChange={(e) => setPadronAnio(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800"
                >
                  <option value="todos">Todos los años</option>
                  {ANIOS.map((a) => (
                    <option key={a} value={String(a)}>{a}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Periodo</label>
                <select
                  value={padronPeriodo}
                  onChange={(e) => setPadronPeriodo(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800"
                >
                  <option value="todos">Todo el año</option>
                  <option value="1">Trimestre 1 (Enero)</option>
                  <option value="2">Trimestre 2 (Junio)</option>
                  <option value="3">Trimestre 3 (Agosto)</option>
                  <option value="4">Trimestre 4 (Oct - Dic)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Departamento</label>
                <select
                  value={padronDepto}
                  onChange={(e) => setPadronDepto(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800"
                >
                  <option value="">Todos los departamentos ({deptosPadron.length})</option>
                  {deptosPadron.map((dep) => (
                    <option key={dep} value={dep}>{dep}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Estado</label>
                <select
                  value={padronEstado}
                  onChange={(e) => setPadronEstado(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800"
                >
                  <option value="todos">Todos</option>
                  <option value="activo">Solo Activos</option>
                  <option value="cancelado">Solo Cancelados</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Buscar</label>
                <input
                  type="text"
                  value={padronBusqueda}
                  onChange={(e) => setPadronBusqueda(e.target.value)}
                  placeholder="Nombre, CURP, folio, curso…"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200">
              <span className="text-xs font-bold text-itd-navy">
                {cargandoPadron
                  ? 'Cargando inscripciones…'
                  : `${padronFiltrado.length} registro(s) encontrados`}
              </span>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={exportarPadronExcel}
                  disabled={cargandoPadron || padronFiltrado.length === 0}
                  className="rounded-lg bg-green-700 hover:bg-green-800 text-white px-3.5 py-2 text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  📊 Descargar Excel (.xlsx)
                </button>
                <button
                  type="button"
                  onClick={exportarPadronCSV}
                  disabled={cargandoPadron || padronFiltrado.length === 0}
                  className="rounded-lg bg-blue-700 hover:bg-blue-800 text-white px-3.5 py-2 text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  🧾 Descargar CSV (.csv)
                </button>
                <button
                  type="button"
                  onClick={exportarPadronPDF}
                  disabled={cargandoPadron || padronFiltrado.length === 0}
                  className="rounded-lg bg-itd-guinda hover:bg-itd-guinda/90 text-white px-3.5 py-2 text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  📄 Descargar PDF (.pdf)
                </button>
              </div>
            </div>
          </div>

          <div className="overflow-x-auto max-h-[540px] overflow-y-auto rounded-xl border border-slate-200">
            <table className="w-full text-[11px] border-collapse whitespace-nowrap">
              <thead className="sticky top-0 bg-[#1B396A] text-white">
                <tr>
                  {CAMPOS_PADRON_INSCRITOS.map((col) => (
                    <th key={col} className="py-2 px-2.5 text-left font-bold">
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {cargandoPadron ? (
                  <tr>
                    <td colSpan={CAMPOS_PADRON_INSCRITOS.length} className="py-8 text-center text-slate-400">
                      Consultando registros…
                    </td>
                  </tr>
                ) : padronFiltrado.length === 0 ? (
                  <tr>
                    <td colSpan={CAMPOS_PADRON_INSCRITOS.length} className="py-8 text-center text-slate-400">
                      No hay inscripciones para los filtros seleccionados.
                    </td>
                  </tr>
                ) : (
                  padronFiltrado.map((row, idx) => (
                    <tr key={idx} className="hover:bg-slate-50">
                      {CAMPOS_PADRON_INSCRITOS.map((col) => (
                        <td key={col} className="py-1.5 px-2.5 text-slate-700">
                          {row[col] !== '' && row[col] !== null && row[col] !== undefined ? row[col] : '—'}
                        </td>
                      ))}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {reporte && vista !== 'inscritos' && (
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
                title="Descargar oficio oficial en formato editable de Microsoft Word (.DOC)"
              >
                <span>📝</span> Oficio (.DOC Word)
              </button>
              <button
                onClick={descargarOficioPDF}
                className="rounded-lg bg-itd-guinda hover:bg-itd-guinda/90 text-white px-3.5 py-2 text-xs font-bold shadow-xs flex items-center gap-1.5 cursor-pointer transition-colors"
                title="Descargar oficio oficial en formato PDF idéntico al documento institucional (Hoja membretada oficial)"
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
                title="Descargar reporte estadístico desglosado con tablas y gráficas institucionales"
              >
                <span>📄</span> Reporte Detallado (PDF)
              </button>
              <button
                type="button"
                onClick={exportarGraficasPDF}
                disabled={generandoGraficasPDF}
                className="rounded-lg bg-itd-navy hover:bg-itd-navy/90 text-white px-3.5 py-2 text-xs font-bold shadow-xs flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50"
                title="Descargar documento oficial en PDF con la evolución de inscripciones, acumulado y gráficas multianuales (2022 - 2026)"
              >
                <span>{generandoGraficasPDF ? '⏳' : '📈'}</span>
                <span>{generandoGraficasPDF ? 'Generando…' : 'Evolución y Gráficas (PDF)'}</span>
              </button>
            </div>

            {/* PESTAÑAS: Con la nueva pestaña "Lista de Asistencia por Depto" integrada */}
            <div className="flex rounded-lg border border-slate-200 overflow-hidden bg-slate-100 p-0.5 flex-wrap">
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
                  vista === 'asistencia' ? 'bg-itd-navy text-white shadow-xs' : 'text-amber-900 bg-amber-50/80 hover:bg-amber-100 font-bold'
                }`}
              >
                <span>📋</span> Lista de Asistencia (por Depto)
              </button>
              <button
                onClick={() => setVista('inscritos')}
                className={`px-3 py-1.5 text-xs font-bold rounded-md transition-all cursor-pointer flex items-center gap-1.5 ${
                  vista === 'inscritos' ? 'bg-itd-navy text-white shadow-xs' : 'text-emerald-900 bg-emerald-50 hover:bg-emerald-100 font-bold'
                }`}
              >
                <span>📥</span> Descarga Inscritos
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

          {/* ======================================================== */}
          {/* PESTAÑA NUEVA: LISTA DE ASISTENCIA POR DEPARTAMENTO */}
          {/* ======================================================== */}
          {vista === 'asistencia' && (
            <div className="space-y-4 animate-fade-in">
              <div className="p-4 rounded-xl bg-gradient-to-r from-blue-50/70 to-slate-50 border border-blue-200 flex flex-col md:flex-row md:items-end justify-between gap-3 shadow-2xs">
                <div className="flex-1 grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                      Departamento
                    </label>
                    <select
                      value={filtroDepartamento}
                      onChange={(e) => setFiltroDepartamento(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 outline-none focus:ring-2 focus:ring-itd-navy"
                    >
                      <option value="">Todos los departamentos ({departamentosDisponibles.length})</option>
                      {departamentosDisponibles.map((depto) => (
                        <option key={depto} value={depto}>
                          {depto}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                      Buscar Docente / Curso / Folio
                    </label>
                    <input
                      type="text"
                      value={busquedaNombre}
                      onChange={(e) => setBusquedaNombre(e.target.value)}
                      placeholder="Nombre, curso, clave o folio…"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 outline-none focus:ring-2 focus:ring-itd-navy"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                      Estatus Asistencia
                    </label>
                    <select
                      value={filtroEstatusAsistencia}
                      onChange={(e) => setFiltroEstatusAsistencia(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 outline-none focus:ring-2 focus:ring-itd-navy"
                    >
                      <option value="">Todas las asistencias</option>
                      <option value="aprobada">Solo Acreditadas / Aprobadas</option>
                      <option value="pendiente">Solo Pendientes / En proceso</option>
                    </select>
                  </div>
                </div>

                {/* BOTONES DE DESCARGA EXCEL Y PDF */}
                <div className="flex items-center gap-2 shrink-0 pt-2 md:pt-0">
                  <button
                    type="button"
                    onClick={exportarListaAsistenciaExcel}
                    className="rounded-lg bg-green-700 hover:bg-green-800 text-white px-3.5 py-2 text-xs font-bold cursor-pointer shadow-xs transition flex items-center gap-1.5"
                    title="Descargar lista de asistencia en formato Excel (.xlsx)"
                  >
                    <span>📊</span>
                    <span>Descargar Excel</span>
                  </button>
                  <button
                    type="button"
                    onClick={exportarListaAsistenciaPDF}
                    className="rounded-lg bg-itd-guinda hover:bg-itd-guinda/90 text-white px-3.5 py-2 text-xs font-bold cursor-pointer shadow-xs transition flex items-center gap-1.5"
                    title="Descargar lista de asistencia en formato PDF oficial horizontal con logos"
                  >
                    <span>📄</span>
                    <span>Descargar PDF</span>
                  </button>
                </div>
              </div>

              {/* Informacion de registros */}
              <div className="flex flex-wrap items-center justify-between text-xs text-slate-600 px-1 gap-2">
                <p>
                  Departamento: <strong>{filtroDepartamento || 'Todos los departamentos'}</strong> · Periodo:{' '}
                  <strong>{tituloPeriodo()}</strong>
                </p>
                <span className="font-bold text-itd-navy bg-blue-50 px-2.5 py-1 rounded-md border border-blue-200">
                  {listaAsistenciaFiltrada.length} docente(s) encontrado(s)
                </span>
              </div>

              {/* Tabla de Asistencia */}
              <div className="overflow-x-auto max-h-[580px] overflow-y-auto rounded-xl border border-slate-200 shadow-2xs">
                <table className="w-full text-xs border-collapse">
                  <thead className="sticky top-0 bg-[#1B396A] text-white shadow-xs">
                    <tr>
                      <th className="py-2.5 px-3 text-center font-bold w-10">#</th>
                      <th className="py-2.5 px-3 text-left font-bold">Nombre del Docente</th>
                      <th className="py-2.5 px-3 text-left font-bold">Curso</th>
                      <th className="py-2.5 px-3 text-left font-bold">Departamento</th>
                      <th className="py-2.5 px-3 text-left font-bold">Clave / Folio del Curso</th>
                      <th className="py-2.5 px-3 text-left font-bold">Folio Personal</th>
                      <th className="py-2.5 px-3 text-center font-bold">Asistencia</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {listaAsistenciaFiltrada.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-8 text-center text-slate-400">
                          No se encontraron registros de asistencia con los filtros seleccionados.
                        </td>
                      </tr>
                    ) : (
                      listaAsistenciaFiltrada.map((item, idx) => (
                        <tr key={idx} className="hover:bg-slate-50 transition-colors">
                          <td className="py-2 px-3 text-center text-slate-400 font-mono">{idx + 1}</td>
                          <td className="py-2 px-3 font-bold text-itd-navy">{item.nombre}</td>
                          <td className="py-2 px-3 text-slate-700 font-medium">{item.curso}</td>
                          <td className="py-2 px-3 text-slate-600">{item.departamento}</td>
                          <td className="py-2 px-3 font-mono font-semibold text-slate-800">
                            {item.folioCurso || item.folio || 'S/F'}
                          </td>
                          <td className="py-2 px-3 font-mono text-slate-500">
                            {item.folioPersonal || item.folio || 'S/F'}
                          </td>
                          <td className="py-2 px-3 text-center">
                            <span
                              className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                item.asistencia === 'Aprobada' || item.asistencia === 'Acreditado'
                                  ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                                  : 'bg-amber-100 text-amber-800 border border-amber-200'
                              }`}
                            >
                              {item.asistencia === 'Aprobada' || item.asistencia === 'Acreditado'
                                ? '✓ Aprobada'
                                : '⏳ Pendiente'}
                            </span>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* VISTAS EXISTENTES */}
          {vista === 'oficio' ? (
            <div className="space-y-6 animate-fade-in">
              {/* Panel de configuración de parámetros del Oficio Oficial */}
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
                  {/* Número de Oficio */}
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

                  {/* Fecha de Emisión */}
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Fecha en Encabezado Superior Derecho
                    </label>
                    <input
                      type="text"
                      value={fechaOficio}
                      onChange={(e) => setFechaOficio(e.target.value)}
                      placeholder="Durango, Dgo., 8 de octubre de 2026"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 focus:ring-2 focus:ring-itd-navy focus:outline-hidden"
                    />
                  </div>

                  {/* Modo de Conteo */}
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

                  {/* Nombre Jefe/a */}
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Nombre de Jefa/Jefe de Depto. Desarrollo Académico
                    </label>
                    <input
                      type="text"
                      value={nombreJefe}
                      onChange={(e) => setNombreJefe(e.target.value)}
                      placeholder="M.C. MÓNICA ROSALES PÉREZ"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-800 focus:ring-2 focus:ring-itd-navy focus:outline-hidden"
                    />
                  </div>

                  {/* Cargo Jefe/a */}
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Cargo del Destinatario
                    </label>
                    <input
                      type="text"
                      value={cargoJefe}
                      onChange={(e) => setCargoJefe(e.target.value)}
                      placeholder="JEFA DEL DEPTO. DESARROLLO ACADÉMICO"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 focus:ring-2 focus:ring-itd-navy focus:outline-hidden"
                    />
                  </div>

                  {/* Quien Firma (Nombre) */}
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Quien Firma (Nombre)
                    </label>
                    <input
                      type="text"
                      value={nombreFirma}
                      onChange={(e) => setNombreFirma(e.target.value)}
                      placeholder="M.C. Alejandro Calderón Rentería"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-800 focus:ring-2 focus:ring-itd-navy focus:outline-hidden"
                    />
                  </div>

                  {/* Quien Firma (Cargo) */}
                  <div className="sm:col-span-2 lg:col-span-1">
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Cargo de Quien Firma
                    </label>
                    <input
                      type="text"
                      value={cargoFirma}
                      onChange={(e) => setCargoFirma(e.target.value)}
                      placeholder="Coordinador de Actualización Docente"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 focus:ring-2 focus:ring-itd-navy focus:outline-hidden"
                    />
                  </div>
                </div>
              </div>

              {/* Vista Previa en Vivo de la Hoja Membretada */}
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

              {/* Bitácora y Registro de Oficios Oficiales Generados */}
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
                                title="Regenera el oficio PDF con el periodo de este registro"
                                className="text-itd-guinda font-bold hover:underline text-[11px] cursor-pointer disabled:opacity-40 disabled:cursor-wait"
                              >
                                {regenerando === `${item.id || item.folio || idx}-${idx}-pdf` ? '…' : 'PDF'}
                              </button>
                              <span className="text-slate-300">·</span>
                              <button
                                type="button"
                                onClick={() => regenerarOficioDeRegistro(item, 'word', `${item.id || item.folio || idx}-${idx}-word`)}
                                disabled={Boolean(regenerando)}
                                title="Regenera el oficio Word con el periodo de este registro"
                                className="text-blue-700 font-bold hover:underline text-[11px] cursor-pointer disabled:opacity-40 disabled:cursor-wait"
                              >
                                {regenerando === `${item.id || item.folio || idx}-${idx}-word` ? '…' : 'Word'}
                              </button>
                              <span className="text-slate-300">·</span>
                              <button
                                type="button"
                                onClick={() => eliminarRegistroBitacora(item)}
                                title="Eliminar este registro"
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
          ) : vista === 'participantes' ? (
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
                    <option value="">Todos los departamentos</option>
                    {reporte.porDepartamento.map((d) => (
                      <option key={d.nombre} value={d.nombre}>{d.nombre}</option>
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
                  onClick={exportarParticipantesExcel}
                  className="rounded-lg bg-green-700 hover:bg-green-800 text-white px-3 py-1.5 text-xs font-semibold shadow-xs"
                >
                  ⬇ Excel
                </button>
                <button
                  onClick={exportarParticipantesPDF}
                  className="rounded-lg bg-itd-guinda hover:bg-itd-guinda/90 text-white px-3 py-1.5 text-xs font-semibold shadow-xs"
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
                        {!filtroDepartamento && <td className="py-2 px-3 text-slate-600">{p.departamento}</td>}
                        <td className="py-2 px-3 text-slate-700">{p.curso}</td>
                        <td className="py-2 px-3 text-slate-500">{p.departamentoOferente}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}
        </div>
      )}
    </div>
  )
}
