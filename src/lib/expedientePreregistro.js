// src/lib/expedientePreregistro.js
// Une en un solo PDF listo para imprimir los 4 documentos del expediente de un curso:
// 1. Oficio de Registro
// 2. Criterios de Evaluación del Instructor (ITD-AD-FO-06)
// 3. CVU del Instructor (Storage)
// 4. Ficha Técnica del Curso (Storage)

import { PDFDocument } from 'pdf-lib';
import { supabase } from './supabaseClient';
import { descargarOficioRegistro } from './oficio';
import { descargarCriteriosInstructor } from './criteriosInstructor';

async function descargarBytesStorage(registroId, nombreArchivo) {
  try {
    const { data, error } = await supabase.storage
      .from('documentos_preregistro')
      .download(`${registroId}/${nombreArchivo}`);
    if (error || !data) return null;
    return await data.arrayBuffer();
  } catch {
    return null;
  }
}

export async function imprimirExpedienteCompletoPDF({
  item,
  evaluacion = null,
  convocatoria = null,
  folio = null,
  modo = 'abrir', // 'abrir' | 'descargar'
}) {
  if (!item?.id) {
    throw new Error('No se encontró el registro del curso.');
  }

  const piezas = [];
  const nombresIncluidos = [];
  const omitidos = [];

  // 1. Oficio de Registro
  if (item.oficio_no) {
    try {
      const bytesOficio = await descargarOficioRegistro(
        { ...item, retornarBytes: true },
        convocatoria
      );
      if (bytesOficio) {
        piezas.push({ nombre: 'Oficio de Registro', bytes: bytesOficio });
      }
    } catch (e) {
      console.warn('No se pudo generar Oficio de Registro:', e);
      omitidos.push('Oficio de Registro');
    }
  } else {
    omitidos.push('Oficio de Registro (sin número de oficio)');
  }

  // 2. Criterios de Evaluación del Instructor
  if (evaluacion) {
    try {
      const bytesCriterios = await descargarCriteriosInstructor({
        ...evaluacion,
        curso_nombre: evaluacion.curso_nombre || item.curso,
        instructor_nombre: evaluacion.instructor_nombre || item.docentes?.nombre_completo,
        jefe_departamento: evaluacion.jefe_departamento || item.nombre_jefe,
        cargo_evaluador: evaluacion.cargo_evaluador || item.jefatura_cargo,
        retornarBytes: true,
      });
      if (bytesCriterios) {
        piezas.push({ nombre: 'Criterios de Evaluación', bytes: bytesCriterios });
      }
    } catch (e) {
      console.warn('No se pudo generar Criterios de Evaluación:', e);
      omitidos.push('Criterios de Evaluación');
    }
  } else {
    omitidos.push('Criterios de Evaluación (pendiente)');
  }

  // 3 y 4. CVU y Ficha Técnica desde Storage
  const [bytesCvu, bytesFicha] = await Promise.all([
    descargarBytesStorage(item.id, '1_cvu_instructor.pdf'),
    descargarBytesStorage(item.id, '2_ficha_tecnica.pdf'),
  ]);

  if (bytesCvu) {
    piezas.push({ nombre: 'CVU del Instructor', bytes: bytesCvu });
  } else {
    omitidos.push('CVU del Instructor');
  }

  if (bytesFicha) {
    piezas.push({ nombre: 'Ficha Técnica', bytes: bytesFicha });
  } else {
    omitidos.push('Ficha Técnica');
  }

  if (piezas.length === 0) {
    throw new Error('No se encontraron documentos PDF disponibles para este curso.');
  }

  const pdfUnificado = await PDFDocument.create();

  for (const pieza of piezas) {
    try {
      const srcDoc = await PDFDocument.load(pieza.bytes, { ignoreEncryption: true });
      const indices = srcDoc.getPageIndices();
      const paginas = await pdfUnificado.copyPages(srcDoc, indices);
      paginas.forEach((p) => pdfUnificado.addPage(p));
      nombresIncluidos.push(pieza.nombre);
    } catch (e) {
      console.warn(`No se pudo combinar "${pieza.nombre}":`, e);
      omitidos.push(`${pieza.nombre} (PDF protegido o incompatible)`);
    }
  }

  if (pdfUnificado.getPageCount() === 0) {
    throw new Error('No fue posible combinar las páginas de los PDFs del expediente.');
  }

  const finalBytes = await pdfUnificado.save();
  const blob = new Blob([finalBytes], { type: 'application/pdf' });
  const blobUrl = URL.createObjectURL(blob);

  const etiquetaArchivo = (folio || item.curso || 'Expediente')
    .replace(/[^a-zA-Z0-9_-áéíóúñÑ ]/g, '_')
    .trim()
    .slice(0, 50);
  const nombreDescarga = `Expediente_${etiquetaArchivo}.pdf`;

  if (modo === 'descargar') {
    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = nombreDescarga;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(blobUrl), 60000);
  } else {
    const ventana = window.open(blobUrl, '_blank');
    if (!ventana) {
      // Fallback si el navegador bloqueó la ventana emergente
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = nombreDescarga;
      document.body.appendChild(a);
      a.click();
      a.remove();
    }
    setTimeout(() => URL.revokeObjectURL(blobUrl), 120000);
  }

  return {
    totalIncluidos: nombresIncluidos.length,
    nombresIncluidos,
    omitidos,
  };
}
