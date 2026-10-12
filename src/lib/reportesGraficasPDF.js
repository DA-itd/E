// src/lib/reportesGraficasPDF.js
/**
 * GENERADOR DE REPORTES GRÁFICOS Y EVOLUCIÓN MULTIANUAL EN PDF
 * Instituto Tecnológico de Durango (ITD) · TecNM
 * 
 * Convierte los datos y visualizaciones de Recharts en lienzos Canvas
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
 *    (Barras azul marino + Línea dorada con puntos y valores)
 */
export function generarCanvasEvolucionAcumulado(historico = [], { width = 1100, height = 480 } = {}) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')

  // Fondo blanco con borde sutil
  ctx.fillStyle = '#FFFFFF'
  ctx.fillRect(0, 0, width, height)
  ctx.strokeStyle = '#E2E8F0'
  ctx.lineWidth = 1.5
  ctx.strokeRect(8, 8, width - 16, height - 16)

  // Título y subtítulo
  ctx.fillStyle = COLOR_NAVY
  ctx.font = 'bold 20px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
  ctx.fillText('1. Evolución de Inscripciones y Crecimiento Acumulado (2022 - 2026)', 26, 40)

  ctx.fillStyle = '#64748B'
  ctx.font = '13px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
  ctx.fillText('Barras: Inscripciones por año. Línea dorada: Inscripciones acumuladas.', 26, 62)

  // Leyenda en la esquina superior derecha
  const xLeyenda = width - 420
  ctx.fillStyle = COLOR_NAVY
  ctx.fillRect(xLeyenda, 30, 16, 12)
  ctx.fillStyle = '#1E293B'
  ctx.font = 'bold 12px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
  ctx.fillText('Inscripciones en el año', xLeyenda + 24, 40)

  ctx.strokeStyle = COLOR_GOLD
  ctx.lineWidth = 3
  ctx.beginPath()
  ctx.moveTo(xLeyenda + 190, 36)
  ctx.lineTo(xLeyenda + 218, 36)
  ctx.stroke()
  ctx.fillStyle = COLOR_GOLD
  ctx.beginPath()
  ctx.arc(xLeyenda + 204, 36, 5, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#1E293B'
  ctx.fillText('Total Acumulado', xLeyenda + 228, 40)

  const datos = Array.isArray(historico) && historico.length > 0 ? historico : [
    { anio: '2022', totalInscripciones: 1200, totalAcumulado: 1200 },
    { anio: '2023', totalInscripciones: 1080, totalAcumulado: 2280 },
    { anio: '2024', totalInscripciones: 890, totalAcumulado: 3170 },
    { anio: '2025', totalInscripciones: 1205, totalAcumulado: 4375 },
    { anio: '2026', totalInscripciones: 1190, totalAcumulado: 5565 },
  ]

  const maxInscripciones = Math.max(...datos.map((d) => d.totalInscripciones || 0), 100)
  const maxAcumulado = Math.max(...datos.map((d) => d.totalAcumulado || 0), 200)

  const left = 75
  const right = width - 85
  const top = 100
  const bottom = height - 60
  const graphWidth = right - left
  const graphHeight = bottom - top

  // Cuadrícula y ejes
  ctx.strokeStyle = '#E2E8F0'
  ctx.lineWidth = 1
  for (let i = 0; i <= 4; i++) {
    const yGrid = bottom - (graphHeight / 4) * i
    ctx.beginPath()
    ctx.moveTo(left, yGrid)
    ctx.lineTo(right, yGrid)
    ctx.stroke()

    // Eje izquierdo (Inscripciones)
    const valY = Math.round((maxInscripciones * 1.25 / 4) * i)
    ctx.fillStyle = COLOR_NAVY
    ctx.font = '12px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
    ctx.textAlign = 'right'
    ctx.fillText(`${valY}`, left - 10, yGrid + 4)

    // Eje derecho (Acumulado)
    const valYAcum = Math.round((maxAcumulado * 1.15 / 4) * i)
    ctx.fillStyle = COLOR_GOLD
    ctx.textAlign = 'left'
    ctx.fillText(`${valYAcum}`, right + 10, yGrid + 4)
  }
  ctx.textAlign = 'left'

  const step = graphWidth / datos.length
  const anchoBarra = Math.min(76, step * 0.48)
  const puntosLinea = []

  datos.forEach((d, i) => {
    const xCentro = left + step * i + step / 2
    const hBarra = ((d.totalInscripciones || 0) / (maxInscripciones * 1.25)) * graphHeight
    const yBarra = bottom - hBarra
    const yAcum = bottom - ((d.totalAcumulado || 0) / (maxAcumulado * 1.15)) * graphHeight

    // Barra con esquinas superiores sutilmente redondeadas
    ctx.fillStyle = COLOR_NAVY
    ctx.beginPath()
    const rCorner = 5
    ctx.moveTo(xCentro - anchoBarra / 2, bottom)
    ctx.lineTo(xCentro - anchoBarra / 2, yBarra + rCorner)
    ctx.quadraticCurveTo(xCentro - anchoBarra / 2, yBarra, xCentro - anchoBarra / 2 + rCorner, yBarra)
    ctx.lineTo(xCentro + anchoBarra / 2 - rCorner, yBarra)
    ctx.quadraticCurveTo(xCentro + anchoBarra / 2, yBarra, xCentro + anchoBarra / 2, yBarra + rCorner)
    ctx.lineTo(xCentro + anchoBarra / 2, bottom)
    ctx.closePath()
    ctx.fill()

    // Valor de la barra
    ctx.fillStyle = COLOR_NAVY
    ctx.font = 'bold 13px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText(`${d.totalInscripciones || 0}`, xCentro, yBarra - 7)

    // Año en eje X
    ctx.fillStyle = '#0F172A'
    ctx.font = 'bold 15px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
    ctx.fillText(`${d.anio}`, xCentro, bottom + 28)

    puntosLinea.push({ x: xCentro, y: yAcum, valor: d.totalAcumulado || 0 })
  })

  // Línea acumulada (curva continua suave)
  ctx.strokeStyle = COLOR_GOLD
  ctx.lineWidth = 3.5
  ctx.beginPath()
  puntosLinea.forEach((p, idx) => {
    if (idx === 0) ctx.moveTo(p.x, p.y)
    else ctx.lineTo(p.x, p.y)
  })
  ctx.stroke()

  // Marcadores y etiquetas de la línea acumulada
  puntosLinea.forEach((p) => {
    ctx.fillStyle = '#FFFFFF'
    ctx.beginPath()
    ctx.arc(p.x, p.y, 6.5, 0, Math.PI * 2)
    ctx.fill()

    ctx.strokeStyle = COLOR_GOLD
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.arc(p.x, p.y, 6.5, 0, Math.PI * 2)
    ctx.stroke()

    ctx.fillStyle = '#92400E'
    ctx.font = 'bold 12.5px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText(`${p.valor} acum.`, p.x, p.y - 12)
  })

  ctx.textAlign = 'left'
  return canvas.toDataURL('image/jpeg', 0.88)
}

/**
 * 2. Gráfica de Barras Agrupadas Multianual (Generador reusable de alta resolución)
 */
export function generarCanvasBarrasDobles(historico = [], {
  clave1,
  nombre1,
  color1,
  clave2,
  nombre2,
  color2,
  titulo,
  subtitulo,
  width = 1100,
  height = 440,
} = {}) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')

  ctx.fillStyle = '#FFFFFF'
  ctx.fillRect(0, 0, width, height)
  ctx.strokeStyle = '#E2E8F0'
  ctx.lineWidth = 1.5
  ctx.strokeRect(8, 8, width - 16, height - 16)

  // Título y subtítulo
  ctx.fillStyle = COLOR_NAVY
  ctx.font = 'bold 18px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
  ctx.fillText(titulo || 'Comparativo Multianual', 26, 38)

  if (subtitulo) {
    ctx.fillStyle = '#64748B'
    ctx.font = '12px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
    ctx.fillText(subtitulo, 26, 58)
  }

  // Leyenda
  const xLeyenda = width - 360
  ctx.fillStyle = color1
  ctx.fillRect(xLeyenda, 28, 14, 11)
  ctx.fillStyle = '#1E293B'
  ctx.font = 'bold 12px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
  ctx.fillText(nombre1, xLeyenda + 20, 38)

  ctx.fillStyle = color2
  ctx.fillRect(xLeyenda + 160, 28, 14, 11)
  ctx.fillStyle = '#1E293B'
  ctx.fillText(nombre2, xLeyenda + 180, 38)

  const datos = Array.isArray(historico) && historico.length > 0 ? historico : []
  const maxVal = Math.max(
    ...datos.map((d) => Math.max(Number(d[clave1]) || 0, Number(d[clave2]) || 0)),
    50
  )

  const left = 65
  const right = width - 40
  const top = 88
  const bottom = height - 50
  const graphWidth = right - left
  const graphHeight = bottom - top

  // Cuadrícula y eje Y
  ctx.strokeStyle = '#E2E8F0'
  ctx.lineWidth = 1
  for (let i = 0; i <= 4; i++) {
    const yGrid = bottom - (graphHeight / 4) * i
    ctx.beginPath()
    ctx.moveTo(left, yGrid)
    ctx.lineTo(right, yGrid)
    ctx.stroke()

    const val = Math.round((maxVal * 1.2 / 4) * i)
    ctx.fillStyle = '#64748B'
    ctx.font = '11.5px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
    ctx.textAlign = 'right'
    ctx.fillText(`${val}`, left - 8, yGrid + 4)
  }

  const step = graphWidth / Math.max(datos.length, 1)
  const anchoBarra = Math.min(36, step * 0.28)

  datos.forEach((d, i) => {
    const xCentro = left + step * i + step / 2
    const v1 = Number(d[clave1]) || 0
    const v2 = Number(d[clave2]) || 0

    const h1 = (v1 / (maxVal * 1.2)) * graphHeight
    const h2 = (v2 / (maxVal * 1.2)) * graphHeight

    const y1 = bottom - h1
    const y2 = bottom - h2

    // Barra 1
    ctx.fillStyle = color1
    ctx.fillRect(xCentro - anchoBarra - 2, y1, anchoBarra, h1)
    ctx.fillStyle = color1
    ctx.font = 'bold 11px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText(`${v1}`, xCentro - anchoBarra / 2 - 2, y1 - 4)

    // Barra 2
    ctx.fillStyle = color2
    ctx.fillRect(xCentro + 2, y2, anchoBarra, h2)
    ctx.fillStyle = color2
    ctx.font = 'bold 11px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
    ctx.fillText(`${v2}`, xCentro + anchoBarra / 2 + 2, y2 - 4)

    // Año en eje X
    ctx.fillStyle = '#0F172A'
    ctx.font = 'bold 13px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
    ctx.fillText(`${d.anio}`, xCentro, bottom + 24)
  })

  ctx.textAlign = 'left'
  return canvas.toDataURL('image/jpeg', 0.88)
}

/**
 * 3. Gráfica de Barras Horizontales (Departamentos o Cursos más demandados)
 */
export function generarCanvasBarrasHorizontales(items = [], {
  titulo,
  subtitulo,
  color = COLOR_NAVY,
  width = 1100,
  height = 440,
} = {}) {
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
  ctx.font = 'bold 17px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
  ctx.fillText(titulo || 'Ranking de Participación', 26, 36)

  if (subtitulo) {
    ctx.fillStyle = '#64748B'
    ctx.font = '12px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
    ctx.fillText(subtitulo, 26, 56)
  }

  const lista = (items || []).slice(0, 7)
  const maxVal = Math.max(...lista.map((x) => x.cantidad || x.total || 0), 10)

  const xLabel = 26
  const xBarra = 380
  const anchoDisponible = width - xBarra - 100
  const top = 80
  const alturaFila = (height - top - 30) / Math.max(lista.length, 1)

  lista.forEach((item, idx) => {
    const y = top + idx * alturaFila + 12
    const valor = item.cantidad || item.total || 0
    const nombre = (item.nombre || item.curso || '')
      .replace(/^DEPARTAMENTO\s+DE\s+/i, '')
      .replace(/^DEPTO\.?\s+DE\s+/i, '')

    // Etiqueta del nombre (truncado limpio)
    ctx.fillStyle = '#1E293B'
    ctx.font = 'bold 12px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
    const textoNombre = nombre.length > 42 ? nombre.slice(0, 40) + '…' : nombre
    ctx.fillText(`${idx + 1}. ${textoNombre}`, xLabel, y + 10)

    // Pista de fondo gris
    ctx.fillStyle = '#F1F5F9'
    ctx.fillRect(xBarra, y, anchoDisponible, 18)

    // Barra de color
    const anchoBarra = Math.max(8, (valor / maxVal) * anchoDisponible)
    ctx.fillStyle = color
    ctx.fillRect(xBarra, y, anchoBarra, 18)

    // Valor numérico
    ctx.fillStyle = COLOR_NAVY
    ctx.font = 'bold 12px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
    ctx.fillText(`${valor}`, xBarra + anchoBarra + 10, y + 14)
  })

  return canvas.toDataURL('image/jpeg', 0.88)
}

/**
 * 4. Canvas Resumen de Métricas del Periodo (Tarjetas circulares / Indicadores)
 */
export function generarCanvasMetricasPeriodo(reporte, { width = 1100, height = 300 } = {}) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')

  ctx.fillStyle = '#FFFFFF'
  ctx.fillRect(0, 0, width, height)
  ctx.strokeStyle = '#E2E8F0'
  ctx.lineWidth = 1.5
  ctx.strokeRect(8, 8, width - 16, height - 16)

  // 4 Tarjetas KPI en fila
  const kpis = [
    {
      titulo: 'TOTAL INSCRIPCIONES',
      valor: `${reporte?.totalInscripciones || 0}`,
      sub: 'En el periodo evaluado',
      color: COLOR_NAVY,
    },
    {
      titulo: 'DOCENTES ÚNICOS',
      valor: `${reporte?.docentesUnicos || 0}`,
      sub: `Plantilla: ${reporte?.totalDocentesInstitucion || 340}`,
      color: COLOR_NAVY,
    },
    {
      titulo: 'COBERTURA INSTITUCIONAL',
      valor: `${reporte?.porcentajeParticipacion || 0}%`,
      sub: 'Docentes participantes activos',
      color: COLOR_GOLD,
    },
    {
      titulo: 'DOCENTES EN REZAGO',
      valor: `${reporte?.sinParticipar?.total || 0}`,
      sub: `H: ${reporte?.sinParticipar?.porGenero?.Hombre || 0} | M: ${reporte?.sinParticipar?.porGenero?.Mujer || 0}`,
      color: COLOR_REZAGO,
    },
  ]

  const wTarjeta = (width - 40) / 4
  kpis.forEach((kpi, i) => {
    const x = 20 + i * wTarjeta
    const y = 20
    const w = wTarjeta - 15
    const h = height - 40

    // Fondo tarjeta
    ctx.fillStyle = '#F8FAFC'
    ctx.fillRect(x, y, w, h)
    ctx.strokeStyle = '#E2E8F0'
    ctx.lineWidth = 1
    ctx.strokeRect(x, y, w, h)

    // Borde superior de color
    ctx.fillStyle = kpi.color
    ctx.fillRect(x, y, w, 5)

    // Título
    ctx.fillStyle = '#64748B'
    ctx.font = 'bold 11px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
    ctx.fillText(kpi.titulo, x + 16, y + 36)

    // Valor grande
    ctx.fillStyle = kpi.color
    ctx.font = 'bold 36px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
    ctx.fillText(kpi.valor, x + 16, y + 84)

    // Subtítulo
    ctx.fillStyle = '#475569'
    ctx.font = '11.5px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
    ctx.fillText(kpi.sub, x + 16, y + 115)
  })

  return canvas.toDataURL('image/jpeg', 0.88)
}

// =============================================================================
// GENERADORES PRINCIPALES DE DOCUMENTOS PDF
// =============================================================================

/**
 * EXPORTA EL REPORTE COMPLETO DE EVOLUCIÓN HISTÓRICA Y ACUMULADO MULTIANUAL (PDF)
 * (Documento ejecutivo de 2 páginas con membrete institucional, gráficas HD y tablas)
 */
export async function exportarPDFHistoricoMultianual({
  historico = [],
  anio = new Date().getFullYear(),
  reporte = null,
} = {}) {
  const doc = crearDocumentoCarta(jsPDF)

  const fechaEmision = new Date().toLocaleDateString('es-MX', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  })

  // ---------------------------------------------------------------------------
  // PÁGINA 1: EVOLUCIÓN DE INSCRIPCIONES, ACUMULADO Y TIPO DE CURSO
  // ---------------------------------------------------------------------------
  const startY1 = await dibujarEncabezadoPDF(
    doc,
    'Reporte Institucional: Evolución Histórica y Acumulado Multianual (2022 - 2026)',
    [
      'Coordinación de Actualización Docente · Departamento de Desarrollo Académico',
      `Ciclo Institucional Evaluado: ${anio} | Fecha de emisión: ${fechaEmision}`,
    ],
    anio
  )

  // Gráfica 1: Evolución de Inscripciones y Crecimiento Acumulado
  const imgEvolucion = generarCanvasEvolucionAcumulado(historico)
  doc.addImage(imgEvolucion, 'JPEG', MARGEN_X, startY1 + 1, 188, 72, 'GRAF_EVOLUCION', 'FAST')

  // Gráfica 2: Inscripciones por Tipo de Curso por Año
  const imgTipo = generarCanvasBarrasDobles(historico, {
    clave1: 'tipoDocente',
    nombre1: 'Formación Docente',
    color1: COLOR_DOCENTE,
    clave2: 'tipoProfesional',
    nombre2: 'Actualización Profesional',
    color2: COLOR_PROFESIONAL,
    titulo: '2. Inscripciones por Tipo de Curso por Año',
    subtitulo: 'Formación Docente (Verde) vs Actualización Profesional (Ámbar)',
  })
  doc.addImage(imgTipo, 'JPEG', MARGEN_X, startY1 + 75, 188, 68, 'GRAF_TIPO', 'FAST')

  // Pie de página 1
  doc.setFontSize(8)
  doc.setTextColor(148, 163, 184)
  doc.text('Página 1 de 2 · Evolución Multianual de Capacitación · ITD / TecNM', 108, 268, { align: 'center' })

  // ---------------------------------------------------------------------------
  // PÁGINA 2: GÉNERO, COBERTURA INSTITUCIONAL Y TABLA COMPARATIVA
  // ---------------------------------------------------------------------------
  doc.addPage()

  const startY2 = await dibujarEncabezadoPDF(
    doc,
    'Indicadores por Género, Cobertura y Tabla Comparativa Multianual',
    [
      'Desglose Demográfico de Participación y Rezago Docente',
      'Instituto Tecnológico de Durango · TecNM',
    ],
    anio
  )

  // Gráfica 3: Inscripciones por Género por Año
  const imgGenero = generarCanvasBarrasDobles(historico, {
    clave1: 'hombres',
    nombre1: 'Hombres',
    color1: COLOR_HOMBRE,
    clave2: 'mujeres',
    nombre2: 'Mujeres',
    color2: COLOR_MUJER,
    titulo: '3. Inscripciones por Género por Año',
    subtitulo: 'Participación docente de Hombres (Azul) y Mujeres (Rosa)',
    height: 400,
  })
  doc.addImage(imgGenero, 'JPEG', MARGEN_X, startY2 + 1, 188, 56, 'GRAF_GENERO', 'FAST')

  // Gráfica 4: Cobertura Institucional vs Docentes Sin Participar
  const imgCobertura = generarCanvasBarrasDobles(historico, {
    clave1: 'docentesUnicos',
    nombre1: 'Participaron',
    color1: COLOR_DOCENTE,
    clave2: 'sinParticipar',
    nombre2: 'Sin Participar',
    color2: COLOR_REZAGO,
    titulo: '4. Cobertura Institucional vs Rezago Docente',
    subtitulo: 'Docentes participantes únicos (Verde) vs Docentes sin participar (Rojo)',
    height: 400,
  })
  doc.addImage(imgCobertura, 'JPEG', MARGEN_X, startY2 + 59, 188, 56, 'GRAF_COBERTURA', 'FAST')

  // Tabla Comparativa Oficial Multianual
  const startTabla = startY2 + 118
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(9)
  doc.setTextColor(27, 57, 106)
  doc.text('5. Tabla Comparativa de Estadísticas Multianuales (2022 - 2026)', MARGEN_X, startTabla)

  const cuerpoTabla = historico.map((h) => [
    h.anio,
    h.totalInscripciones,
    h.totalAcumulado,
    h.docentesUnicos,
    h.tipoDocente,
    h.tipoProfesional,
    h.hombres,
    h.mujeres,
    `${h.cobertura || 0}%`,
    h.sinParticipar,
  ])

  autoTable(doc, {
    startY: startTabla + 2,
    margin: { left: MARGEN_X, right: MARGEN_X, bottom: 20 },
    head: [[
      'Año',
      'Inscripciones',
      'Acumulado',
      'Docentes',
      'Docente',
      'Profesional',
      'Hombres',
      'Mujeres',
      'Cobertura',
      'Rezago',
    ]],
    body: cuerpoTabla,
    theme: 'grid',
    headStyles: {
      fillColor: [27, 57, 106],
      textColor: [255, 255, 255],
      fontSize: 7.5,
      halign: 'center',
    },
    styles: {
      fontSize: 7.5,
      cellPadding: 1.5,
      halign: 'center',
    },
    columnStyles: {
      0: { fontStyle: 'bold' },
      1: { fontStyle: 'bold', textColor: [27, 57, 106] },
      2: { fontStyle: 'bold', textColor: [180, 83, 9] },
    },
  })

  // Pie de página 2
  doc.setFontSize(8)
  doc.setTextColor(148, 163, 184)
  doc.text('Página 2 de 2 · Coordinación de Actualización Docente · ITD', 108, 268, { align: 'center' })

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

  // PÁGINA 1: TARJETAS KPI Y TOP CURSOS MÁS DEMANDADOS
  const startY1 = await dibujarEncabezadoPDF(
    doc,
    `Reporte Gráfico de Capacitación Docente: Ciclo ${anio}`,
    [
      `Periodo: ${tituloPeriodo || reporte.rango?.inicio + ' a ' + reporte.rango?.fin}`,
      `Fecha de emisión: ${fechaEmision} · Instituto Tecnológico de Durango`,
    ],
    anio
  )

  // 1. Tarjetas KPI
  const imgKPIs = generarCanvasMetricasPeriodo(reporte)
  doc.addImage(imgKPIs, 'JPEG', MARGEN_X, startY1 + 1, 188, 48, 'GRAF_KPIS', 'FAST')

  // 2. Cursos Más Demandados
  const imgCursos = generarCanvasBarrasHorizontales(reporte.cursosMasDemandados || [], {
    titulo: 'Cursos Más Demandados en el Periodo',
    subtitulo: 'Número de docentes registrados por asignatura',
    color: COLOR_NAVY,
  })
  doc.addImage(imgCursos, 'JPEG', MARGEN_X, startY1 + 52, 188, 70, 'GRAF_CURSOS', 'FAST')

  // 3. Participación por Departamento
  const imgDeptos = generarCanvasBarrasHorizontales(reporte.porDepartamento || [], {
    titulo: 'Participación por Departamento Académico',
    subtitulo: 'Total de inscripciones acumuladas por adscripción docente',
    color: COLOR_POS,
  })
  doc.addImage(imgDeptos, 'JPEG', MARGEN_X, startY1 + 125, 188, 70, 'GRAF_DEPTOS', 'FAST')

  // Pie de página 1
  doc.setFontSize(8)
  doc.setTextColor(148, 163, 184)
  doc.text(`Reporte Gráfico Institucional · Periodo ${anio} · ITD`, 108, 268, { align: 'center' })

  const nombreArchivo = `Reporte_Graficas_Capacitacion_ITD_${anio}.pdf`
  doc.save(nombreArchivo)
  return nombreArchivo
}
