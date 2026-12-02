// src/lib/preregistroCursoMatch.js
// Vincula un registro de `preregistro_cursos` con su curso creado en `cursos`
// para conservar el folio asignado y sincronizar fechas personalizadas.

export function normalizarTextoComparacion(texto) {
  return String(texto || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();
}

export function buscarCursoAsociado(item, cursosLista = [], convocatoriaIdPreferida = null) {
  if (!item || !Array.isArray(cursosLista) || cursosLista.length === 0) return null;

  // 1. Coincidencia directa por ID de curso guardado
  if (item.curso_id) {
    const porId = cursosLista.find((c) => c.id === item.curso_id);
    if (porId) return porId;
  }

  // 2. Coincidencia directa por folio asignado guardado
  if (item.folio_asignado) {
    const porFolio = cursosLista.find((c) => c.folio === item.folio_asignado);
    if (porFolio) return porFolio;
  }

  // 3. Coincidencia por nombre del curso + instructor (para cursos aprobados previamente)
  const nombreItem = normalizarTextoComparacion(item.curso);
  const instructorItem = normalizarTextoComparacion(item.docentes?.nombre_completo);
  if (!nombreItem) return null;

  const candidatos = cursosLista.filter((c) => {
    if (normalizarTextoComparacion(c.nombre) !== nombreItem) return false;
    if (instructorItem && c.instructor) {
      return normalizarTextoComparacion(c.instructor) === instructorItem;
    }
    return true;
  });

  if (candidatos.length === 0) return null;
  if (convocatoriaIdPreferida) {
    const enConvActiva = candidatos.find((c) => c.convocatoria_id === convocatoriaIdPreferida);
    if (enConvActiva) return enConvActiva;
  }
  return candidatos[0];
}

export function resolverFechasPreregistro(item, cursoAsociado, convocatoria) {
  const fechaInicioPeriodo =
    item?.periodo === 'PERIODO_2' ? convocatoria?.periodo2_inicio : convocatoria?.periodo1_inicio;
  const fechaFinPeriodo =
    item?.periodo === 'PERIODO_2' ? convocatoria?.periodo2_fin : convocatoria?.periodo1_fin;

  const fechaInicio =
    item?.fecha_inicio ||
    cursoAsociado?.fecha_inicio ||
    fechaInicioPeriodo ||
    null;
  const fechaFin =
    item?.fecha_fin ||
    cursoAsociado?.fecha_fin ||
    fechaFinPeriodo ||
    null;

  return { fechaInicio, fechaFin };
}
