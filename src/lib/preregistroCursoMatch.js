// src/lib/preregistroCursoMatch.js
// Vincula un registro de `preregistro_cursos` con su curso creado en `cursos`
// para conservar el folio asignado y sincronizar fechas personalizadas.

export const DEPARTAMENTOS_PREREGISTRO = [
  'DEPARTAMENTO DE CIENCIAS BÁSICAS',
  'DEPARTAMENTO DE CIENCIAS ECONÓMICO ADMINISTRATIVAS',
  'DEPARTAMENTO DE INGENIERÍAS ELÉCTRICA - ELECTRÓNICA',
  'DEPARTAMENTO DE INGENIERÍA INDUSTRIAL',
  'DEPARTAMENTO DE METAL-MECÁNICA',
  'DEPARTAMENTO DE INGENIERÍAS QUÍMICA-BIOQUÍMICA',
  'DEPARTAMENTO DE SISTEMAS Y COMPUTACION',
  'DEPARTAMENTO DE CIENCIAS DE LA TIERRA',
  'DIVISION DE ESTUDIOS DE POSGRADO E INVESTIGACION',
  'DEPARTAMENTO DE DESARROLLO ACADÉMICO',
];

export const MODALIDADES_PREREGISTRO = ['Presencial', 'Virtual', 'Mixta'];
export const HORARIOS_PREREGISTRO = ['09:00 A 15:00 HRS', '15:00 A 20:00 HRS'];
export const PREFIJOS_LUGAR_PREREGISTRO = ['AULA', 'TALLER', 'SALA', 'LABORATORIO', 'EDIFICIO DE', 'AUDIOVISUAL'];
export const CARGOS_JEFATURA_SUGERIDOS = DEPARTAMENTOS_PREREGISTRO.flatMap((d) => [
  `JEFE DEL ${d}`,
  `JEFA DEL ${d}`,
]);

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

export function buscarPreregistroPorCurso(curso, preregistrosLista = []) {
  if (!curso || !Array.isArray(preregistrosLista) || preregistrosLista.length === 0) return null;

  // 1. Vínculo directo por curso_id
  if (curso.id) {
    const porCursoId = preregistrosLista.find((p) => p.curso_id === curso.id);
    if (porCursoId) return porCursoId;
  }

  // 2. Vínculo directo por folio asignado
  if (curso.folio) {
    const porFolio = preregistrosLista.find((p) => p.folio_asignado === curso.folio);
    if (porFolio) return porFolio;
  }

  // 3. Coincidencia por nombre del curso + instructor (para cursos aprobados previamente)
  const nombreCurso = normalizarTextoComparacion(curso.nombre);
  const instructorCurso = normalizarTextoComparacion(curso.instructor);
  if (!nombreCurso) return null;

  const candidatos = preregistrosLista.filter((p) => {
    if (normalizarTextoComparacion(p.curso) !== nombreCurso) return false;
    const instructorPrereg = normalizarTextoComparacion(p.docentes?.nombre_completo);
    if (instructorCurso && instructorPrereg) {
      return instructorPrereg === instructorCurso;
    }
    return true;
  });

  if (candidatos.length === 0) return null;
  const aprobado = candidatos.find((p) => p.estado === 'aprobado');
  return aprobado || candidatos[0];
}

export function esPeriodoExtemporaneo(valor) {
  const norm = normalizarTextoComparacion(valor);
  return norm.startsWith('EXTEMPOR');
}

export function esConvocatoriaExtemporanea(conv) {
  if (!conv) return false;
  return normalizarTextoComparacion(conv.nombre).includes('EXTEMPOR');
}

export function seleccionarConvocatoriaPrincipal(convocatorias = []) {
  if (!Array.isArray(convocatorias) || convocatorias.length === 0) return null;
  const activas = convocatorias.filter((c) => c.activo !== false);
  const pool = activas.length > 0 ? activas : convocatorias;
  return (
    pool.find((c) => !esConvocatoriaExtemporanea(c) && (c.periodo1_inicio || c.periodo2_inicio)) ||
    pool.find((c) => !esConvocatoriaExtemporanea(c)) ||
    pool[0] ||
    null
  );
}

export function etiquetaPeriodoCorto(valor) {
  const norm = normalizarSemanaPeriodo(valor);
  if (norm === 'PERIODO_1') return 'Periodo 1';
  if (norm === 'PERIODO_2') return 'Periodo 2';
  if (esPeriodoExtemporaneo(norm)) return 'Extemporáneo';
  return valor || 'Sin periodo';
}

export function resolverFechasPreregistro(item, cursoAsociado, convocatoria) {
  const esExt = esPeriodoExtemporaneo(item?.periodo);
  const fechaInicioPeriodo = esExt
    ? null
    : item?.periodo === 'PERIODO_2'
      ? convocatoria?.periodo2_inicio
      : convocatoria?.periodo1_inicio;
  const fechaFinPeriodo = esExt
    ? null
    : item?.periodo === 'PERIODO_2'
      ? convocatoria?.periodo2_fin
      : convocatoria?.periodo1_fin;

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

export function normalizarSemanaPeriodo(valor) {
  const v = String(valor || '').trim();
  const upper = v.toUpperCase();
  if (upper === 'PERIODO_1' || upper === 'PERIODO 1') return 'PERIODO_1';
  if (upper === 'PERIODO_2' || upper === 'PERIODO 2') return 'PERIODO_2';
  if (esPeriodoExtemporaneo(v)) return 'Extemporáneo';
  return v;
}

export function inferirPeriodoPorFechas(fechaInicio, fechaFin, convocatoria, periodoActual = '') {
  const actualNorm = normalizarSemanaPeriodo(periodoActual);
  // Si el curso tiene un valor personalizado distinto a Periodo 1 / Periodo 2 (ej. Extemporáneo), respetarlo
  if (actualNorm && actualNorm !== 'PERIODO_1' && actualNorm !== 'PERIODO_2') {
    return actualNorm;
  }
  if (!convocatoria) return actualNorm || periodoActual;

  const ini = String(fechaInicio || '').slice(0, 10);
  const fin = String(fechaFin || '').slice(0, 10);
  if (!ini && !fin) return actualNorm || periodoActual;

  const p1Ini = String(convocatoria.periodo1_inicio || '').slice(0, 10);
  const p1Fin = String(convocatoria.periodo1_fin || '').slice(0, 10);
  const p2Ini = String(convocatoria.periodo2_inicio || '').slice(0, 10);
  const p2Fin = String(convocatoria.periodo2_fin || '').slice(0, 10);

  if (ini) {
    const dentroP1 = Boolean(p1Ini && ini >= p1Ini && (!p1Fin || ini <= p1Fin) && (!fin || !p1Fin || fin <= p1Fin));
    const dentroP2 = Boolean(p2Ini && ini >= p2Ini && (!p2Fin || ini <= p2Fin) && (!fin || !p2Fin || fin <= p2Fin));
    if (dentroP2 && !dentroP1) return 'PERIODO_2';
    if (dentroP1 && !dentroP2) return 'PERIODO_1';

    const iniEnP1 = Boolean(p1Ini && ini >= p1Ini && (!p1Fin || ini <= p1Fin));
    const iniEnP2 = Boolean(p2Ini && ini >= p2Ini && (!p2Fin || ini <= p2Fin));
    if (iniEnP2 && !iniEnP1) return 'PERIODO_2';
    if (iniEnP1 && !iniEnP2) return 'PERIODO_1';

    if (p2Ini && (!p1Fin || p2Ini > p1Fin) && ini >= p2Ini) return 'PERIODO_2';
    if (p1Ini && p2Ini && p1Ini < p2Ini && ini >= p1Ini && ini < p2Ini) return 'PERIODO_1';
  }

  if (fin) {
    const finEnP2 = Boolean(p2Ini && fin >= p2Ini && (!p2Fin || fin <= p2Fin));
    const finEnP1 = Boolean(p1Ini && fin >= p1Ini && (!p1Fin || fin <= p1Fin));
    if (finEnP2 && !finEnP1 && (!ini || ini >= p2Ini)) return 'PERIODO_2';
    if (finEnP1 && !finEnP2) return 'PERIODO_1';
  }

  return actualNorm || periodoActual;
}

export function calcularFoliosLibres(cursosLista = [], anio) {
  const anioStr = String(anio || new Date().getFullYear());
  const usados = new Set();
  const ocupadosPorNum = {};
  let maxN = 0;

  for (const c of cursosLista) {
    const match = String(c?.folio || '').trim().match(/^TNM-054-(\d+)-(\d{4})$/i);
    if (!match || match[2] !== anioStr) continue;
    const num = parseInt(match[1], 10);
    if (!Number.isNaN(num) && num > 0) {
      usados.add(num);
      ocupadosPorNum[num] = c;
      if (num > maxN) maxN = num;
    }
  }

  const huecos = [];
  for (let k = 1; k < maxN; k += 1) {
    if (!usados.has(k)) {
      huecos.push(`TNM-054-${String(k).padStart(2, '0')}-${anioStr}`);
    }
  }

  const siguienteNuevo = `TNM-054-${String(maxN + 1).padStart(2, '0')}-${anioStr}`;
  return { huecos, siguienteNuevo, usados, ocupadosPorNum, maxN };
}
