import { supabase } from './supabaseClient.js'
import { canonizarDepartamento } from './reportes.js'
import { esConvocatoriaExtemporanea, seleccionarConvocatoriaPrincipal } from './preregistroCursoMatch.js'

export const ITD_DEPARTAMENTOS_CATALOGO = [
  'DEPARTAMENTO DE SISTEMAS Y COMPUTACION',
  'DEPARTAMENTO DE CIENCIAS DE LA TIERRA',
  'DEPARTAMENTO DE INGENIERÍA INDUSTRIAL',
  'DEPARTAMENTO DE INGENIERÍAS ELÉCTRICA - ELECTRÓNICA',
  'DEPARTAMENTO DE CIENCIAS ECONÓMICO ADMINISTRATIVAS',
  'DEPARTAMENTO DE METAL-MECÁNICA',
  'DEPARTAMENTO DE INGENIERÍAS QUÍMICA-BIOQUÍMICA',
  'DEPARTAMENTO DE CIENCIAS BÁSICAS',
  'DEPARTAMENTO DE DESARROLLO ACADÉMICO',
  'DIVISION DE ESTUDIOS DE POSGRADO E INVESTIGACION',
]

export const ESTADISTICAS_ESTATICAS_ITD = {
  totalCursosCatalogo: 394,
  cursosTipoProfesional: 284,
  cursosTipoDocente: 110,
  totalEncuestas: 616,
  plantillaTotal: 340,
  docentesParticipantes: 248,
  docentesSinParticipar: 92,
  porcentajeParticipacion: 72.9,
  porcentajeRezago: 27.1,
  generoPlantilla: {
    hombres: 194,
    mujeres: 146,
    porcentajeHombres: 57.1,
    porcentajeMujeres: 42.9,
  },
  generoParticipantes: {
    hombres: 134,
    mujeres: 114,
    porcentajeHombres: 54.0,
    porcentajeMujeres: 46.0,
  },
  satisfaccionPromedioEncuestas: 4.72,
  impactoEnAulaPromedio: 4.76,
  rankingEncuestasDeptos: [
    { nombre: 'DEPARTAMENTO DE CIENCIAS DE LA TIERRA', total: 111, porcentaje: 18.0 },
    { nombre: 'DEPARTAMENTO DE INGENIERÍAS ELÉCTRICA - ELECTRÓNICA', total: 90, porcentaje: 14.6 },
    { nombre: 'DEPARTAMENTO DE CIENCIAS ECONÓMICO ADMINISTRATIVAS', total: 82, porcentaje: 13.3 },
    { nombre: 'DEPARTAMENTO DE SISTEMAS Y COMPUTACION', total: 78, porcentaje: 12.7 },
    { nombre: 'DEPARTAMENTO DE INGENIERÍA INDUSTRIAL', total: 68, porcentaje: 11.0 },
    { nombre: 'DEPARTAMENTO DE DESARROLLO ACADÉMICO', total: 64, porcentaje: 10.4 },
    { nombre: 'DEPARTAMENTO DE METAL-MECÁNICA', total: 52, porcentaje: 8.4 },
    { nombre: 'DEPARTAMENTO DE INGENIERÍAS QUÍMICA-BIOQUÍMICA', total: 41, porcentaje: 6.7 },
    { nombre: 'DEPARTAMENTO DE CIENCIAS BÁSICAS', total: 30, porcentaje: 4.9 },
  ],
  rankingCursosDeptos: [
    { nombre: 'DEPARTAMENTO DE CIENCIAS DE LA TIERRA', total: 43 },
    { nombre: 'DEPARTAMENTO DE SISTEMAS Y COMPUTACION', total: 49 },
    { nombre: 'DEPARTAMENTO DE INGENIERÍA INDUSTRIAL', total: 34 },
    { nombre: 'DEPARTAMENTO DE METAL-MECÁNICA', total: 26 },
    { nombre: 'DEPARTAMENTO DE INGENIERÍAS ELÉCTRICA - ELECTRÓNICA', total: 23 },
    { nombre: 'DEPARTAMENTO DE CIENCIAS ECONÓMICO ADMINISTRATIVAS', total: 21 },
    { nombre: 'DEPARTAMENTO DE DESARROLLO ACADÉMICO', total: 21 },
    { nombre: 'DEPARTAMENTO DE CIENCIAS BÁSICAS', total: 18 },
  ],
  historicoMultianual: [
    { anio: '2022', totalInscripciones: 240, totalAcumulado: 240, docentesUnicos: 180, tipoDocente: 150, tipoProfesional: 90, hombres: 102, mujeres: 78, sinParticipar: 160 },
    { anio: '2023', totalInscripciones: 310, totalAcumulado: 550, docentesUnicos: 220, tipoDocente: 190, tipoProfesional: 120, hombres: 124, mujeres: 96, sinParticipar: 120 },
    { anio: '2024', totalInscripciones: 420, totalAcumulado: 970, docentesUnicos: 280, tipoDocente: 260, tipoProfesional: 160, hombres: 158, mujeres: 122, sinParticipar: 60 },
    { anio: '2025', totalInscripciones: 480, totalAcumulado: 1450, docentesUnicos: 320, tipoDocente: 290, tipoProfesional: 190, hombres: 181, mujeres: 139, sinParticipar: 20 },
    { anio: '2026', totalInscripciones: 390, totalAcumulado: 1840, docentesUnicos: 270, tipoDocente: 240, tipoProfesional: 150, hombres: 152, mujeres: 118, sinParticipar: 70 },
  ],
  convocatoriaActual: {
    nombre: 'ENERO 2027 (Intersemestral)',
    periodo1: '11 al 15 de enero de 2027',
    periodo2: '18 al 22 de enero de 2027',
    horarioGeneral: '09:00 a 15:00 hrs / 15:00 a 20:00 hrs (30 horas curriculares)',
    modalidad: 'Presencial, Virtual o Mixta según aula asignada',
  },
}

/**
 * Guía completa y actualizada de la plataforma de Actualización Docente ITD.
 * Se comparte entre el servidor (Gemini) y el motor local para responder cualquier duda sobre la app.
 */
export const GUIA_COMPLETA_APP_ITD = `CONOCIMIENTO COMPLETO DE LA APLICACIÓN "ACTUALIZACIÓN DOCENTE ITD" (TecNM - Instituto Tecnológico de Durango):

1. ACCESO E INICIO DE SESIÓN:
   - Solo se permite el acceso con correo institucional @itdurango.edu.mx.
   - Si el correo inicia sesión pero no aparece dado de alta en el catálogo de docentes, el usuario debe contactar a la Coordinación de Actualización Docente para ser registrado en "Gestión de Docentes".
   - REGISTRO PARA PARTICIPANTES EXTERNOS (OTROS ESTADOS / FUERA DEL ITD): Cuando la Coordinación habilita el registro externo en "Convocatorias y Cursos" y activa al menos un curso específico, aparece un botón debajo del acceso con Google ("Registro participantes externos (fuera del ITD)") que permite inscribirse sin autenticarse, capturando sus datos completos e institución/estado de procedencia; rechaza estrictamente cualquier correo @itdurango.edu.mx.
   - En la pantalla de inicio de sesión existe el botón público "Validar constancia" para verificar autenticidad por folio o QR sin iniciar sesión.

2. MENÚ PRINCIPAL:
   - Muestra tarjetas de actividad personal del docente (cursos realizados, constancias disponibles, horas acumuladas y cobertura), avisos institucionales, cintillo conmemorativo del mes, selector de modo Día/Noche, botón de "Otros años" (https://da-itd.github.io/B) y acceso al asistente AIBot.
   - Secciones para docentes: "Inscripción a Cursos", "Historial de Cursos", "Descarga de Constancias" y "Preregistro de Curso".
   - Secciones para administradores: "Panel de Administración" y acceso directo a "Análisis de Encuestas".

3. INSCRIPCIÓN A CURSOS Y "MIS CURSOS":
   - Flujo en 4 pasos: 1) Datos Personales (se confirman una vez por convocatoria vigente), 2) Selección de Cursos, 3) Confirmación, 4) Finalización.
   - Solo se muestran cursos publicados (status = 'activo') de la convocatoria regular vigente. Los cursos en borrador o dirigidos/extemporáneos no aparecen en inscripción abierta.
   - Cupo estándar por curso: 30 lugares. El sistema valida automáticamente que no haya empalme de horarios/fechas entre cursos seleccionados.
   - En la pestaña "Mis cursos" el docente ve sus inscripciones vigentes, su folio personal (TNM-054-...), puede cancelar su inscripción o inscribirse a otro curso.

4. PREREGISTRO DE CURSO Y CONVOCATORIAS EXTEMPORÁNEAS:
   - Sirve para que docentes o instructores propongan un curso nuevo para impartir.
   - Modalidad Regular: se elige Periodo 1 o Periodo 2 de la convocatoria activa, nombre del curso, objetivo, horario (09:00 A 15:00 HRS o 15:00 A 20:00 HRS), horas, modalidad (Presencial/Virtual/Mixta), lugar (debe iniciar con AULA, TALLER, SALA, LABORATORIO, EDIFICIO DE o AUDIOVISUAL), departamento destino, jefe/a de departamento y No. de Oficio.
   - Modalidad Extemporánea (Cursos Dirigidos): mediante el botón "Proponer Extemporáneo" se registran cursos impartidos fuera del periodo regular (por ejemplo noviembre o diciembre) que administrativamente se integran al periodo inmediato siguiente (ej. Enero 2027). Al aprobarse, quedan como cursos dirigidos sin publicarse en la inscripción general.
   - Expediente de 4 documentos por propuesta:
     1) Oficio de Registro (generado automáticamente en PDF; editable con "Editar oficio").
     2) Criterios de Evaluación del Instructor (cuestionario obligatorio dentro de la propuesta).
     3) CVU del Instructor (archivo PDF máximo 3 MB).
     4) Ficha Técnica (archivo PDF máximo 3 MB).
   - Incluye plantillas descargables en blanco de CVU y Ficha Técnica, y el botón "Imprimir todos (4 docs)" que abre una vista previa unificada en pantalla (compatible con Safari/macOS sin bloqueos de popups) para imprimir, abrir o descargar.

5. DESCARGA DE CONSTANCIAS, RECONOCIMIENTOS Y ENCUESTA DE OPINIÓN:
   - REGLA DE PERIODOS: En el módulo "Descarga de Constancias" ÚNICAMENTE aparecen las constancias y reconocimientos de **Agosto 2026 en adelante**.
   - Los periodos anteriores (**Enero 2026, 2025, 2024 y previos**) utilizaban un formato oficial distinto y se consultan/descargan exclusivamente en el repositorio histórico externo: https://da-itd.github.io/B (botón "Ir a constancias de otros años"). También pueden consultarse en el Kardex dentro de "Historial de Cursos".
   - Cada periodo a partir de Agosto 2026 conserva su propio diseño/plantilla (por ejemplo Agosto 2026 vs Enero 2027) e incluye código QR oficial de verificación.
   - REGLA DE ENCUESTA DE OPINIÓN: Para el periodo de Agosto 2026, la descarga está habilitada directamente teniendo la asistencia aprobada (la encuesta es opcional). A partir del siguiente periodo (Enero 2027 en adelante), será obligatorio tener asistencia aprobada Y encuesta de opinión contestada para desbloquear la descarga.
   - RECONOCIMIENTOS DE INSTRUCTOR: Quienes impartieron un curso concluido (Agosto 2026 en adelante) ven la sección "Tus Reconocimientos como Instructor" al final de "Descarga de Constancias".

6. HISTORIAL DE CURSOS Y KARDEX:
   - En "Historial de Cursos" se muestran todos los cursos registrados del docente (activos e históricos multianuales) y se puede descargar el Kardex oficial en PDF.

7. VALIDADOR OFICIAL DE CONSTANCIAS (QR / FOLIO):
   - Escaneando el código QR de una constancia/reconocimiento (?validar=FOLIO) o abriendo el validador (#validar) desde el Login se verifica la autenticidad pública de cualquier folio (TNM-054-...).

8. PANEL DE ADMINISTRACIÓN (según permisos asignados; "Administradores" es exclusivo de SuperAdmin):
   - Asistencia y Asistencia (periodos anteriores): validación de asistencia aprobada de participantes.
   - Preregistro: revisión de propuestas, edición de oficio, expediente de 4 docs y botón "Aprobar y crear curso" con sugerencia automática de folio y recuperación de folios liberados.
   - Convocatorias y cursos: alta/edición de convocatorias regulares y extemporáneas, publicación de cursos (borrador vs activo), gestión de inscritos, recuperación del último curso eliminado y liberación de folios al borrar un curso.
   - Buscar docente: consulta de historial, Kardex y emisión directa de constancias/reconocimientos.
   - Constancias (cualquier docente): descarga sin restricción de periodo para soporte administrativo.
   - Reportes: gráficas multianuales (2022–2026+) y descarga del reporte oficial "Evolución y Gráficas (PDF)" (exclusivo de administradores).
   - Análisis de Encuestas, Reporte RH (incluye descarga masiva en ZIP), Programa Institucional, Proyectos Docencia, Avisos (banners globales), Respaldo y Limpieza, Gestión de Docentes, Gestión de Formatos (subir/administrar plantillas) y Recordatorios (WhatsApp).`;

function normalizarTexto(texto) {
  return String(texto || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
}

function esAprobado(val) {
  if (val === true || val === 1) return true
  const s = String(val ?? '').toLowerCase().trim()
  return s === 'true' || s === 'si' || s === 'sí' || s === '1' || s === 'aprobada' || s === 'acreditada'
}

function formatearPeriodoConvocatoria(conv) {
  if (!conv) return 'Sin fechas definidas'
  const partes = []
  if (conv.periodo1_inicio && conv.periodo1_fin) {
    partes.push(`Periodo 1: ${conv.periodo1_inicio} al ${conv.periodo1_fin}`)
  }
  if (conv.periodo2_inicio && conv.periodo2_fin) {
    partes.push(`Periodo 2: ${conv.periodo2_inicio} al ${conv.periodo2_fin}`)
  }
  if (partes.length === 0 && (conv.fecha_inicio || conv.fecha_fin)) {
    partes.push(`${conv.fecha_inicio || ''} al ${conv.fecha_fin || ''}`.trim())
  }
  return partes.join(' | ') || 'Sin fechas definidas'
}

function construirResumenParaIA({
  convocatoriaActiva,
  convocatoriasExtemporaneas,
  cursos,
  cursosActivos,
  conteoTipo,
  totalEncuestas,
  cursosPorDepto,
  misCursos,
  misPreregistros,
  misHistorialesCount,
  docente,
}) {
  const lineas = []
  lineas.push(`FECHA ACTUAL DEL SISTEMA: ${new Date().toISOString().slice(0, 10)}`)

  if (convocatoriaActiva) {
    lineas.push(
      `CONVOCATORIA REGULAR ACTIVA EN SUPABASE: "${convocatoriaActiva.nombre}" (${formatearPeriodoConvocatoria(convocatoriaActiva)})`
    )
  } else {
    lineas.push('CONVOCATORIA REGULAR ACTIVA EN SUPABASE: Ninguna marcada como activa en este momento.')
  }

  if (convocatoriasExtemporaneas.length > 0) {
    lineas.push(
      `CONVOCATORIAS EXTEMPORÁNEAS ACTIVAS (${convocatoriasExtemporaneas.length}): ` +
        convocatoriasExtemporaneas.map((c) => `"${c.nombre}" (${formatearPeriodoConvocatoria(c)})`).join('; ')
    )
  } else {
    lineas.push('CONVOCATORIAS EXTEMPORÁNEAS ACTIVAS: Ninguna en este momento.')
  }

  lineas.push(
    `CURSOS EN BASE DE DATOS ACTUAL: ${cursos.length} cursos registrados (${cursosActivos.length} publicados/activos para inscripción, ${cursos.length - cursosActivos.length} en borrador/dirigidos). Distribución actual: ${conteoTipo.Docente || 0} Docente, ${conteoTipo.Profesional || 0} Profesional. Encuestas registradas en vista: ${totalEncuestas}.`
  )

  if (cursosActivos.length > 0) {
    const muestra = cursosActivos.slice(0, 25).map((c) => {
      const convNombre = c.convocatorias?.nombre ? ` [${c.convocatorias.nombre}]` : ''
      return `- ${c.nombre} | Depto: ${c.departamento || 'General'} | Tipo: ${c.tipo || 'N/A'} | ${c.fecha_inicio || ''} a ${c.fecha_fin || ''} | ${c.horario || ''} | Instructor: ${c.instructor || 'Por asignar'}${convNombre}`
    })
    lineas.push(`MUESTRA DE CURSOS PUBLICADOS ACTUALMENTE (${cursosActivos.length} total):\n${muestra.join('\n')}`)
  }

  const resumenDeptos = Object.entries(cursosPorDepto)
    .map(([depto, arr]) => `${depto}: ${arr.length}`)
    .slice(0, 12)
  if (resumenDeptos.length > 0) {
    lineas.push(`CURSOS POR DEPARTAMENTO EN BD: ${resumenDeptos.join(' | ')}`)
  }

  if (docente) {
    lineas.push(`DOCENTE EN SESIÓN: ${docente.nombre_completo || ''} (${docente.email || ''}), Depto: ${docente.departamento || 'N/A'}`)
    if (misCursos.length > 0) {
      lineas.push(
        `INSCRIPCIONES DEL DOCENTE EN SESIÓN (${misCursos.length}): ` +
          misCursos
            .map((i) => `"${i.cursos?.nombre || 'Curso'}" (Folio: ${i.folio_personal || 'N/A'}, Estado: ${i.estado || 'activo'}, Asistencia aprobada: ${esAprobado(i.asistencia_aprobada) ? 'Sí' : 'Pendiente'}, Fechas: ${i.cursos?.fecha_inicio || ''} al ${i.cursos?.fecha_fin || ''})`)
            .join('; ')
      )
    } else {
      lineas.push('INSCRIPCIONES DEL DOCENTE EN SESIÓN: 0 inscripciones activas en la tabla actual.')
    }

    if (misPreregistros.length > 0) {
      lineas.push(
        `PREREGISTROS PROPUESTOS POR EL DOCENTE (${misPreregistros.length}): ` +
          misPreregistros.map((p) => `"${p.curso}" (Estado: ${p.estado || 'pendiente'}, Periodo: ${p.periodo || 'N/A'})`).join('; ')
      )
    }
    lineas.push(`REGISTROS HISTÓRICOS DEL DOCENTE (inscripciones_historial): ${misHistorialesCount}`)
  }

  return lineas.join('\n')
}

/**
 * Consulta la base de datos de Supabase en vivo para obtener convocatorias, cursos,
 * estadísticas reales y contexto personal del usuario en sesión.
 */
export async function obtenerConocimientoEnVivo(docente = null, _esAdmin = false) {
  try {
    const promesas = [
      supabase
        .from('cursos')
        .select('id, nombre, folio, instructor, departamento, fecha_inicio, fecha_fin, horas, horario, tipo, cupo_max, status, lugar, convocatoria_id, convocatorias(id, nombre, mes, anio, activo)')
        .order('fecha_inicio', { ascending: false })
        .limit(600),
      supabase
        .from('convocatorias')
        .select('*')
        .order('fecha_inicio', { ascending: false })
        .limit(20),
      supabase
        .from('vw_encuesta_base')
        .select('departamento, tipo_curso, genero')
        .limit(1000),
    ]

    if (docente?.id) {
      promesas.push(
        supabase
          .from('inscripciones')
          .select('id, estado, folio_personal, fecha_descarga, asistencia_aprobada, cursos(id, nombre, fecha_inicio, fecha_fin, horas, horario, tipo, departamento, convocatorias(nombre, mes, anio))')
          .eq('docente_id', docente.id)
          .neq('estado', 'cancelado')
          .order('fecha_inscripcion', { ascending: false })
      )
      promesas.push(
        supabase
          .from('preregistro_cursos')
          .select('id, curso, estado, periodo, fecha_inicio, fecha_fin, horario, oficio_no, folio_asignado, created_at')
          .eq('docente_id', docente.id)
          .order('created_at', { ascending: false })
      )
    } else {
      promesas.push(Promise.resolve({ data: [] }))
      promesas.push(Promise.resolve({ data: [] }))
    }

    if (docente?.email) {
      promesas.push(
        supabase
          .from('inscripciones_historial')
          .select('id, curso, anio, folio_personal, fecha_curso_texto', { count: 'exact' })
          .ilike('email', String(docente.email).trim())
      )
    } else {
      promesas.push(Promise.resolve({ data: [], count: 0 }))
    }

    const [
      { data: cursos, error: errCursos },
      { data: convs, error: errConvs },
      { data: encuestas, error: errEnc },
      { data: misIns },
      { data: misPrereg },
      { data: misHist, count: misHistCount },
    ] = await Promise.all(promesas)

    const cursosValidos = (!errCursos && Array.isArray(cursos)) ? cursos : []
    const convsTodas = (!errConvs && Array.isArray(convs)) ? convs : []
    const convsActivas = convsTodas.filter((c) => c.activo === true)
    const convActiva = seleccionarConvocatoriaPrincipal(convsActivas) || null
    const convsExtemporaneas = convsActivas.filter((c) => esConvocatoriaExtemporanea(c))
    const cursosActivos = cursosValidos.filter((c) => c.status === 'activo')

    const conteoTipo = { Profesional: 0, Docente: 0 }
    const cursosPorDepto = {}
    cursosValidos.forEach((c) => {
      const tipo = c.tipo === 'Docente' ? 'Docente' : 'Profesional'
      conteoTipo[tipo] = (conteoTipo[tipo] || 0) + 1
      const d = canonizarDepartamento(c.departamento)
      if (!cursosPorDepto[d]) cursosPorDepto[d] = []
      cursosPorDepto[d].push(c)
    })

    const conteoEncuestasPorDepto = {}
    if (!errEnc && encuestas) {
      encuestas.forEach((e) => {
        const d = canonizarDepartamento(e.departamento)
        conteoEncuestasPorDepto[d] = (conteoEncuestasPorDepto[d] || 0) + 1
      })
    }

    const misCursos = Array.isArray(misIns) ? misIns : []
    const misPreregistros = Array.isArray(misPrereg) ? misPrereg : []
    const totalHistUsuario = typeof misHistCount === 'number' ? misHistCount : (Array.isArray(misHist) ? misHist.length : 0)

    const resumenParaIA = construirResumenParaIA({
      convocatoriaActiva: convActiva,
      convocatoriasExtemporaneas: convsExtemporaneas,
      cursos: cursosValidos,
      cursosActivos,
      conteoTipo,
      totalEncuestas: encuestas?.length || 0,
      cursosPorDepto,
      misCursos,
      misPreregistros,
      misHistorialesCount: totalHistUsuario,
      docente,
    })

    return {
      cursos: cursosValidos,
      cursosActivos,
      convocatoriaActiva: convActiva,
      convocatoriasActivas: convsActivas,
      convocatoriasExtemporaneas: convsExtemporaneas,
      cursosPorDepto,
      conteoTipo: cursosValidos.length > 0 ? conteoTipo : { Profesional: 284, Docente: 110 },
      conteoEncuestasPorDepto,
      totalCursos: cursosValidos.length,
      totalCursosActivos: cursosActivos.length,
      totalEncuestas: encuestas?.length || ESTADISTICAS_ESTATICAS_ITD.totalEncuestas,
      misCursos,
      misPreregistros,
      misHistoriales: Array.isArray(misHist) ? misHist : [],
      misHistorialesCount: totalHistUsuario,
      resumenParaIA,
    }
  } catch (error) {
    console.warn('Error obteniendo conocimiento en vivo de Supabase:', error)
    return null
  }
}

function detectarDepartamentoEnPregunta(p) {
  if (p.includes('sistema') || p.includes('computac')) return 'DEPARTAMENTO DE SISTEMAS Y COMPUTACION'
  if (p.includes('tierra')) return 'DEPARTAMENTO DE CIENCIAS DE LA TIERRA'
  if (p.includes('industrial')) return 'DEPARTAMENTO DE INGENIERÍA INDUSTRIAL'
  if (p.includes('electr')) return 'DEPARTAMENTO DE INGENIERÍAS ELÉCTRICA - ELECTRÓNICA'
  if (p.includes('econom') || p.includes('administra')) return 'DEPARTAMENTO DE CIENCIAS ECONÓMICO ADMINISTRATIVAS'
  if (p.includes('metal') || p.includes('mecanic')) return 'DEPARTAMENTO DE METAL-MECÁNICA'
  if (p.includes('quimic') || p.includes('bioquim')) return 'DEPARTAMENTO DE INGENIERÍAS QUÍMICA-BIOQUÍMICA'
  if (p.includes('basica')) return 'DEPARTAMENTO DE CIENCIAS BÁSICAS'
  if (p.includes('posgrado') || p.includes('investigacion')) return 'DIVISION DE ESTUDIOS DE POSGRADO E INVESTIGACION'
  if (p.includes('desarrollo academico')) return 'DEPARTAMENTO DE DESARROLLO ACADÉMICO'
  return null
}

/**
 * Responde de forma precisa y contextual a preguntas sobre toda la aplicación ITD.
 */
export function responderPreguntaBaseDatos(preguntaRaw, liveData = null, opciones = {}) {
  const p = normalizarTexto(preguntaRaw)
  const stats = ESTADISTICAS_ESTATICAS_ITD
  const esAdmin = Boolean(opciones?.esAdmin)
  const docenteObj = opciones?.docente || null
  const deptoDocente = docenteObj?.departamento || opciones?.docenteDepartamento || 'tu departamento'

  // 1. Consultas personales del usuario ("mis cursos", "mis inscripciones", "mis constancias", "mis propuestas")
  if (
    p.includes('mis cursos') ||
    p.includes('mis inscripcion') ||
    p.includes('estoy inscrito') ||
    p.includes('en que cursos estoy') ||
    p.includes('mis propuestas') ||
    p.includes('mis preregistros') ||
    p.includes('mi estatus')
  ) {
    const misCursos = liveData?.misCursos || []
    const misPrereg = liveData?.misPreregistros || []
    const histCount = liveData?.misHistorialesCount || 0

    let texto = `👤 **Resumen Personal en la Plataforma (${docenteObj?.nombre_completo || 'Docente'}):**\n\n`
    if (misCursos.length > 0) {
      texto += `📚 **Inscripciones activas (${misCursos.length}):**\n`
      texto += misCursos
        .map((i, idx) => {
          const estatusAsis = esAprobado(i.asistencia_aprobada) ? 'Asistencia acreditada' : 'Asistencia pendiente'
          return `${idx + 1}. **${i.cursos?.nombre || 'Curso'}** — Folio \`${i.folio_personal || 'Sin folio'}\` · ${estatusAsis} (${i.cursos?.fecha_inicio || ''} al ${i.cursos?.fecha_fin || ''})`
        })
        .join('\n')
      texto += '\n\n'
    } else {
      texto += `📚 **Inscripciones activas:** Actualmente no tienes inscripciones activas registradas.\n\n`
    }

    if (misPrereg.length > 0) {
      texto += `✏️ **Tus propuestas de Preregistro (${misPrereg.length}):**\n`
      texto += misPrereg
        .map((pr, idx) => `${idx + 1}. **${pr.curso}** — Estado: **${pr.estado === 'aprobado' ? 'Aprobado' : 'En revisión'}** (${pr.periodo || 'Periodo registrado'})`)
        .join('\n')
      texto += '\n\n'
    }

    texto += `📜 **Historial registrado:** Cuentas con **${histCount}** registro(s) en el histórico institucional.\n\n`
    texto += `💡 *Recuerda que en "Descarga de Constancias" solo aparecen las de Agosto 2026 en adelante; las anteriores están en Historial (Kardex) o en el repositorio histórico.*`

    return {
      tipoRespuesta: 'personal',
      texto,
      rutaSugerida: misCursos.length > 0 ? 'mis-cursos' : 'inscripcion',
      sugerencias: [
        '¿Cómo descargo mis constancias?',
        '¿Qué convocatoria está vigente?',
        '¿Cómo funciona el Preregistro?',
      ],
    }
  }

  // 2. Consultas sobre "mi departamento"
  if (p.includes('mi departamento') && deptoDocente && deptoDocente !== 'tu departamento') {
    const deptoCanon = canonizarDepartamento(deptoDocente)
    const cursosDepto = (liveData?.cursosPorDepto?.[deptoCanon] || []).filter((c) => c.status !== 'borrador')
    return {
      tipoRespuesta: 'mi_departamento',
      texto:
        `🏢 **Información de tu Departamento (${deptoDocente}):**\n\n` +
        (cursosDepto.length > 0
          ? `Actualmente hay **${cursosDepto.length} curso(s) publicado(s)** asociados a tu área:\n\n` +
            cursosDepto
              .slice(0, 8)
              .map((c) => `• **${c.nombre}** (${c.tipo || 'Actualización'} · ${c.horario || 'Horario por confirmar'} · ${c.lugar || 'Por definir'})`)
              .join('\n')
          : `Por ahora no hay cursos publicados específicamente para **${deptoDocente}** en la convocatoria vigente. También puedes revisar si hay cursos abiertos a todos los departamentos en **Inscripción a Cursos**.`),
      rutaSugerida: 'inscripcion',
      sugerencias: [
        '¿Qué convocatoria está vigente?',
        '¿Cuáles son las fechas de los cursos?',
        '¿Cómo me inscribo a un curso?',
      ],
    }
  }

  // 3. Descarga de Constancias, Reconocimientos, Agosto 2026+, Enero 2026/anteriores y Encuesta de Opinión
  if (
    p.includes('constancia') ||
    p.includes('reconocimiento') ||
    p.includes('agosto 2026') ||
    p.includes('enero 2026') ||
    p.includes('otros anos') ||
    p.includes('no aparece mi constancia') ||
    p.includes('no me aparece') ||
    p.includes('encuesta de opinion') ||
    p.includes('desbloquear')
  ) {
    return {
      tipoRespuesta: 'constancias_info',
      texto:
        `📜 **Descarga de Constancias, Reconocimientos y Reglas por Periodo:**\n\n` +
        `1. **¿Qué constancias aparecen en esta app?**\n` +
        `   En **"Descarga de Constancias"** solo aparecen tus cursos acreditados de **Agosto 2026 en adelante**.\n` +
        `2. **¿Por qué no aparecen Enero 2026 o años anteriores (2025, 2024...)?**\n` +
        `   Porque los periodos anteriores a Agosto 2026 tenían un **formato oficial distinto**. Si se descargaran aquí tomarían el diseño nuevo; por eso se consultan y descargan en el **Repositorio Histórico**: [https://da-itd.github.io/B](https://da-itd.github.io/B) (botón **"📜 Ir a constancias de otros años"**).\n` +
        `3. **Formato propio por periodo:**\n` +
        `   Cada periodo a partir de Agosto 2026 (por ejemplo **Agosto 2026** vs **Enero 2027**) conserva su propia plantilla y código QR de validación oficial.\n` +
        `4. **Regla de la Encuesta de Opinión:**\n` +
        `   • En **Agosto 2026**, puedes descargar tu constancia directamente con tu asistencia aprobada (la encuesta es opcional).\n` +
        `   • **A partir del siguiente periodo (Enero 2027 en adelante)**, será obligatorio contar con **asistencia aprobada + encuesta contestada** para desbloquear la descarga.\n` +
        `5. **Reconocimientos como Instructor:**\n` +
        `   Si impartiste un curso concluido (Agosto 2026 en adelante), tu reconocimiento aparecerá automáticamente debajo de tus constancias.`,
      rutaSugerida: 'constancias',
      sugerencias: [
        '¿Cómo valido una constancia con QR o folio?',
        '¿Dónde veo mi Kardex e historial completo?',
        'Ver mis cursos y estatus',
      ],
      widget: 'constancias_info',
    }
  }

  // 4. Preregistro, Cursos Extemporáneos, Expediente de 4 Documentos e Impresión en Safari
  if (
    p.includes('preregistro') ||
    p.includes('extemporane') ||
    p.includes('proponer') ||
    p.includes('impartir') ||
    p.includes('curso dirigido') ||
    p.includes('dirigidos') ||
    p.includes('oficio') ||
    p.includes('cvu') ||
    p.includes('ficha tecnica') ||
    p.includes('criterios') ||
    p.includes('4 doc') ||
    p.includes('imprimir todos') ||
    p.includes('safari')
  ) {
    return {
      tipoRespuesta: 'preregistro_info',
      texto:
        `✏️ **Preregistro de Cursos, Extemporáneos y Expediente (4 Documentos):**\n\n` +
        `1. **Preregistro Regular:** Entra a **"Preregistro de Curso"** → **"+ Proponer nuevo curso"**. Elige Periodo 1 o Periodo 2, llena los datos del curso, lugar (iniciando con *AULA, TALLER, SALA, LABORATORIO, EDIFICIO DE* o *AUDIOVISUAL*) y sube en PDF el **CVU** y la **Ficha Técnica** (máx. 3 MB cada uno).\n` +
        `2. **Cursos Extemporáneos (Dirigidos):** Si el curso se impartió fuera de fechas regulares (ej. noviembre o diciembre) pero administrativamente se registra en el periodo inmediato siguiente (ej. Enero 2027), usa el botón **"📌 Proponer Extemporáneo"** y selecciona la convocatoria extemporánea abierta. Al aprobarse, queda registrado como curso dirigido sin publicarse en inscripción abierta.\n` +
        `3. **Los 4 Documentos del Expediente:**\n` +
        `   • **1. Oficio de Registro** (generado en PDF; puedes ajustarlo con *"Editar oficio"*).\n` +
        `   • **2. Criterios de Evaluación del Instructor** (cuestionario obligatorio dentro de tu propuesta).\n` +
        `   • **3. CVU del Instructor** (PDF).\n` +
        `   • **4. Ficha Técnica** (PDF).\n` +
        `4. **Botón "Imprimir todos (4 docs)":** Abre una vista previa unificada dentro de la misma pantalla (compatible con Safari/macOS sin bloqueos) desde donde puedes imprimir o descargar el expediente completo en PDF.`,
      rutaSugerida: 'preregistro',
      sugerencias: [
        '¿Qué convocatoria está vigente?',
        '¿Cómo me inscribo a un curso?',
        '¿Cómo descargo mis constancias?',
      ],
      widget: 'preregistro_info',
    }
  }

  // 5. Historial y Kardex PDF
  if (p.includes('kardex') || p.includes('historial')) {
    return {
      tipoRespuesta: 'historial_info',
      texto:
        `📊 **Historial de Cursos y Kardex Oficial en PDF:**\n\n` +
        `En el módulo **"Historial de Cursos"** puedes consultar todos los cursos que has cursado en la plataforma (tanto del ciclo actual como registros históricos 2022–2026+).\n\n` +
        `• En la parte superior derecha encontrarás el botón **"Descargar Kardex (PDF)"**, el cual genera al momento un documento institucional con membrete oficial del ITD y el listado completo de tus cursos y horas acumuladas.\n` +
        `• Recuerda que si buscas descargar constancias individuales de periodos anteriores a Agosto 2026, el repositorio oficial es [https://da-itd.github.io/B](https://da-itd.github.io/B).`,
      rutaSugerida: 'historial',
      sugerencias: [
        '¿Cómo descargo mis constancias?',
        'Ver mis cursos y estatus',
        '¿Qué convocatoria está vigente?',
      ],
    }
  }

  // 6. Validador de Constancias (QR / Folio)
  if (p.includes('validar') || p.includes('validador') || p.includes('autenticidad') || p.includes('qr') || p.includes('folio personal')) {
    return {
      tipoRespuesta: 'validador_info',
      texto:
        `🔍 **Validador Oficial de Constancias y Reconocimientos (QR / Folio):**\n\n` +
        `Todas las constancias y reconocimientos emitidos cuentan con un **folio único** (\`TNM-054-...\`) y un **código QR de verificación**.\n\n` +
        `• **Escaneando el QR:** Lleva directamente a la página pública de verificación oficial sin necesidad de iniciar sesión.\n` +
        `• **Verificación manual:** Desde la pantalla inicial (Login) puedes abrir **"Validar constancia"** e ingresar el folio para confirmar nombre del docente, curso, fechas, horas y departamento.`,
      sugerencias: [
        '¿Cómo descargo mis constancias?',
        '¿Dónde veo mi Kardex e historial completo?',
      ],
    }
  }

  // 7. Administración, permisos, liberación de folios y módulos admin
  if (
    p.includes('administracion') ||
    p.includes('modulo') && p.includes('admin') ||
    p.includes('liberar folio') ||
    p.includes('folio liberado') ||
    p.includes('reporte rh') ||
    p.includes('zip') ||
    p.includes('recordatorio') ||
    p.includes('whatsapp') ||
    p.includes('formato') && p.includes('admin') ||
    p.includes('permiso')
  ) {
    if (!esAdmin) {
      return {
        tipoRespuesta: 'admin_restringido',
        texto:
          `⚙️ **Módulos de Administración:**\n\n` +
          `Las herramientas de administración (aprobación de preregistros, gestión de convocatorias, asistencia, descarga de reportes PDF/ZIP y alta de docentes) son exclusivas del personal autorizado de **Desarrollo Académico / Administración**.\n\n` +
          `Si necesitas soporte con un folio, alta de correo o un reporte oficial, puedes acudir directamente a la oficina de **Actualización Docente del ITD**.`,
        sugerencias: [
          '¿Cómo me inscribo a un curso?',
          '¿Cómo descargo mis constancias?',
          '¿Cómo funciona el Preregistro?',
        ],
      }
    }

    return {
      tipoRespuesta: 'admin_guia',
      texto:
        `⚙️ **Guía del Panel de Administración:**\n\n` +
        `• **Asistencia / Periodos anteriores:** Validar asistencia aprobada de docentes para habilitar constancias.\n` +
        `• **Preregistro:** Revisar propuestas enviadas, editar oficio, ver/imprimir los 4 documentos y pulsar **"Aprobar y crear curso"** (muestra folios liberados disponibles para reutilizar).\n` +
        `• **Convocatorias y cursos:** Crear convocatorias regulares y **extemporáneas**, publicar cursos (*activo*) o dejarlos en *borrador* (dirigidos), gestionar inscritos, deshacer el último curso eliminado y liberar folios al eliminar.\n` +
        `• **Buscar docente / Constancias:** Consultar historial, Kardex y generar constancias/reconocimientos de cualquier periodo.\n` +
        `• **Reportes y Análisis de Encuestas:** Gráficas multianuales, descarga de **"Evolución y Gráficas (PDF)"** y **Reporte RH** con exportación masiva en ZIP.\n` +
        `• **Configuración:** Gestión de Docentes, Gestión de Formatos (plantillas CVU/Ficha), Avisos globales, Respaldo y Limpieza, Recordatorios (WhatsApp) y Administradores (SuperAdmin).`,
      rutaSugerida: 'administracion',
      sugerencias: [
        '¿Cómo descargo el reporte de evolución en PDF?',
        '¿Cómo funcionan las convocatorias extemporáneas?',
        'Ver métricas demográficas',
      ],
    }
  }

  // 8. Convocatoria vigente y estado de cursos (usando datos en vivo reales)
  const deptoPregunta = detectarDepartamentoEnPregunta(p)
  if (
    !deptoPregunta &&
    (p.includes('convocatoria') ||
      p.includes('abierta') ||
      p.includes('abierto') ||
      p.includes('disponible') ||
      p.includes('registrado') ||
      p.includes('no hay cursos') ||
      p.includes('no esta abierta') ||
      p.includes('aun no') ||
      p.includes('cuando abre') ||
      p.includes('hay cursos') ||
      p.includes('que cursos hay') ||
      p.includes('cuales cursos hay') ||
      p.includes('oferta de cursos') ||
      p.includes('puedo inscribirme'))
  ) {
    const convActiva = liveData?.convocatoriaActiva
    const convsExt = liveData?.convocatoriasExtemporaneas || []
    const cursosActivos = liveData?.cursosActivos || []

    if (convActiva || convsExt.length > 0 || cursosActivos.length > 0) {
      let texto = `📢 **Estado Real de la Convocatoria y Cursos en Vivo:**\n\n`
      if (convActiva) {
        texto += `• ✅ **Convocatoria Regular Activa:** **${convActiva.nombre}**\n`
        texto += `• 📅 **Fechas:** ${formatearPeriodoConvocatoria(convActiva)}\n`
      } else {
        texto += `• ℹ️ **Convocatoria Regular:** No hay una convocatoria regular marcada como activa en este momento.\n`
      }

      if (convsExt.length > 0) {
        texto += `• 📌 **Convocatorias Extemporáneas abiertas (${convsExt.length}):** ${convsExt.map((c) => `**${c.nombre}**`).join(', ')} *(para registro de cursos dirigidos en Preregistro)*.\n`
      }

      if (cursosActivos.length > 0) {
        texto += `• 📚 **Cursos publicados para inscripción abierta:** **${cursosActivos.length} curso(s)** disponible(s).\n\n`
        texto += cursosActivos
          .slice(0, 6)
          .map((c, idx) => `${idx + 1}. **${c.nombre}** — *${c.departamento || 'General'}* (${c.fecha_inicio || ''} al ${c.fecha_fin || ''}, ${c.horario || 'horario por definir'})`)
          .join('\n')
        if (cursosActivos.length > 6) {
          texto += `\n\n*...y ${cursosActivos.length - 6} curso(s) más en la pestaña "Inscripción a Cursos".*`
        }
      } else {
        texto += `• 📚 **Cursos publicados para inscripción abierta:** Todavía no hay cursos publicados con estatus *activo* para inscripción abierta (pueden estar en fase de preregistro o borrador).\n`
      }

      return {
        tipoRespuesta: 'estado_convocatoria',
        texto,
        rutaSugerida: cursosActivos.length > 0 ? 'inscripcion' : 'preregistro',
        sugerencias: [
          'Cursos por departamento',
          '¿Cómo funciona el Preregistro y Extemporáneos?',
          '¿Cómo me inscribo a un curso?',
          '¿Cómo descargo mis constancias?',
        ],
        widget: 'convocatoria',
      }
    }

    return {
      tipoRespuesta: 'estado_convocatoria',
      texto:
        `📢 **Estado de la Convocatoria y Cursos Registrados:**\n\n` +
        `Actualmente **no hay una convocatoria activa publicada** con cursos abiertos para inscripción en este instante.\n\n` +
        `• 📅 **Periodos habituales ITD / TecNM:** Enero y Junio-Agosto, con sesiones de 30 horas curriculares.\n` +
        `• ✏️ **Preregistro:** Si la Coordinación abre convocatoria regular o extemporánea, podrás enviar tu propuesta en **Preregistro de Curso**.\n` +
        `• 📜 **Mientras tanto:** Puedes revisar tu **Historial / Kardex** y descargar tus constancias de **Agosto 2026 en adelante** en **Descarga de Constancias**.`,
      rutaSugerida: 'preregistro',
      sugerencias: [
        '¿Cuáles son las fechas estimadas de los periodos?',
        '¿Cómo descargo mis constancias?',
        'Cursos por departamento',
      ],
      widget: 'convocatoria',
    }
  }

  // 9. Fechas de cursos y convocatoria
  if (
    p.includes('fecha') ||
    p.includes('cuando empieza') ||
    p.includes('cuando inicia') ||
    p.includes('periodo') ||
    p.includes('horario') ||
    p.includes('calendario')
  ) {
    const conv = liveData?.convocatoriaActiva
    const convsExt = liveData?.convocatoriasExtemporaneas || []

    if (conv) {
      return {
        tipoRespuesta: 'fechas',
        texto:
          `📅 **Fechas de la Convocatoria Vigente:**\n\n` +
          `• **Convocatoria Activa:** **${conv.nombre}**\n` +
          (conv.periodo1_inicio ? `• **Periodo 1:** ${conv.periodo1_inicio} al ${conv.periodo1_fin}\n` : '') +
          (conv.periodo2_inicio ? `• **Periodo 2:** ${conv.periodo2_inicio} al ${conv.periodo2_fin}\n` : '') +
          (!conv.periodo1_inicio && conv.fecha_inicio ? `• **Rango general:** ${conv.fecha_inicio} al ${conv.fecha_fin}\n` : '') +
          `• **Horarios estándar:** \`09:00 A 15:00 HRS\` o \`15:00 A 20:00 HRS\` (30 horas curriculares).\n` +
          (convsExt.length > 0
            ? `\n📌 **Convocatorias Extemporáneas activas:** ${convsExt.map((c) => `**${c.nombre}** (${formatearPeriodoConvocatoria(c)})`).join(' · ')}`
            : ''),
        rutaSugerida: 'inscripcion',
        sugerencias: [
          '¿Qué cursos hay disponibles?',
          '¿Cómo me inscribo a un curso?',
          '¿Cómo funciona el Preregistro?',
        ],
        widget: 'convocatoria',
      }
    }

    return {
      tipoRespuesta: 'fechas',
      texto:
        `📅 **Fechas y Periodos de Cursos de Actualización Docente ITD:**\n\n` +
        `• **Convocatoria de Referencia:** ${stats.convocatoriaActual.nombre}\n` +
        `• **Periodo 1:** ${stats.convocatoriaActual.periodo1}\n` +
        `• **Periodo 2:** ${stats.convocatoriaActual.periodo2}\n` +
        `• **Horarios habituales:** ${stats.convocatoriaActual.horarioGeneral}\n\n` +
        `Las modalidades pueden ser Presencial, Virtual o Mixta según la ficha técnica de cada curso.`,
      rutaSugerida: 'inscripcion',
      sugerencias: [
        '¿Qué convocatoria está vigente?',
        '¿Cómo me inscribo a un curso?',
        'Cursos por departamento',
      ],
      widget: 'convocatoria',
    }
  }

  // 10. Cursos para determinado departamento
  if (
    deptoPregunta ||
    (p.includes('departamento') &&
      (p.includes('ofrece') || p.includes('que curso') || p.includes('cuales cursos') || p.includes('para') || p.includes('tienen')))
  ) {
    if (deptoPregunta) {
      const claveDepto = canonizarDepartamento(deptoPregunta)
      const cursosDepto = (liveData?.cursos || []).filter(
        (c) =>
          c.status !== 'borrador' &&
          (canonizarDepartamento(c.departamento) === claveDepto ||
            canonizarDepartamento(c.departamento).includes(deptoPregunta.replace('DEPARTAMENTO DE ', '')))
      )

      if (liveData) {
        const muestra = cursosDepto.slice(0, 8)
        const detalleCursos =
          muestra.length > 0
            ? muestra
                .map(
                  (c, i) =>
                    `**${i + 1}. ${c.nombre}**\n   • Instructor: ${c.instructor || 'Por asignar'} | Tipo: ${c.tipo || 'Profesional'} | ${c.horas || 30} hrs\n   • Fechas: ${c.fecha_inicio || 'Por definir'} al ${c.fecha_fin || 'Por definir'} | Horario: ${c.horario || 'Por definir'} | Cupo: ${c.cupo_max || 30}`
                )
                .join('\n\n')
            : `No hay cursos publicados actualmente para el **${deptoPregunta}** en el catálogo en vivo.`

        return {
          tipoRespuesta: 'cursos_depto',
          texto:
            `🏢 **Cursos para el ${deptoPregunta}:**\n\n` +
            `Se encontraron **${cursosDepto.length} curso(s) publicado(s)** en la base de datos en vivo:\n\n` +
            detalleCursos,
          rutaSugerida: 'inscripcion',
          sugerencias: [
            '¿Qué convocatoria está vigente?',
            '¿Cómo me inscribo a un curso?',
            'Ver métricas demográficas',
          ],
          depto: deptoPregunta,
          widget: 'cursos_depto',
        }
      }

      return {
        tipoRespuesta: 'cursos_depto',
        texto:
          `🏢 **Consulta de Cursos para ${deptoPregunta}:**\n\n` +
          `Puedes consultar los cursos publicados y sus horarios disponibles directamente en la sección **Inscripción a Cursos → Paso 2 (Selección de cursos)**.`,
        rutaSugerida: 'inscripcion',
        sugerencias: ['¿Qué convocatoria está vigente?', '¿Cómo me inscribo a un curso?'],
      }
    }

    return {
      tipoRespuesta: 'deptos_lista',
      texto:
        `🏢 **Oferta de Cursos por Departamento Académico del ITD:**\n\n` +
        `1. **Sistemas y Computación**\n` +
        `2. **Ciencias de la Tierra**\n` +
        `3. **Ingeniería Industrial**\n` +
        `4. **Metal-Mecánica**\n` +
        `5. **Ingenierías Eléctrica - Electrónica**\n` +
        `6. **Ciencias Económico Administrativas**\n` +
        `7. **Ingenierías Química-Bioquímica**\n` +
        `8. **Ciencias Básicas**\n` +
        `9. **Desarrollo Académico**\n` +
        `10. **División de Estudios de Posgrado e Investigación**\n\n` +
        `¿De qué departamento te gustaría consultar los cursos registrados en vivo?`,
      sugerencias: [
        'Cursos de Sistemas y Computación',
        'Cursos de Ingeniería Industrial',
        'Cursos de Ciencias de la Tierra',
      ],
    }
  }

  // 11. Cuántos cursos hay de tipo docente y profesional
  if (
    (p.includes('cuanto') || p.includes('cuantos') || p.includes('total')) &&
    (p.includes('tipo') || p.includes('docente y profesional') || p.includes('profesional') || p.includes('formacion docente'))
  ) {
    const total = liveData?.totalCursos || stats.totalCursosCatalogo
    const prof = liveData?.conteoTipo?.Profesional ?? stats.cursosTipoProfesional
    const doc = liveData?.conteoTipo?.Docente ?? stats.cursosTipoDocente
    const div = total > 0 ? total : 1
    const pctProf = ((prof / div) * 100).toFixed(1)
    const pctDoc = ((doc / div) * 100).toFixed(1)

    return {
      tipoRespuesta: 'tipo_cursos',
      texto:
        `📚 **Distribución de Cursos por Tipo en la Base de Datos ITD:**\n\n` +
        `Se registran **${total} cursos** clasificados en dos vertientes:\n\n` +
        `• 🛠️ **Actualización Profesional:** **${prof} cursos** (${pctProf}%)\n` +
        `• 🎓 **Formación Docente:** **${doc} cursos** (${pctDoc}%)`,
      sugerencias: [
        '¿Cuántas mujeres y hombres participan?',
        '¿Qué departamento participa más?',
        'Fechas de los cursos',
      ],
      widget: 'grafica_tipos',
    }
  }

  // 12. Desglose de género
  if (p.includes('mujer') || p.includes('hombre') || p.includes('genero') || p.includes('sexo')) {
    const gen = stats.generoParticipantes
    const plant = stats.generoPlantilla
    return {
      tipoRespuesta: 'genero',
      texto:
        `👥 **Participación por Género en el Sistema ITD:**\n\n` +
        `• 👩 **Mujeres participantes:** **${gen.mujeres} docentes** (${gen.porcentajeMujeres}%)\n` +
        `• 👨 **Hombres participantes:** **${gen.hombres} docentes** (${gen.porcentajeHombres}%)\n\n` +
        `🏛️ **Plantilla Total (${stats.plantillaTotal} profesores):** ${plant.mujeres} mujeres (${plant.porcentajeMujeres}%) y ${plant.hombres} hombres (${plant.porcentajeHombres}%).`,
      sugerencias: [
        'Ver métricas demográficas',
        '¿Cuántos docentes no participan en ningún curso?',
        '¿Qué departamento participa más?',
      ],
      widget: 'grafica_genero',
    }
  }

  // 13. Qué departamento participa más en encuestas
  if (p.includes('encuesta') || p.includes('satisfaccion')) {
    const topEnc = stats.rankingEncuestasDeptos
    return {
      tipoRespuesta: 'encuestas',
      texto:
        `📋 **Participación por Departamento en Encuestas de Opinión:**\n\n` +
        `Con un acumulado histórico de **${liveData?.totalEncuestas || stats.totalEncuestas} encuestas** evaluadas:\n\n` +
        `1. 🥇 **${topEnc[0].nombre}**: ${topEnc[0].total} (${topEnc[0].porcentaje}%)\n` +
        `2. 🥈 **${topEnc[1].nombre}**: ${topEnc[1].total} (${topEnc[1].porcentaje}%)\n` +
        `3. 🥉 **${topEnc[2].nombre}**: ${topEnc[2].total} (${topEnc[2].porcentaje}%)\n\n` +
        `⭐ **Satisfacción promedio:** **${stats.satisfaccionPromedioEncuestas} / 5.00** · Impacto en el aula: **${stats.impactoEnAulaPromedio} / 5.00**.`,
      sugerencias: [
        '¿Cómo descargo mis constancias?',
        '¿Qué departamento participa más en cursos?',
        'Ver métricas demográficas',
      ],
      widget: 'ranking_encuestas',
    }
  }

  // 14. Qué departamento participa más en cursos
  if (
    (p.includes('departamento') && (p.includes('participa mas') || p.includes('mas participa') || p.includes('mayor participacion') || p.includes('ranking'))) ||
    p.includes('quien participa mas')
  ) {
    const topC = stats.rankingCursosDeptos
    return {
      tipoRespuesta: 'ranking_departamentos',
      texto:
        `🏆 **Departamentos con Mayor Participación en el ITD:**\n\n` +
        topC.slice(0, 6).map((d, i) => `${i + 1}. **${d.nombre}**: ${d.total} cursos`).join('\n'),
      sugerencias: [
        '¿Qué departamento participa más en encuestas?',
        '¿Cuántos docentes no participan en ningún curso?',
      ],
      widget: 'ranking_cursos',
    }
  }

  // 15. Rezago docente
  if (p.includes('no participan') || p.includes('sin participar') || p.includes('rezago') || p.includes('ningun curso')) {
    return {
      tipoRespuesta: 'rezago',
      texto:
        `⚠️ **Docentes sin Participación en Cursos (Rezago Académico):**\n\n` +
        `• **Sin participación:** **${stats.docentesSinParticipar} docentes** de ${stats.plantillaTotal} (${stats.porcentajeRezago}%).\n` +
        `• **Participación activa:** **${stats.docentesParticipantes} docentes** (${stats.porcentajeParticipacion}%).`,
      sugerencias: ['¿Qué departamento participa más?', 'Ver métricas demográficas'],
      widget: 'rezago',
    }
  }

  // 16. Reportes y Gráficas en PDF
  if (
    p.includes('pdf') ||
    p.includes('descargar reporte') ||
    p.includes('exportar reporte') ||
    p.includes('evolucion en pdf') ||
    (p.includes('reporte') && (p.includes('descargar') || p.includes('bajar') || p.includes('exportar')))
  ) {
    if (!esAdmin) {
      return {
        tipoRespuesta: 'reportes_pdf_restringido',
        texto:
          `📄 **Descarga de Reportes Institucionales:**\n\n` +
          `La generación y descarga de reportes consolidados en PDF ("Evolución y Gráficas") está reservada para la **Coordinación / Administrador de Actualización Docente**. Si requieres un reporte oficial, acude directamente a la Oficina de Actualización Docente.`,
        sugerencias: ['¿Cómo descargo mi Kardex en PDF?', '¿Cómo descargo mis constancias?'],
      }
    }

    return {
      tipoRespuesta: 'reportes_pdf',
      texto:
        `📄 **Descarga de Reportes y Gráficas en PDF (Administración):**\n\n` +
        `1. Entra a **"Administración" → "Reportes"**.\n` +
        `2. Pulsa **"Evolución y Gráficas (PDF)"** para descargar el documento oficial tamaño carta con las gráficas multianuales, cobertura y tabla estadística.\n` +
        `3. Si requieres el paquete para Recursos Humanos, usa la pestaña **"Reporte RH"** (también permite descarga masiva en ZIP).`,
      rutaSugerida: 'administracion',
      sugerencias: ['Guía del Panel de Administración', 'Datos de reportes históricos'],
      widget: 'reporte_pdf_info',
    }
  }

  // 17. Histórico multianual
  if (p.includes('historico') || p.includes('reporte') || p.includes('2022') || p.includes('2023') || p.includes('2024') || p.includes('2025') || p.includes('multianual')) {
    const hist = stats.historicoMultianual
    return {
      tipoRespuesta: 'historico',
      texto:
        `📈 **Histórico Multianual de Capacitación Docente (2022–2026):**\n\n` +
        hist.map((h) => `• **${h.anio}:** ${h.totalInscripciones} inscripciones (${h.docentesUnicos} docentes) · Acumulado: **${h.totalAcumulado}**`).join('\n') +
        `\n\n💡 *En Administración → Reportes se visualizan las cifras actualizadas en tiempo real.*`,
      sugerencias: ['Ver métricas demográficas', '¿Cómo descargo el reporte en PDF?'],
      widget: 'historico',
    }
  }

  // 18. PowerBI / Demografía / Métricas
  if (p.includes('powerbi') || p.includes('power bi') || p.includes('demografi') || p.includes('grafica') || p.includes('metricas') || p.includes('estadistica')) {
    return {
      tipoRespuesta: 'powerbi',
      texto:
        `📊 **Visualización Demográfica y Métricas Institucionales:**\n\n` +
        `• **Inscripciones acumuladas de referencia (2026):** 390 inscripciones · **270 docentes únicos** (${stats.porcentajeParticipacion}% de cobertura general).\n` +
        `• **Cursos actuales en BD en vivo:** **${liveData?.totalCursos ?? stats.totalCursosCatalogo}** (${liveData?.totalCursosActivos ?? 0} publicados para inscripción abierta).\n\n` +
        `Puedes explorar el panel interactivo justo debajo:`,
      sugerencias: ['¿Cuántas mujeres y hombres participan?', '¿Qué departamento participa más?'],
      widget: 'powerbi_card',
    }
  }

  // 19. Inscripciones (cómo inscribirse, cupos, empalmes)
  if (p.includes('inscripci') || p.includes('inscribir') || p.includes('cupo') || p.includes('empalme') || p.includes('como me anoto')) {
    return {
      tipoRespuesta: 'inscripciones',
      texto:
        `📝 **¿Cómo inscribirse a un curso en la plataforma?**\n\n` +
        `1. Entra a **"Inscripción a Cursos"** desde el menú principal.\n` +
        `2. En el **Paso 1**, verifica o confirma tus Datos Personales (solo se solicita una vez por convocatoria vigente).\n` +
        `3. En el **Paso 2**, selecciona uno o más cursos publicados. El cupo estándar es de **30 lugares** y el sistema bloquea empalmes de horario automáticamente.\n` +
        `4. Confirma tu selección para generar tu folio personal (\`TNM-054-...\`).\n` +
        `5. Puedes revisar o cancelar tus inscripciones en la pestaña **"Mis cursos"**.`,
      rutaSugerida: 'inscripcion',
      sugerencias: [
        '¿Qué convocatoria está vigente?',
        'Ver mis cursos y estatus',
        '¿Cómo descargo mis constancias?',
      ],
      widget: 'inscripcion_info',
    }
  }

  // 20. Ayuda general sobre qué hace la aplicación / guía rápida
  if (
    p.includes('como funciona') ||
    p.includes('que puedo hacer') ||
    p.includes('que hace esta app') ||
    p.includes('para que sirve') ||
    p.includes('ayuda') ||
    p.includes('guia') ||
    p.includes('menu')
  ) {
    return {
      tipoRespuesta: 'guia_app',
      texto:
        `🏛️ **Guía Completa de la Plataforma de Actualización Docente ITD:**\n\n` +
        `• 📝 **Inscripción a Cursos y Mis Cursos:** Inscríbete a cursos publicados de la convocatoria vigente, evita empalmes y consulta tu folio.\n` +
        `• ✏️ **Preregistro de Curso y Extemporáneos:** Propón cursos regulares o extemporáneos (dirigidos), llena los criterios de evaluación, sube CVU y Ficha Técnica en PDF e imprime el expediente de 4 documentos.\n` +
        `• 📜 **Descarga de Constancias:** Descarga tus constancias y reconocimientos de **Agosto 2026 en adelante** (y accede al repositorio histórico \`da-itd.github.io/B\` para Enero 2026 y años anteriores).\n` +
        `• 📊 **Historial de Cursos:** Revisa todos tus cursos históricos y descarga tu **Kardex en PDF**.\n` +
        `• 🔍 **Validador QR / Folio:** Verifica públicamente cualquier constancia desde la pantalla de inicio.\n` +
        (esAdmin ? `• ⚙️ **Panel de Administración:** Gestión de convocatorias, asistencia, preregistros, folios liberados, reportes PDF/ZIP, docentes y avisos.\n` : '') +
        `\nPregúntame cualquier detalle específico de cualquiera de estas secciones.`,
      sugerencias: [
        '¿Qué convocatoria está vigente?',
        '¿Cómo me inscribo a un curso?',
        '¿Cómo descargo mis constancias?',
        '¿Cómo funciona el Preregistro y Extemporáneos?',
      ],
    }
  }

  // 21. Saludos y cortesía
  if (p === 'hola' || p.startsWith('hola ') || p.includes('buenos dias') || p.includes('buenas tardes') || p.includes('buenas noches')) {
    return {
      tipoRespuesta: 'saludo',
      texto:
        `¡Hola! Soy **AIBot**, tu asistente inteligente del Portal de Actualización Docente del ITD.\n\n` +
        `Puedo ayudarte con **todo lo relacionado a esta aplicación** (convocatoria vigente, inscripción, preregistros y extemporáneos, constancias de Agosto 2026+, Kardex, validador QR y métricas) así como con **preguntas académicas o generales**.\n\n¿Qué te gustaría consultar hoy?`,
      sugerencias: [
        '¿Qué convocatoria está vigente?',
        'Ver mis cursos y estatus',
        '¿Cómo descargo mis constancias?',
        '¿Cómo funciona el Preregistro y Extemporáneos?',
      ],
    }
  }

  if (p.includes('gracias') || p.includes('excelente') || p.includes('perfecto') || p.includes('adios') || p.includes('hasta luego')) {
    return {
      tipoRespuesta: 'cortesia',
      texto: `¡Con mucho gusto! Aquí sigo disponible en **AIBot** para cualquier duda sobre la plataforma o tus actividades académicas en el ITD.`,
      sugerencias: ['¿Qué convocatoria está vigente?', '¿Cómo descargo mis constancias?'],
    }
  }

  // 22. Consultas abiertas / generales (cuando no coincide con un intent local específico)
  return {
    tipoRespuesta: 'general',
    texto:
      `Hola, soy **AIBot**, el asistente de la plataforma de **Actualización Docente del ITD**.\n\n` +
      `Puedo responder dudas detalladas sobre **cualquier módulo de esta aplicación**:\n` +
      `• 📢 **Convocatoria vigente y cursos disponibles** (regulares y extemporáneos)\n` +
      `• 📝 **Inscripciones, cupos, empalmes y "Mis cursos"**\n` +
      `• ✏️ **Preregistro de cursos, expediente de 4 documentos e impresión en Safari**\n` +
      `• 📜 **Descarga de Constancias (Agosto 2026+ vs periodos anteriores) y Encuesta**\n` +
      `• 📊 **Historial, Kardex PDF, Validador QR y Estadísticas**\n\n` +
      `¿Sobre qué tema o módulo deseas ayuda?`,
    sugerencias: [
      '¿Qué convocatoria está vigente?',
      '¿Cómo descargo mis constancias?',
      '¿Cómo funciona el Preregistro y Extemporáneos?',
      'Ver mis cursos y estatus',
    ],
  }
}
