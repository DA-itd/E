import jsPDF from 'jspdf'
import autoTable from 'jspdf-autotable'

const BASE = import.meta.env.BASE_URL?.endsWith('/') ? import.meta.env.BASE_URL : `${import.meta.env.BASE_URL || '/'}`

// Rutas locales y remotas con múltiples respaldos para asegurar que carguen siempre
const RUTAS_LOGO_TECNM = [
  `${BASE}logos/logo-tecnm.jpg`,
  `/logos/logo-tecnm.jpg`,
  'https://raw.githubusercontent.com/DA-itd/E/main/public/logos/logo-tecnm.jpg',
  'https://raw.githubusercontent.com/DA-itd/E/main/public/logos/logo-tecnm.png',
  'https://raw.githubusercontent.com/DA-itd/E/main/LOGO_tecnm.jpg',
]

const RUTAS_LOGO_ITD = [
  `${BASE}logo_itdurango.png`,
  `/logo_itdurango.png`,
  'https://raw.githubusercontent.com/DA-itd/E/main/public/logo_itdurango.png',
  'https://raw.githubusercontent.com/DA-itd/E/main/logo_itdurango.png',
  'https://github.com/DA-itd/E/blob/main/logo_itdurango.png?raw=true',
]

let cacheLogoTecnm = null
let cacheLogoItd = null

async function cargarImagenBase64(rutas) {
  const lista = Array.isArray(rutas) ? rutas : [rutas]
  for (const url of lista) {
    if (!url) continue
    try {
      const res = await fetch(url)
      if (res && res.ok) {
        const blob = await res.blob()
        if (blob.size > 100) {
          return await new Promise((resolve, reject) => {
            const reader = new FileReader()
            reader.onloadend = () => resolve(reader.result)
            reader.onerror = reject
            reader.readAsDataURL(blob)
          })
        }
      }
    } catch {
      // Probar siguiente alternativa silenciosamente
    }
  }
  return null
}

/**
 * Genera y descarga el Kardex (historial de cursos) en PDF para el docente
 * con ambos logos oficiales (TecNM a la izquierda e ITD a la derecha).
 *
 * Opciones opcionales (retrocompatibles):
 * - titulo: título principal del reporte (ej. 'HISTORIAL DE CURSOS')
 * - subtitulo: texto descriptivo opcional debajo del docente
 * - incluirEstatus: boolean — agrega columna "Estatus" (usado por Superadministrador)
 * - sufijoArchivo: sufijo para el nombre del archivo PDF
 */
export async function descargarKardexPDF(docente, cursos, opciones = {}) {
  const {
    titulo = 'HISTORIAL DE CURSOS',
    subtitulo = '',
    incluirEstatus = false,
    sufijoArchivo = '',
  } = opciones || {}

  const doc = new jsPDF('p', 'mm', 'letter')
  const pageWidth = doc.internal.pageSize.getWidth()

  // 1. Cargar ambos logotipos con caché
  if (!cacheLogoTecnm) {
    cacheLogoTecnm = await cargarImagenBase64(RUTAS_LOGO_TECNM)
  }
  if (!cacheLogoItd) {
    cacheLogoItd = await cargarImagenBase64(RUTAS_LOGO_ITD)
  }

  // 2. Dibujar Logo TecNM (Izquierda)
  if (cacheLogoTecnm) {
    try {
      const formatoTecnm = cacheLogoTecnm.includes('image/png') ? 'PNG' : 'JPEG'
      doc.addImage(cacheLogoTecnm, formatoTecnm, 14, 8, 32, 14)
    } catch (e) {
      console.warn('Error al dibujar logo TecNM en Kardex:', e)
    }
  }

  // 3. Dibujar Logo ITD (Derecha)
  if (cacheLogoItd) {
    try {
      const formatoItd = cacheLogoItd.includes('image/jpeg') ? 'JPEG' : 'PNG'
      doc.addImage(cacheLogoItd, formatoItd, pageWidth - 33, 6, 19, 22.5)
    } catch (e) {
      console.warn('Error al dibujar logo ITD en Kardex:', e)
    }
  }

  // 4. Encabezados institucionales centrados
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(14)
  doc.setTextColor(27, 57, 106)
  doc.text('INSTITUTO TECNOLÓGICO DE DURANGO', pageWidth / 2, 17, { align: 'center' })

  doc.setFontSize(10)
  doc.setFont('helvetica', 'normal')
  doc.setTextColor(100)
  doc.text('Coordinación de Actualización Docente', pageWidth / 2, 23, { align: 'center' })

  doc.setFontSize(12.5)
  doc.setFont('helvetica', 'bold')
  doc.setTextColor(128, 0, 0)
  doc.text(titulo, pageWidth / 2, 32, { align: 'center' })

  // Línea divisoria decorativa
  doc.setDrawColor(27, 57, 106)
  doc.setLineWidth(0.5)
  doc.line(14, 35, pageWidth - 14, 35)

  // 5. Datos del docente
  doc.setTextColor(0)
  doc.setFontSize(9)
  doc.setFont('helvetica', 'bold')
  doc.text('Docente:', 14, 42)
  doc.setFont('helvetica', 'normal')
  doc.text(docente.nombre_completo || 'No especificado', 33, 42)

  const hoy = new Date().toLocaleDateString('es-MX', { year: 'numeric', month: 'long', day: 'numeric' })
  doc.setFont('helvetica', 'bold')
  doc.text('Fecha de emisión:', 14, 47)
  doc.setFont('helvetica', 'normal')
  doc.text(hoy, 48, 47)

  let startY = 52
  if (subtitulo) {
    doc.setFont('helvetica', 'italic')
    doc.setFontSize(8.5)
    doc.setTextColor(80)
    doc.text(subtitulo, 14, 52)
    startY = 56
  }

  // 6. Tabla de cursos
  const head = incluirEstatus
    ? [['Año', 'Folio', 'Curso', 'Fechas', 'Hrs', 'Tipo', 'Depto. Origen', 'Estatus']]
    : [['Año', 'Folio', 'Curso', 'Fechas', 'Hrs', 'Tipo', 'Depto. Origen']]

  const emptyRow = incluirEstatus
    ? ['N/A', 'N/A', 'Sin cursos registrados', 'N/A', 'N/A', 'N/A', 'N/A', '—']
    : ['N/A', 'N/A', 'Sin cursos registrados', 'N/A', 'N/A', 'N/A', 'N/A']

  const tableBody =
    cursos.length > 0
      ? cursos.map((c) => {
          const base = [
            c.anio || 'N/A',
            c.folio || 'N/A',
            c.curso || 'N/A',
            c.fechas || 'N/A',
            c.horas || 'N/A',
            c.tipo || 'N/A',
            c.departamento || 'N/A',
          ]
          if (incluirEstatus) {
            base.push(c.estatusEtiqueta || (c.estado === 'cancelado' ? 'Cancelado / Baja' : 'Terminó satisfactoriamente'))
          }
          return base
        })
      : [emptyRow]

  const columnStyles = incluirEstatus
    ? {
        0: { cellWidth: 11, halign: 'center', fontStyle: 'bold' },
        1: { cellWidth: 22, fontStyle: 'bold' },
        2: { cellWidth: 'auto' },
        3: { cellWidth: 23 },
        4: { cellWidth: 9, halign: 'center' },
        5: { cellWidth: 18, halign: 'center' },
        6: { cellWidth: 26, halign: 'left' },
        7: { cellWidth: 28, halign: 'center', fontStyle: 'bold' },
      }
    : {
        0: { cellWidth: 12, halign: 'center', fontStyle: 'bold' },
        1: { cellWidth: 25, fontStyle: 'bold' },
        2: { cellWidth: 'auto' },
        3: { cellWidth: 25 },
        4: { cellWidth: 10, halign: 'center' },
        5: { cellWidth: 20, halign: 'center' },
        6: { cellWidth: 30, halign: 'left' },
      }

  autoTable(doc, {
    head,
    body: tableBody,
    startY,
    theme: 'striped',
    headStyles: { fillColor: [27, 57, 106], textColor: 255, fontSize: 8, halign: 'center' },
    styles: { fontSize: 7, cellPadding: 1.8, overflow: 'linebreak' },
    columnStyles,
    didParseCell(data) {
      if (!incluirEstatus || data.section !== 'body' || data.column.index !== 7) return
      const txt = String(data.cell.raw || '').toLowerCase()
      if (txt.includes('satisfactoriamente')) {
        data.cell.styles.textColor = [22, 101, 52] // verde oscuro
      } else if (txt.includes('cancelado') || txt.includes('no terminó') || txt.includes('sin acreditar')) {
        data.cell.styles.textColor = [153, 27, 27] // rojo/guinda
      } else if (txt.includes('en curso') || txt.includes('pendiente')) {
        data.cell.styles.textColor = [146, 64, 14] // ámbar
      }
    },
  })

  // Pie de página en todas las páginas
  const pageCount = doc.internal.getNumberOfPages()
  for (let p = 1; p <= pageCount; p += 1) {
    doc.setPage(p)
    doc.setFontSize(8)
    doc.setTextColor(150)
    doc.text(`Página ${p} de ${pageCount}`, pageWidth / 2, doc.internal.pageSize.getHeight() - 10, { align: 'center' })
  }

  const nombreSanitizado = (docente.nombre_completo || 'docente').replace(/\s+/g, '_')
  doc.save(`Kardex_${nombreSanitizado}${sufijoArchivo}.pdf`)
}
