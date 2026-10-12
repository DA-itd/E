// src/lib/reportesGraficasPDF.js
/**
 * GENERADOR DE REPORTES GRÁFICOS Y EVOLUCIÓN MULTIANUAL EN PDF
 * Instituto Tecnológico de Durango (ITD) · TecNM
 * 
 * Convierte los datos y visualizaciones en lienzos Canvas
 * de alta definición (2x DPI) y los incrusta en documentos oficiales
 * jsPDF con membrete institucional, tablas estadísticas y firmas.
 */

import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import {
  dibujarEncabezadoPDF,
  crearDocumentoCarta,
  margenTabla,
  MARGEN_X,
} from './pdfEncabezado'

// Paleta de colores oficiales ITD / TecNM
const COLOR_NAVY = '#1B396A'
const COLOR_GOLD = '#D97706'
const COLOR_DOCENTE = '#16A34A'
const COLOR_PROFESIONAL = '#D97706'
const COLOR_HOMBRE = '#2563EB'
const COLOR_MUJER = '#DB2777'
const COLOR_LIC = '#0284C7'
const COLOR_POS = '#7C3AED'
const COLOR_REZAGO = '#DC2626'

/**
 * 1. Gráfica de Evolución de Inscripciones y Crecimiento Acumulado
 */
export function generarCanvasEvolucionAcumulado(historico = [], { width = 1100, height = 480 } = {}) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')

  ctx.fillStyle = '#FFFFFF'
  ctx.fillRect(0, 0, width, height)
  ctx.strokeStyle = '#E2E8F0'
  ctx.lineWidth = 1.5
  ctx.strokeRect(8, 8, width - 16, height - 16)

  ctx.fillStyle = COLOR_NAVY
  ctx.font = 'bold 20px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
  ctx.fillText('1. Evolución de Inscripciones y Crecimiento Acumulado (2022 - 2026)', 26, 40)

  ctx.fillStyle = '#64748B'
  ctx.font = '13px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
  ctx.fillText('Barras: Inscripciones por año. Línea dorada: Inscripciones acumuladas.', 26, 62)

  const xLeyenda = width - 420
  ctx.fillStyle = COLOR_NAVY
  ctx.fillRect(xLeyenda, 30, 16, 12)
  ctx.fillStyle = '#334155'
  ctx.font = 'bold 12px sans-serif'
  ctx.fillText('Inscripciones del Año', xLeyenda + 22, 40)

  ctx.strokeStyle = COLOR_GOLD
  ctx.lineWidth = 3
  ctx.beginPath()
  ctx.moveTo(xLeyenda + 175, 36)
  ctx.lineTo(xLeyenda + 205, 36)
  ctx.stroke()
  ctx.fillStyle = COLOR_GOLD
  ctx.beginPath()
  ctx.arc(xLeyenda + 190, 36, 4, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#334155'
  ctx.fillText('Acumulado Total', xLeyenda + 215, 40)

  const padLeft = 80
  const padRight = 80
  const padTop = 100
  const padBottom = 75
  const chartWidth = width - padLeft - padRight
  const chartHeight = height - padTop - padBottom

  const maxVal = Math.max(
    ...historico.map((h) => Math.max(h.inscripciones || 0, h.acumulado || 0)),
    350
  )
  const maxAxis = Math.ceil(maxVal / 100) * 100

  ctx.strokeStyle = '#E2E8F0'
  ctx.lineWidth = 1
  ctx.fillStyle = '#94A3B8'
  ctx.font = '11px sans-serif'
  ctx.textAlign = 'right'

  const lineasGuia = 5
  for (let i = 0; i <= lineasGuia; i++) {
    const valor = Math.round((maxAxis / lineasGuia) * i)
    const yPos = padTop + chartHeight - (valor / maxAxis) * chartHeight
    ctx.beginPath()
    ctx.moveTo(padLeft, yPos)
    ctx.lineTo(padLeft + chartWidth, yPos)
    ctx.stroke()
    ctx.fillText(valor.toString(), padLeft - 12, yPos + 4)
  }

  const n = historico.length || 1
  const step = chartWidth / n
  const barWidth = Math.min(step * 0.45, 75)

  const puntosLinea = []

  historico.forEach((item, idx) => {
    const xCentro = padLeft + idx * step + step / 2
    const xBarra = xCentro - barWidth / 2

    const hBarra = ((item.inscripciones || 0) / maxAxis) * chartHeight
    const yBarra = padTop + chartHeight - hBarra

    const grad = ctx.createLinearGradient(0, yBarra, 0, padTop + chartHeight)
    grad.addColorStop(0, '#1B396A')
    grad.addColorStop(1, '#2563EB')
    ctx.fillStyle = grad
    ctx.beginPath()
    ctx.roundRect ? ctx.roundRect(xBarra, yBarra, barWidth, hBarra, [6, 6, 0, 0]) : ctx.fillRect(xBarra, yBarra, barWidth, hBarra)
    ctx.fill()

    ctx.fillStyle = '#0F172A'
    ctx.font = 'bold 13px sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText((item.inscripciones || 0).toLocaleString(), xCentro, yBarra - 8)

    ctx.fillStyle = '#475569'
    ctx.font = 'bold 13px sans-serif'
    ctx.fillText(item.anio.toString(), xCentro, padTop + chartHeight + 24)

    ctx.fillStyle = '#94A3B8'
    ctx.font = '11px sans-serif'
    ctx.fillText(`${item.cursos || 0} cursos`, xCentro, padTop + chartHeight + 42)

    const yLinea = padTop + chartHeight - ((item.acumulado || 0) / maxAxis) * chartHeight
    puntosLinea.push({ x: xCentro, y: yLinea, valor: item.acumulado || 0 })
  })

  if (puntosLinea.length > 1) {
    ctx.strokeStyle = COLOR_GOLD
    ctx.lineWidth = 3.5
    ctx.beginPath()
    puntosLinea.forEach((pt, i) => {
      if (i === 0) ctx.moveTo(pt.x, pt.y)
      else ctx.lineTo(pt.x, pt.y)
    })
    ctx.stroke()
  }

  puntosLinea.forEach((pt) => {
    ctx.fillStyle = '#FFFFFF'
    ctx.strokeStyle = COLOR_GOLD
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.arc(pt.x, pt.y, 6, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()

    ctx.fillStyle = COLOR_GOLD
    ctx.font = 'bold 12px sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText(pt.valor.toLocaleString(), pt.x, pt.y - 12)
  })

  return canvas.toDataURL('image/jpeg', 0.95)
}

/**
 * 2. Gráfica de Barras Dobles (Docente vs Profesional / Hombres vs Mujeres)
 */
export function generarCanvasBarrasDobles(
  datos = [],
  {
    titulo = 'Comparativa',
    subtitulo = '',
    clave1 = 'docente',
    label1 = 'Formación Docente',
    color1 = COLOR_DOCENTE,
    clave2 = 'profesional',
    label2 = 'Act. Profesional',
    color2 = COLOR_PROFESIONAL,
    width = 1100,
    height = 420,
  } = {}
) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')

  ctx.fillStyle = '#FFFFFF'
  ctx.fillRect(0, 0, width, height)
  ctx.strokeStyle = '#E2E8F0'
  ctx.lineWidth = 1.5
  ctx.strokeRect(8, 8, width - 16, height - 16)

  ctx.fillStyle = COLOR_NAVY
  ctx.font = 'bold 18px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
  ctx.fillText(titulo, 26, 38)

  if (subtitulo) {
    ctx.fillStyle = '#64748B'
    ctx.font = '12px sans-serif'
    ctx.fillText(subtitulo, 26, 58)
  }

  const xLey = width - 420
  ctx.fillStyle = color1
  ctx.fillRect(xLey, 28, 14, 12)
  ctx.fillStyle = '#334155'
  ctx.font = 'bold 11px sans-serif'
  ctx.fillText(label1, xLey + 20, 38)

  ctx.fillStyle = color2
  ctx.fillRect(xLey + 180, 28, 14, 12)
  ctx.fillStyle = '#334155'
  ctx.fillText(label2, xLey + 200, 38)

  const padLeft = 70
  const padRight = 50
  const padTop = 90
  const padBottom = 60
  const chartWidth = width - padLeft - padRight
  const chartHeight = height - padTop - padBottom

  const maxVal = Math.max(
    ...datos.map((d) => Math.max(d[clave1] || 0, d[clave2] || 0)),
    50
  )
  const maxAxis = Math.ceil(maxVal / 20) * 20

  ctx.strokeStyle = '#E2E8F0'
  ctx.lineWidth = 1
  ctx.fillStyle = '#94A3B8'
  ctx.font = '11px sans-serif'
  ctx.textAlign = 'right'

  for (let i = 0; i <= 4; i++) {
    const val = Math.round((maxAxis / 4) * i)
    const yPos = padTop + chartHeight - (val / maxAxis) * chartHeight
    ctx.beginPath()
    ctx.moveTo(padLeft, yPos)
    ctx.lineTo(padLeft + chartWidth, yPos)
    ctx.stroke()
    ctx.fillText(val.toString(), padLeft - 10, yPos + 4)
  }

  const n = datos.length || 1
  const step = chartWidth / n
  const groupBarWidth = Math.min(step * 0.32, 45)

  datos.forEach((d, idx) => {
    const xCentro = padLeft + idx * step + step / 2

    const h1 = ((d[clave1] || 0) / maxAxis) * chartHeight
    const y1 = padTop + chartHeight - h1
    const x1 = xCentro - groupBarWidth - 3

    ctx.fillStyle = color1
    ctx.fillRect(x1, y1, groupBarWidth, h1)

    ctx.fillStyle = '#0F172A'
    ctx.font = 'bold 11px sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText((d[clave1] || 0).toString(), x1 + groupBarWidth / 2, y1 - 5)

    const h2 = ((d[clave2] || 0) / maxAxis) * chartHeight
    const y2 = padTop + chartHeight - h2
    const x2 = xCentro + 3

    ctx.fillStyle = color2
    ctx.fillRect(x2, y2, groupBarWidth, h2)

    ctx.fillStyle = '#0F172A'
    ctx.fillText((d[clave2] || 0).toString(), x2 + groupBarWidth / 2, y2 - 5)

    ctx.fillStyle = '#475569'
    ctx.font = 'bold 12px sans-serif'
    ctx.fillText(String(d.anio || d.nombre || idx), xCentro, padTop + chartHeight + 22)
  })

  return canvas.toDataURL('image/jpeg', 0.95)
}

/**
 * 3. Gráfica de Barras Horizontales
 */
export function generarCanvasBarrasHorizontales(
  items = [],
  { titulo = '', subtitulo = '', color = COLOR_NAVY, width = 1100, height = 450 } = {}
) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')

  ctx.fillStyle = '#FFFFFF'
  ctx.fillRect(0, 0, width, height)
  ctx.strokeStyle = '#E2E8F0'
  ctx.lineWidth = 1.5
  ctx.strokeRect(8, 8, width - 16, height - 16)

  ctx.fillStyle = COLOR_NAVY
  ctx.font = 'bold 17px sans-serif'
  ctx.fillText(titulo, 24, 34)

  if (subtitulo) {
    ctx.fillStyle = '#64748B'
    ctx.font = '11px sans-serif'
    ctx.fillText(subtitulo, 24, 52)
  }

  const topItems = items.slice(0, 6)
  if (!topItems.length) return canvas.toDataURL('image/jpeg', 0.95)

  const padLeft = 320
  const padRight = 60
  const padTop = 75
  const rowHeight = (height - padTop - 25) / topItems.length
  const maxVal = Math.max(...topItems.map((i) => i.total || i.cantidad || i.valor || 1))

  topItems.forEach((item, idx) => {
    const y = padTop + idx * rowHeight
    const val = item.total || item.cantidad || item.valor || 0
    const label = item.nombre || item.departamento || item.label || `Ítem ${idx + 1}`

    ctx.fillStyle = '#1E293B'
    ctx.font = '500 11px sans-serif'
    ctx.textAlign = 'right'
    const labelCorto = label.length > 42 ? label.substring(0, 39) + '…' : label
    ctx.fillText(labelCorto, padLeft - 16, y + rowHeight / 2 + 4)

    const wMax = width - padLeft - padRight
    const barW = Math.max((val / maxVal) * wMax, 4)

    ctx.fillStyle = color
    ctx.beginPath()
    ctx.roundRect ? ctx.roundRect(padLeft, y + 6, barW, rowHeight - 12, [0, 4, 4, 0]) : ctx.fillRect(padLeft, y + 6, barW, rowHeight - 12)
    ctx.fill()

    ctx.fillStyle = '#0F172A'
    ctx.font = 'bold 11px sans-serif'
    ctx.textAlign = 'left'
    ctx.fillText(val.toString(), padLeft + barW + 8, y + rowHeight / 2 + 4)
  })

  return canvas.toDataURL('image/jpeg', 0.95)
}

/**
 * 4. Tarjetas resumen de métricas
 */
export function generarCanvasMetricasPeriodo(reporte, { width = 1100, height = 260 } = {}) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')

  ctx.fillStyle = '#FFFFFF'
  ctx.fillRect(0, 0, width, height)

  const r = reporte?.resumen || {}
  const cards = [
    { title: 'Docentes Únicos', val: r.totalDocentes || 0, sub: 'Sin duplicidad', bg: '#EFF6FF', border: '#BFDBFE', text: '#1E40AF' },
    { title: 'Total Inscripciones', val: r.totalRegistros || 0, sub: 'Participaciones totales', bg: '#EEF2FF', border: '#C7D2FE', text: '#3730A3' },
    { title: 'Aprobados', val: r.totalAprobados || 0, sub: `${r.totalRegistros ? ((r.totalAprobados / r.totalRegistros) * 100).toFixed(0) : 0}% efectividad`, bg: '#ECFDF5', border: '#A7F3D0', text: '#065F46' },
    { title: 'Hombres', val: r.hombres || 0, sub: `${r.totalDocentes ? ((r.hombres / r.totalDocentes) * 100).toFixed(0) : 0}% del padrón`, bg: '#F0F9FF', border: '#BAE6FD', text: '#0369A1' },
    { title: 'Mujeres', val: r.mujeres || 0, sub: `${r.totalDocentes ? ((r.mujeres / r.totalDocentes) * 100).toFixed(0) : 0}% del padrón`, bg: '#FDF2F8', border: '#FBCFE8', text: '#9D174D' },
  ]

  const gap = 16
  const marginX = 14
  const cardW = (width - marginX * 2 - gap * (cards.length - 1)) / cards.length
  const cardH = height - 28

  cards.forEach((c, idx) => {
    const x = marginX + idx * (cardW + gap)
    const y = 14

    ctx.fillStyle = c.bg
    ctx.strokeStyle = c.border
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.roundRect ? ctx.roundRect(x, y, cardW, cardH, 12) : ctx.fillRect(x, y, cardW, cardH)
    ctx.fill()
    ctx.stroke()

    ctx.fillStyle = c.text
    ctx.font = 'bold 12px sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText(c.title.toUpperCase(), x + cardW / 2, y + 40)

    ctx.font = 'black 38px sans-serif'
    ctx.fillText(c.val.toLocaleString(), x + cardW / 2, y + 110)

    ctx.fillStyle = '#64748B'
    ctx.font = '12px sans-serif'
    ctx.fillText(c.sub, x + cardW / 2, y + 160)
  })

  return canvas.toDataURL('image/jpeg', 0.95)
}

/**
 * EXPORTA EL REPORTE MULTIANUAL HISTÓRICO COMPLETO EN PDF (2022 - 2026)
 */
export async function exportarPDFHistoricoMultianual({
  historico = [],
  anioSeleccionado = 2026,
  metaAnual = 380,
  reportePeriodo = null,
} = {}) {
  const doc = crearDocumentoCarta(jsPDF)

  const fechaEmision = new Date().toLocaleDateString('es-MX', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  })

  // PÁGINA 1
  const startY1 = await dibujarEncabezadoPDF(
    doc,
    'Reporte de Evolución Multianual de Inscripciones (2022 - 2026)',
    [
      'Análisis Histórico de Capacitación y Actualización Docente',
      `Fecha de emisión: ${fechaEmision} · TecNM / ITD`,
    ],
    anioSeleccionado
  )

  const imgEvolucion = generarCanvasEvolucionAcumulado(historico)
  doc.addImage(imgEvolucion, 'JPEG', MARGEN_X, startY1 + 2, 188, 86, 'GRAF_EVOLUCION', 'FAST')

  const imgFormacion = generarCanvasBarrasDobles(historico, {
    titulo: '2. Distribución: Formación Docente vs. Actualización Profesional',
    subtitulo: 'Docente (pedagógica) vs Profesional (disciplinar técnica)',
    clave1: 'docente',
    label1: 'Formación Docente',
    color1: COLOR_DOCENTE,
    clave2: 'profesional',
    label2: 'Act. Profesional',
    color2: COLOR_PROFESIONAL,
  })
  doc.addImage(imgFormacion, 'JPEG', MARGEN_X, startY1 + 92, 188, 76, 'GRAF_FORMACION', 'FAST')

  const filasTabla = historico.map((h) => [
    h.anio.toString(),
    (h.cursos || 0).toString(),
    (h.inscripciones || 0).toLocaleString(),
    (h.acumulado || 0).toLocaleString(),
    (h.docente || 0).toString(),
    (h.profesional || 0).toString(),
    (h.hombres || 0).toString(),
    (h.mujeres || 0).toString(),
  ])

  autoTable(doc, {
    ...margenTabla(),
    startY: startY1 + 172,
    head: [['Año', 'Cursos', 'Inscripciones', 'Acumulado', 'F. Docente', 'A. Prof.', 'Hombres', 'Mujeres']],
    body: filasTabla,
    theme: 'grid',
    headStyles: {
      fillColor: [27, 57, 106],
      textColor: 255,
      fontStyle: 'bold',
      halign: 'center',
      fontSize: 8,
    },
    bodyStyles: {
      fontSize: 7.5,
      halign: 'center',
    },
  })

  // PÁGINA 2
  doc.addPage()
  const startY2 = await dibujarEncabezadoPDF(
    doc,
    'Evolución de Género y Nivel Académico (2022 - 2026)',
    [
      'Desglose por Sexo y Oferta de Cursos por Nivel (Licenciatura vs Posgrado)',
      'Coordinación de Formación y Actualización Docente',
    ],
    anioSeleccionado
  )

  const imgGenero = generarCanvasBarrasDobles(historico, {
    titulo: '3. Evolución de Participación por Género (Hombres vs. Mujeres)',
    subtitulo: 'Comportamiento histórico de participación docente en cursos',
    clave1: 'hombres',
    label1: 'Hombres',
    color1: COLOR_HOMBRE,
    clave2: 'mujeres',
    label2: 'Mujeres',
    color2: COLOR_MUJER,
  })
  doc.addImage(imgGenero, 'JPEG', MARGEN_X, startY2 + 2, 188, 76, 'GRAF_GENERO', 'FAST')

  const imgNivel = generarCanvasBarrasDobles(historico, {
    titulo: '4. Distribución por Nivel Académico (Licenciatura vs. Posgrado)',
    subtitulo: 'Cursos orientados a docentes de Licenciatura vs. Nivel Posgrado',
    clave1: 'licenciatura',
    label1: 'Licenciatura',
    color1: COLOR_LIC,
    clave2: 'posgrado',
    label2: 'Posgrado',
    color2: COLOR_POS,
  })
  doc.addImage(imgNivel, 'JPEG', MARGEN_X, startY2 + 82, 188, 76, 'GRAF_NIVEL', 'FAST')

  const nombreArchivo = `Reporte_Evolucion_Multianual_ITD_2022_2026.pdf`
  doc.save(nombreArchivo)
  return nombreArchivo
}

/**
 * EXPORTA EL REPORTE CON GRÁFICAS DEL PERIODO SELECCIONADO (PDF)
 */
export async function exportarPDFGraficasPeriodo({
  reporte,
  anio = new Date().getFullYear(),
  tipoPeriodo = 'anio',
  tituloPeriodo = '',
} = {}) {
  if (!reporte) return null
  const doc = crearDocumentoCarta(jsPDF)

  const fechaEmision = new Date().toLocaleDateString('es-MX', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  })

  const startY1 = await dibujarEncabezadoPDF(
    doc,
    `Reporte Gráfico de Capacitación Docente: Ciclo ${anio}`,
    [
      `Periodo: ${tituloPeriodo || (reporte.rango ? reporte.rango.inicio + ' a ' + reporte.rango.fin : 'Oficial')}`,
      `Fecha de emisión: ${fechaEmision} · Instituto Tecnológico de Durango`,
    ],
    anio
  )

  const imgKPIs = generarCanvasMetricasPeriodo(reporte)
  doc.addImage(imgKPIs, 'JPEG', MARGEN_X, startY1 + 1, 188, 48, 'GRAF_KPIS', 'FAST')

  const imgCursos = generarCanvasBarrasHorizontales(reporte.cursosMasDemandados || [], {
    titulo: 'Cursos Más Demandados en el Periodo',
    subtitulo: 'Número de docentes registrados por asignatura',
    color: COLOR_NAVY,
  })
  doc.addImage(imgCursos, 'JPEG', MARGEN_X, startY1 + 52, 188, 70, 'GRAF_CURSOS', 'FAST')

  const imgDeptos = generarCanvasBarrasHorizontales(reporte.porDepartamento || [], {
    titulo: 'Participación por Departamento Académico',
    subtitulo: 'Total de inscripciones acumuladas por adscripción docente',
    color: COLOR_POS,
  })
  doc.addImage(imgDeptos, 'JPEG', MARGEN_X, startY1 + 125, 188, 70, 'GRAF_DEPTOS', 'FAST')

  doc.setFontSize(8)
  doc.setTextColor(148, 163, 184)
  doc.text(`Reporte Gráfico Institucional · Periodo ${anio} · ITD`, 108, 268, { align: 'center' })

  const nombreArchivo = `Reporte_Graficas_Capacitacion_ITD_${anio}.pdf`
  doc.save(nombreArchivo)
  return nombreArchivo
}