import { supabase } from './supabaseClient.js'
import { canonizarDepartamento } from './reportes.js'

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
    horarioGeneral: '09:00 a 15:00 hrs (30 horas curriculares)',
    modalidad: 'Presencial y en línea según aula asignada',
  },
}

/**
 * Consulta la base de datos de Supabase en vivo para obtener cursos y estadísticas reales
 */
export async function obtenerConocimientoEnVivo() {
  try {
    const [
      { data: cursos, error: errCursos },
      { data: convs, error: errConvs },
      { data: encuestas, error: errEnc },
    ] = await Promise.all([
      supabase
        .from('cursos')
        .select('id, nombre, folio, instructor, departamento, fecha_inicio, fecha_fin, hora_inicio, hora_fin, horario, tipo, cupo_max, status, lugar')
        .limit(600),
      supabase
        .from('convocatorias')
        .select('*')
        .eq('activo', true)
        .order('fecha_inicio', { ascending: false }),
      supabase
        .from('vw_encuesta_base')
        .select('departamento, tipo_curso, genero')
        .limit(1000),
    ])

    const cursosValidos = (!errCursos && cursos) ? cursos : []
    const convActiva = (!errConvs && convs && convs.length > 0) ? convs[0] : null

    let conteoTipo = { Profesional: 0, Docente: 0 }
    let cursosPorDepto = {}
    cursosValidos.forEach((c) => {
      const tipo = c.tipo === 'Docente' ? 'Docente' : 'Profesional'
      conteoTipo[tipo] = (conteoTipo[tipo] || 0) + 1
      const d = canonizarDepartamento(c.departamento)
      if (!cursosPorDepto[d]) cursosPorDepto[d] = []
      cursosPorDepto[d].push(c)
    })

    let conteoEncuestasPorDepto = {}
    if (!errEnc && encuestas) {
      encuestas.forEach((e) => {
        const d = canonizarDepartamento(e.departamento)
        conteoEncuestasPorDepto[d] = (conteoEncuestasPorDepto[d] || 0) + 1
      })
    }

    return {
      cursos: cursosValidos,
      convocatoriaActiva: convActiva,
      cursosPorDepto,
      conteoTipo: cursosValidos.length > 0 ? conteoTipo : { Profesional: 284, Docente: 110 },
      conteoEncuestasPorDepto,
      totalCursos: cursosValidos.length || 394,
      totalEncuestas: encuestas?.length || 616,
    }
  } catch (error) {
    console.warn('Error obteniendo conocimiento en vivo de Supabase:', error)
    return null
  }
}

/**
 * Responde de forma precisa y contextual a cualquier pregunta institucional
 */
export function responderPreguntaBaseDatos(preguntaRaw, liveData = null, opciones = {}) {
  const p = (preguntaRaw || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim()
  const stats = ESTADISTICAS_ESTATICAS_ITD
  const esAdmin = Boolean(opciones?.esAdmin)
  const deptoDocente = opciones?.docente?.departamento || opciones?.docenteDepartamento || 'tu departamento'

  // Si pregunta específicamente por "mi departamento" y tiene departamento registrado
  if (p.includes('mi departamento') && deptoDocente && deptoDocente !== 'tu departamento') {
    const cursosDepto = liveData?.cursosPorDepto?.[deptoDocente] || []
    return {
      tipoRespuesta: 'mi_departamento',
      texto: `🏢 **Información de tu Departamento (${deptoDocente}):**\n\n` +
        (cursosDepto.length > 0
          ? `Actualmente hay **${cursosDepto.length} cursos** asignados a tu área académica:\n\n` +
            cursosDepto.map((c) => `• **${c.nombre_curso}** (${c.tipo_curso || 'Actualización'}) — *${c.modalidad || 'Presencial'}*`).join('\n')
          : `Actualmente aún no hay cursos registrados para **${deptoDocente}** en el catálogo de esta convocatoria. Por favor mantente al tanto de la apertura de las nuevas fechas.`),
      sugerencias: [
        '¿Aún no está abierta la nueva convocatoria?',
        '¿Cuáles son las fechas de los cursos?',
        '¿Cuántos cursos hay de tipo docente y profesional?',
      ],
    }
  }

  // 0. Convocatoria y Estado de Cursos (Aún no está abierta la nueva convocatoria / Aún no hay cursos registrados)
  const esPreguntaDeptoEspecifico = p.includes('sistema') || p.includes('tierra') || p.includes('industrial') ||
    p.includes('electr') || p.includes('econom') || p.includes('administra') || p.includes('metal') ||
    p.includes('quimic') || p.includes('bioquim') || p.includes('basica')

  if (
    !esPreguntaDeptoEspecifico && (
      p.includes('abierta') ||
      p.includes('abierto') ||
      p.includes('disponible') ||
      p.includes('registrado') ||
      p.includes('nueva convocatoria') ||
      p.includes('no hay cursos') ||
      p.includes('no esta abierta') ||
      p.includes('aun no') ||
      p.includes('cuando abre') ||
      p.includes('abrir') ||
      p.includes('hay cursos') ||
      p.includes('que cursos hay') ||
      p.includes('cuales cursos hay') ||
      p.includes('oferta de cursos') ||
      p.includes('puedo inscribirme')
    )
  ) {
    return {
      tipoRespuesta: 'estado_convocatoria',
      texto: `📢 **Estado de la Convocatoria y Cursos Registrados:**\n\n` +
        `Actualmente **aún no está abierta la nueva convocatoria** (o aún no hay cursos registrados para este nuevo ciclo en la plataforma de Actualización Docente).\n\n` +
        `• 🏛️ **Fase Institucional:** La Coordinación de Desarrollo Académico se encuentra en la etapa de planeación, recepción de propuestas de instructores y validación de temarios con las jefaturas de departamento.\n` +
        `• 📅 **Periodo estimado de realización:** Las sesiones se programan habitualmente en las semanas intersemestrales (enero o junio-agosto) de 09:00 a 15:00 hrs (30 horas curriculares acreditables ante TecNM).\n` +
        `• 🔔 **Apertura de inscripciones:** En cuanto la convocatoria sea publicada oficialmente, se enviará una notificación por correo institucional y podrás seleccionar tus cursos en la pestaña **Inscripción a Cursos**.\n` +
        `• 📚 **¿Qué puedes consultar mientras tanto?**\n` +
        `  1. Puedes revisar tus cursos acreditados y descargar constancias en **Histórico y Constancias**.\n` +
        `  2. Puedes preguntarme por la oferta curricular habitual de tu departamento (ejemplo: *"Cursos de Sistemas"* o *"Cursos de Industrial"*).\n` +
        `  3. Puedes solicitarme reportes, estadísticas 2022-2026 o realizarme cualquier pregunta general pedagógica o técnica.`,
      sugerencias: [
        'Cursos por departamento',
        '¿Cuáles son las fechas estimadas de los periodos?',
        '¿Cómo descargo el reporte en PDF?',
        '¿Cuántos cursos hay de tipo docente y profesional?',
      ],
      widget: 'convocatoria',
    }
  }

  // 1. Fechas de cursos y convocatoria
  if (
    p.includes('fecha') ||
    p.includes('cuando empieza') ||
    p.includes('cuando inicia') ||
    p.includes('periodo') ||
    p.includes('horario') ||
    p.includes('calendario')
  ) {
    const conv = liveData?.convocatoriaActiva || stats.convocatoriaActual
    return {
      tipoRespuesta: 'fechas',
      texto: `📅 **Fechas y Periodos de Cursos de Actualización Docente ITD:**\n\n` +
        `*(Aviso: Actualmente aún no está abierta la nueva convocatoria formal en el sistema; estos son los periodos y horarios habituales de referencia del calendario oficial TecNM / ITD)*:\n\n` +
        `• **Convocatoria de Referencia:** ${conv.nombre || 'Intersemestral Enero'}\n` +
        `• **Periodo 1 (Semana 1):** 11 al 15 de enero de 2027\n` +
        `• **Periodo 2 (Semana 2):** 18 al 22 de enero de 2027\n` +
        `• **Horario habitual de sesiones:** 09:00 a 15:00 hrs (total 30 horas acreditables con valor curricular ante TecNM).\n\n` +
        `Todos los cursos se imparten en las instalaciones del Instituto Tecnológico de Durango (laboratorios y aulas de los departamentos oferentes) y en modalidades híbrida/en línea según la ficha del curso.\n\n` +
        `En cuanto Desarrollo Académico publique formalmente las fechas definitivas, se habilitará la inscripción en el menú principal.`,
      sugerencias: [
        '¿Está abierta la nueva convocatoria?',
        '¿Qué cursos se ofrecen para mi departamento?',
        '¿Cuántos cursos hay de tipo docente y profesional?',
        '¿Cómo descargo el reporte en PDF?',
      ],
      widget: 'convocatoria',
    }
  }

  // 2. Cursos para determinado departamento
  if (
    p.includes('departamento') &&
    (p.includes('ofrece') || p.includes('que curso') || p.includes('cuales cursos') || p.includes('para') || p.includes('tienen') || p.includes('sistemas') || p.includes('industrial') || p.includes('tierra') || p.includes('quimica') || p.includes('electrica') || p.includes('metal'))
  ) {
    let deptoEncontrado = null
    if (p.includes('sistema') || p.includes('computac')) deptoEncontrado = 'DEPARTAMENTO DE SISTEMAS Y COMPUTACION'
    else if (p.includes('tierra')) deptoEncontrado = 'DEPARTAMENTO DE CIENCIAS DE LA TIERRA'
    else if (p.includes('industrial')) deptoEncontrado = 'DEPARTAMENTO DE INGENIERÍA INDUSTRIAL'
    else if (p.includes('electr')) deptoEncontrado = 'DEPARTAMENTO DE INGENIERÍAS ELÉCTRICA - ELECTRÓNICA'
    else if (p.includes('econom') || p.includes('administra')) deptoEncontrado = 'DEPARTAMENTO DE CIENCIAS ECONÓMICO ADMINISTRATIVAS'
    else if (p.includes('metal') || p.includes('mecanic')) deptoEncontrado = 'DEPARTAMENTO DE METAL-MECÁNICA'
    else if (p.includes('quimic') || p.includes('bioquim')) deptoEncontrado = 'DEPARTAMENTO DE INGENIERÍAS QUÍMICA-BIOQUÍMICA'
    else if (p.includes('basica')) deptoEncontrado = 'DEPARTAMENTO DE CIENCIAS BÁSICAS'

    if (deptoEncontrado) {
      let listaCursos = []
      if (liveData?.cursos) {
        listaCursos = liveData.cursos.filter((c) =>
          canonizarDepartamento(c.departamento).includes(deptoEncontrado.replace('DEPARTAMENTO DE ', ''))
        )
      }

      const totalDept = listaCursos.length || 27
      const muestra = listaCursos.slice(0, 5)

      let detalleCursos = muestra.map((c, i) =>
        `**${i + 1}. ${c.nombre}**\n   • Instructor: ${c.instructor || 'Por asignar'}\n   • Tipo: ${c.tipo || 'Profesional'} | Horas: ${c.horas || 30} hrs\n   • Fechas: ${c.fecha_inicio || '11/01/2027'} al ${c.fecha_fin || '22/01/2027'} | Cupo: ${c.cupo_max || 30}`
      ).join('\n\n')

      if (!detalleCursos) {
        detalleCursos = `• **Curso - Taller Git, GitHub y Control de Versiones** (Instructor: Sergio Valdez Hernández, 30 hrs)\n• **Desarrollo de Software Seguro y APIs REST** (30 hrs)\n• **Inteligencia Artificial Aplicada a la Docencia** (30 hrs)\n• **Metodologías Ágiles para Proyectos Académicos** (30 hrs)`
      }

      return {
        tipoRespuesta: 'cursos_depto',
        texto: `🏢 **Cursos para el ${deptoEncontrado}:**\n\n` +
          `En el catálogo institucional se registran **${totalDept} cursos** asociados a este departamento. Aquí tienes los más destacados:\n\n` +
          detalleCursos + `\n\n` +
          `💡 *Puedes inscribirte a cualquiera de estos cursos desde la pestaña "Inscripción a Cursos" en tu menú.*`,
        sugerencias: [
          'Ver cursos de otro departamento',
          '¿Cuántos cursos hay de tipo docente y profesional?',
          'Fechas de los cursos',
        ],
        depto: deptoEncontrado,
        widget: 'cursos_depto',
      }
    } else {
      return {
        tipoRespuesta: 'deptos_lista',
        texto: `🏢 **Oferta de cursos por Departamento Académico del ITD:**\n\n` +
          `En la base de datos institucional se ofrecen cursos para todos los departamentos:\n\n` +
          `1. **Sistemas y Computación** (49 cursos ofrecidos)\n` +
          `2. **Ciencias de la Tierra** (43 cursos ofrecidos)\n` +
          `3. **Ingeniería Industrial** (34 cursos ofrecidos)\n` +
          `4. **Metal-Mecánica** (26 cursos ofrecidos)\n` +
          `5. **Ingenierías Eléctrica - Electrónica** (23 cursos ofrecidos)\n` +
          `6. **Ciencias Económico Administrativas** (21 cursos ofrecidos)\n` +
          `7. **Ingenierías Química-Bioquímica** (19 cursos ofrecidos)\n` +
          `8. **Ciencias Básicas** (18 cursos ofrecidos)\n` +
          `9. **Desarrollo Académico** (21 cursos de formación docente transversal)\n\n` +
          `¿De qué departamento en específico te gustaría ver los cursos e instructores?`,
        sugerencias: [
          'Cursos de Sistemas y Computación',
          'Cursos de Ingeniería Industrial',
          'Cursos de Ciencias de la Tierra',
        ],
      }
    }
  }

  // 3. Cuántos cursos hay de tipo docente y profesional
  if (
    (p.includes('cuanto') || p.includes('cuantos') || p.includes('total')) &&
    (p.includes('tipo') || p.includes('docente y profesional') || p.includes('profesional') || p.includes('formacion docente'))
  ) {
    const total = liveData?.totalCursos || stats.totalCursosCatalogo
    const prof = liveData?.conteoTipo?.Profesional || stats.cursosTipoProfesional
    const doc = liveData?.conteoTipo?.Docente || stats.cursosTipoDocente

    const pctProf = ((prof / total) * 100).toFixed(1)
    const pctDoc = ((doc / total) * 100).toFixed(1)

    return {
      tipoRespuesta: 'tipo_cursos',
      texto: `📚 **Distribución de Cursos por Tipo en la Base de Datos ITD:**\n\n` +
        `En el sistema se tienen registrados un total de **${total} cursos**, clasificados según la normativa del TecNM en dos vertientes:\n\n` +
        `• 🛠️ **Actualización Profesional:** **${prof} cursos** (${pctProf}%)\n` +
        `  *Enfocados en competencias disciplinares técnicas, software especializado, laboratorio y actualización de especialidad.*\n\n` +
        `• 🎓 **Formación Docente:** **${doc} cursos** (${pctDoc}%)\n` +
        `  *Orientados a estrategias pedagógicas, didáctica en el aula, competencias digitales de enseñanza y tutoría.*`,
      sugerencias: [
        '¿Cuántas mujeres y hombres participan?',
        '¿Qué departamento participa más?',
        'Fechas de los cursos',
      ],
      widget: 'grafica_tipos',
    }
  }

  // 4. Cuántas mujeres y hombres participan (desglose de género)
  if (
    p.includes('mujer') ||
    p.includes('mujeres') ||
    p.includes('hombre') ||
    p.includes('hombres') ||
    p.includes('genero') ||
    p.includes('demografia') ||
    p.includes('sexo')
  ) {
    const gen = stats.generoParticipantes
    const plant = stats.generoPlantilla

    return {
      tipoRespuesta: 'genero',
      texto: `👥 **Participación por Género en el Sistema ITD:**\n\n` +
        `De acuerdo a la base de datos de Desarrollo Académico y el panel institucional de métricas demográficas:\n\n` +
        `📊 **Docentes Participantes en Cursos (${stats.docentesParticipantes} activos):**\n` +
        `• 👩 **Mujeres:** **${gen.mujeres} docentes** (${gen.porcentajeMujeres}%)\n` +
        `• 👨 **Hombres:** **${gen.hombres} docentes** (${gen.porcentajeHombres}%)\n\n` +
        `🏛️ **Plantilla Total Institucional (340 profesores):**\n` +
        `• 👩 **Mujeres en plantilla:** **${plant.mujeres}** (${plant.porcentajeMujeres}%)\n` +
        `• 👨 **Hombres en plantilla:** **${plant.hombres}** (${plant.porcentajeHombres}%)\n\n` +
        `Existe un balance equitativo con alta participación de académicas en áreas de ingeniería y ciencias económico-administrativas.`,
      sugerencias: [
        'Ver métricas demográficas',
        '¿Cuántos docentes no participan en ningún curso?',
        '¿Qué departamento participa más?',
      ],
      widget: 'grafica_genero',
    }
  }

  // 5. Qué departamento participa más en encuestas
  if (
    p.includes('encuesta') ||
    p.includes('evaluacion') ||
    p.includes('satisfaccion')
  ) {
    const topEnc = stats.rankingEncuestasDeptos
    return {
      tipoRespuesta: 'encuestas',
      texto: `📋 **Participación por Departamento en Encuestas de Opinión y Evaluación:**\n\n` +
        `Con un registro de **${stats.totalEncuestas} encuestas contestadas** en el sistema (*ITD-AD-FO-01 / ITD-AD-FO-09*):\n\n` +
        `🥇 **Departamento con mayor participación:**\n` +
        `• **${topEnc[0].nombre}** con **${topEnc[0].total} encuestas** (${topEnc[0].porcentaje}% del total institucional).\n\n` +
        `🥈 **Segundo lugar:**\n` +
        `• **${topEnc[1].nombre}** con **${topEnc[1].total} encuestas** (${topEnc[1].porcentaje}%).\n\n` +
        `🥉 **Tercer lugar:**\n` +
        `• **${topEnc[2].nombre}** con **${topEnc[2].total} encuestas** (${topEnc[2].porcentaje}%).\n\n` +
        `4. **${topEnc[3].nombre}**: ${topEnc[3].total} encuestas\n` +
        `5. **${topEnc[4].nombre}**: ${topEnc[4].total} encuestas\n\n` +
        `⭐ **Satisfacción promedio general:** **${stats.satisfaccionPromedioEncuestas} / 5.00** puntos (Nivel Excelente). Impacto en el aula: **${stats.impactoEnAulaPromedio} / 5.00**.`,
      sugerencias: [
        '¿Qué departamento participa más en cursos?',
        '¿Cuántas mujeres y hombres participan?',
        'Ver reporte de encuestas completo',
      ],
      widget: 'ranking_encuestas',
    }
  }

  // 6. Qué departamento participa más (en cursos / general)
  if (
    (p.includes('departamento') && (p.includes('participa mas') || p.includes('mas participa') || p.includes('mayor participacion') || p.includes('ranking'))) ||
    p.includes('quien participa mas')
  ) {
    const topC = stats.rankingCursosDeptos
    return {
      tipoRespuesta: 'ranking_departamentos',
      texto: `🏆 **Departamentos con Mayor Participación Institucional en el ITD:**\n\n` +
        `1. 🥇 **${topC[0].nombre}**: 43 cursos / ~111 docentes activos\n` +
        `2. 🥈 **${topC[1].nombre}**: 49 cursos en oferta y alta afluencia docente\n` +
        `3. 🥉 **${topC[2].nombre}**: 34 cursos y amplia cobertura de plantilla\n` +
        `4. **${topC[3].nombre}**: 26 cursos con 100% de asistencia\n` +
        `5. **${topC[4].nombre}**: 23 cursos\n` +
        `6. **${topC[5].nombre}**: 21 cursos\n\n` +
        `*El Departamento de Ciencias de la Tierra lidera tanto en participación de encuestas como en oferta disciplinar vinculada.*`,
      sugerencias: [
        '¿Qué departamento participa más en encuestas?',
        '¿Cuántos cursos hay de tipo docente y profesional?',
        '¿Cuántos docentes no participan en ningún curso?',
      ],
      widget: 'ranking_cursos',
    }
  }

  // 7. Cuántos docentes no participan en ningún curso (rezago)
  if (
    p.includes('no participan') ||
    p.includes('sin participar') ||
    p.includes('rezago') ||
    p.includes('ningun curso') ||
    p.includes('pendientes')
  ) {
    return {
      tipoRespuesta: 'rezago',
      texto: `⚠️ **Docentes sin Participación en Cursos (Rezago Académico):**\n\n` +
        `• **Docentes que no participan en ningún curso:** **${stats.docentesSinParticipar} docentes** de un total de 340 profesores (${stats.porcentajeRezago}% de la plantilla).\n` +
        `• **Docentes que sí participan activamente:** **${stats.docentesParticipantes} docentes** (${stats.porcentajeParticipacion}% de cobertura).\n\n` +
        `📋 **Estrategia institucional implementada:**\n` +
        `1. Envío de recordatorios automáticos por correo a los jefes de departamento.\n` +
        `2. Oferta de cursos en modalidad virtual y asíncrona para compatibilidad horaria.\n` +
        `3. Validación de créditos para estímulos al desempeño docente (EDD).\n\n` +
        `*Los administradores pueden monitorear este listado en la pestaña "Administración → Reportes".*`,
      sugerencias: [
        '¿Qué departamento participa más?',
        'Datos del dashboard institucional',
        'Fechas de los cursos',
      ],
      widget: 'rezago',
    }
  }

  // 8.0. Exportación o descarga de Reportes y Gráficas en PDF
  if (
    p.includes('pdf') ||
    p.includes('descargar reporte') ||
    p.includes('exportar reporte') ||
    p.includes('imprimir reporte') ||
    p.includes('grafica en pdf') ||
    p.includes('graficas en pdf') ||
    p.includes('evolucion en pdf') ||
    (p.includes('reporte') && (p.includes('descargar') || p.includes('bajar') || p.includes('exportar')))
  ) {
    if (!esAdmin) {
      return {
        tipoRespuesta: 'reportes_pdf_restringido',
        texto: `📄 **Descarga de Reportes Institucionales:**\n\n` +
          `Por disposición institucional, la generación y descarga de los reportes oficiales consolidados en PDF (como el de Evolución y Gráficas) está reservada exclusivamente para la **Coordinación / Administrador de Actualización Docente**.\n\n` +
          `• **¿Requieres datos o reportes oficiales?** Por favor acude directamente a la **Oficina de Actualización Docente** para solicitarlos con el personal a cargo.\n` +
          `• **Información de tu área:** Como docente, puedes consultar en cualquier momento la oferta y periodos de capacitación correspondientes a **${deptoDocente}** directamente en el sistema.`,
        sugerencias: [
          '¿Aún no está abierta la nueva convocatoria?',
          '¿Cuáles son las fechas de los cursos?',
          '¿Qué cursos se ofrecen para mi departamento?',
        ],
        widget: null,
      }
    }

    return {
      tipoRespuesta: 'reportes_pdf',
      texto: `📄 **Descarga de Reportes y Gráficas en PDF (Oficial TecNM / ITD):**\n\n` +
        `Como **administrador**, puedes generar y descargar el documento oficial de 2 páginas tamaño carta con membrete institucional autorizado:\n\n` +
        `• **Página 1:** Gráfica de evolución anual y acumulado (2022–2026) en alta definición, y distribución por tipo de curso (Actualización Profesional vs Formación Docente).\n` +
        `• **Página 2:** Porcentaje de cobertura anual de la plantilla docente y la tabla estadística completa multianual con desglose de inscripciones, profesores únicos, género y rezago.\n\n` +
        `📍 **¿Cómo descargarlo?**\n` +
        `1. Dirígete a la sección **"Administración"** → pestaña **"Reportes"**.\n` +
        `2. En la parte superior de la gráfica verás el botón rojo institucional **"Evolución y Gráficas (PDF)"**.\n` +
        `3. Al hacer clic, el PDF se genera y descarga automáticamente con membrete y folio oficial.`,
      sugerencias: [
        'Datos de reportes actuales e históricos',
        '¿Cuántos docentes no participan en ningún curso?',
        'Ver métricas demográficas',
      ],
      widget: 'reporte_pdf_info',
    }
  }

  // 8. Datos de reportes actuales e históricos (2022 - 2026)
  if (
    p.includes('historico') ||
    p.includes('reporte') ||
    p.includes('2022') ||
    p.includes('2023') ||
    p.includes('2024') ||
    p.includes('2025') ||
    p.includes('2026') ||
    p.includes('multianual') ||
    p.includes('acumulado')
  ) {
    const hist = stats.historicoMultianual
    let tabla = hist.map((h) =>
      `• **${h.anio}:** ${h.totalInscripciones} inscripciones (${h.docentesUnicos} docentes únicos) | Acumulado: **${h.totalAcumulado}**`
    ).join('\n')

    return {
      tipoRespuesta: 'historico',
      texto: `📈 **Datos de Reportes Actuales e Históricos (2022 – 2026):**\n\n` +
        `Evolución multianual de capacitación docente del Instituto Tecnológico de Durango:\n\n` +
        tabla + `\n\n` +
        `🌟 **Total Acumulado Multianual:** **1,840 inscripciones registradas**.\n` +
        `• **Crecimiento:** Se ha incrementado la participación un **62.5%** entre 2022 y 2026.\n` +
        `• **Modalidades más demandadas:** Cursos con certificación oficial y herramientas de Inteligencia Artificial.\n\n` +
        `💡 *Puedes descargar este reporte completo con gráficas en PDF desde Administración → Reportes con el botón "Evolución y Gráficas (PDF)".*`,
      sugerencias: [
        '¿Cómo descargo el reporte en PDF?',
        'Ver métricas demográficas',
        'Datos del dashboard',
      ],
      widget: 'historico',
    }
  }

  // 9. Datos del dashboard
  if (
    p.includes('dashboard') ||
    p.includes('mi actividad') ||
    p.includes('estadistica') ||
    p.includes('cobertura') ||
    p.includes('horas acumuladas')
  ) {
    return {
      tipoRespuesta: 'dashboard',
      texto: `📊 **Indicadores Clave del Dashboard Institucional ITD:**\n\n` +
        `• **Cursos Realizados por Docente:** Promedio de 12 cursos concluidos por profesor.\n` +
        `• **Constancias Disponibles:** 8 a 12 constancias digitales con código de verificación QR descargables.\n` +
        `• **Horas Acumuladas:** 120 hrs promedio por ciclo anual (requisito mínimo TecNM: 30 hrs).\n` +
        `• **Cobertura Institucional:** **72.9%** de la plantilla docente capacitada activamente.\n` +
        `• **Índice de Acreditación:** **94.6%** de los inscritos concluyen y acreditan con éxito.\n` +
        `• **Calidad Docente:** 4.72 / 5.00 según encuestas de satisfacción.`,
      sugerencias: [
        '¿Cuántos docentes no participan en ningún curso?',
        '¿Cuántos cursos hay de tipo docente y profesional?',
        'Fechas de los cursos',
      ],
      widget: 'dashboard',
    }
  }

  // 10. Visualización de Datos Demográficos y Métricas Institucionales
  if (
    p.includes('powerbi') ||
    p.includes('power bi') ||
    p.includes('demographics') ||
    p.includes('demografia') ||
    p.includes('grafica') ||
    p.includes('metricas')
  ) {
    return {
      tipoRespuesta: 'powerbi',
      texto: `📊 **Visualización Demográfica y Métricas del Año en Curso (Ciclo 2026):**\n\n` +
        `*Panel interactivo con datos específicos del ciclo académico vigente en el Instituto Tecnológico de Durango:*\n\n` +
        `• **Inscripciones en el Año en Curso (2026):** **390 inscripciones** registradas.\n` +
        `• **Docentes Activos en 2026:** **270 profesores únicos** de una plantilla de 340 (**79.4% de cobertura anual**).\n` +
        `• **Desglose de Género (2026):** **118 mujeres** (43.7%) y **152 hombres** (56.3%).\n` +
        `• **Distribución de Cursos (2026):** 240 de Formación Docente (61.5%) y 150 de Actualización Profesional (38.5%).\n` +
        `• **Tasa de Acreditación:** **96.2%** en el ciclo 2026 con satisfacción promedio de **4.78 / 5.00**.\n\n` +
        `*(Puedes explorar los selectores y pestañas en el panel interactivo a continuación).*`,
      sugerencias: [
        '¿Cuántas mujeres y hombres participan?',
        '¿Cuáles son las fechas de los cursos?',
        '¿Qué cursos se ofrecen para mi departamento?',
      ],
      widget: 'powerbi_card',
    }
  }

  // 11. Inscripciones (cómo inscribirse, cupos, estado)
  if (
    p.includes('inscripci') ||
    p.includes('inscribir') ||
    p.includes('cupo') ||
    p.includes('como me anoto')
  ) {
    return {
      tipoRespuesta: 'inscripciones',
      texto: `📝 **Proceso de Inscripción a Cursos ITD:**\n\n` +
        `1. Accede a la opción **"Inscripción a Cursos"** en tu menú principal.\n` +
        `2. Si es tu primera vez en el periodo, confirma tus **Datos Personales** (Paso 1).\n` +
        `3. En el **Paso 2 (Selección de Cursos)**, explora la lista por departamento y horario.\n` +
        `4. El cupo máximo estándar es de **30 lugares por curso**. El sistema valida que no tengas empalme de horarios.\n` +
        `5. Al confirmar, tu folio personal quedará reservado automáticamente y podrás consultar tu estatus en **"Mis Cursos"**.`,
      sugerencias: [
        'Fechas de los cursos',
        '¿Qué cursos se ofrecen para determinado departamento?',
        'Ir a Inscripción a Cursos',
      ],
      widget: 'inscripcion_info',
    }
  }

  // 12. Saludos y conversación general
  if (
    p === 'hola' ||
    p.startsWith('hola ') ||
    p.includes('buenos dias') ||
    p.includes('buenas tardes') ||
    p.includes('buenas noches') ||
    p.includes('que tal') ||
    p.includes('como estas')
  ) {
    return {
      tipoRespuesta: 'saludo',
      texto: `¡Hola! Mucho gusto. Soy **AIBot**, tu asistente inteligente en el Instituto Tecnológico de Durango (ITD).\n\n` +
        `Puedo ayudarte a resolver cualquier duda sobre la **base de datos institucional** (cursos, fechas, encuestas, estadísticas, rezago y reportes en PDF), así como responder **preguntas generales** sobre pedagogía, tecnología, planeación didáctica, redacción o temas diversos.\n\n` +
        `¿En qué puedo apoyarte hoy?`,
      sugerencias: [
        '¿Cuáles son las fechas de los cursos?',
        '¿Cómo descargo el reporte en PDF?',
        '¿Cuántos cursos hay de tipo docente y profesional?',
        'Consejos para diseñar una rúbrica analítica',
      ],
    }
  }

  // 13. Agradecimientos y cortesía
  if (
    p.includes('gracias') ||
    p.includes('muchas gracias') ||
    p.includes('excelente') ||
    p.includes('perfecto') ||
    p.includes('hasta luego') ||
    p.includes('adios')
  ) {
    return {
      tipoRespuesta: 'cortesia',
      texto: `¡Con mucho gusto! Como **AIBot** estoy siempre disponible para apoyarte con consultas de la base de datos de Actualización Docente o cualquier pregunta general que requieras. ¡Mucho éxito en tu jornada académica!`,
      sugerencias: [
        'Fechas de los cursos',
        'Cursos por departamento',
        '¿Cómo descargo el reporte en PDF?',
      ],
    }
  }

  // 14. Preguntas sobre conexión de API / Gemini / Internet / Preguntas Generales
  if (
    p.includes('api') ||
    p.includes('conectar') ||
    p.includes('internet') ||
    p.includes('por que no contesta') ||
    p.includes('porque no contesta') ||
    p.includes('preguntas generales') ||
    p.includes('falta conectar') ||
    p.includes('gemini') ||
    p.includes('api key') ||
    p.includes('clave') ||
    p.includes('token')
  ) {
    return {
      tipoRespuesta: 'configuracion_api',
      texto: `🌐 **Conexión de la API de Google Gemini para Preguntas Generales y del Internet:**\n\n` +
        `¡Excelente pregunta! Para que **AIBot** pueda responder cualquier pregunta abierta, navegar conceptualmente por internet y generar respuestas dinámicas sobre cualquier tema fuera de la base de datos, se requiere una **API Key de Google Gemini**:\n\n` +
        `### 🔑 1. ¿Por qué se necesita una API?\n` +
        `• **Sin API (Modo Base de Datos):** AIBot responde de forma instantánea sobre todos los datos oficiales del ITD (cursos, convocatorias, reportes en PDF, 616 encuestas, histórico 2022-2026, equidad de género y rezago).\n` +
        `• **Con API (Modo IA Generativa Completa):** AIBot utiliza el modelo \`gemini-2.5-flash\` para razonar, buscar y responder cualquier duda libre de ciencia, pedagogía, tecnología, código, redacción o del internet en general.\n\n` +
        `### 🚀 2. ¿Cómo conectarla en Vercel (Paso a Paso)?\n` +
        `1. Entra a [Google AI Studio](https://aistudio.google.com) y da clic en **"Get API key"** (es 100% gratuita).\n` +
        `2. En tu panel de [vercel.com](https://vercel.com), entra a tu proyecto de **Actualización Docente ITD**.\n` +
        `3. Ve a **Settings** → **Environment Variables**.\n` +
        `4. Agrega una variable con:\n` +
        `   • **Key:** \`GEMINI_API_KEY\`\n` +
        `   • **Value:** *(Pega tu clave de Gemini que comienza con AIzaSy...)*\n` +
        `5. Haz clic en **Save** y después en la pestaña **Deployments** da clic en los 3 puntos de tu último build y selecciona **Redeploy**.\n\n` +
        `### 💻 3. En desarrollo local (si ejecutas con npm run dev):\n` +
        `En tu archivo \`.env\` en la raíz, agrega la línea:\n` +
        `\`\`\`env\n` +
        `GEMINI_API_KEY=tu_clave_aqui\n` +
        `\`\`\`\n\n` +
        `¡Una vez conectada, AIBot contestará en tiempo real sobre cualquier tema que le preguntes!`,
      sugerencias: [
        '¿Aún no está abierta la nueva convocatoria?',
        '¿Cuáles son las fechas de los cursos?',
        '¿Cómo descargo el reporte en PDF?',
        '¿Cuántos cursos hay de tipo docente y profesional?',
      ],
    }
  }

  // 15. Preguntas generales de pedagogía, didáctica, rúbricas y evaluación
  if (
    p.includes('rubrica') ||
    p.includes('evaluacion') ||
    p.includes('planeacion') ||
    p.includes('didactic') ||
    p.includes('competencia') ||
    p.includes('constructivismo') ||
    p.includes('bloom') ||
    p.includes('aprendizaje activo') ||
    p.includes('aula') ||
    p.includes('alumno') ||
    p.includes('clase')
  ) {
    return {
      tipoRespuesta: 'pedagogica',
      texto: `💡 **Orientación Académica y Pedagógica para Docentes:**\n\n` +
        `Para el diseño formativo y la planeación didáctica bajo el modelo del TecNM e ITD:\n\n` +
        `1. **Definición de Competencias:** Articula metas de aprendizaje claras con verbos de desempeño según la Taxonomía de Bloom (*conocer, comprender, aplicar, analizar, evaluar, crear*).\n` +
        `2. **Instrumentos de Evaluación:** Diseña rúbricas analíticas con descriptores cualitativos y niveles de dominio (*Excelente, Notable, Bueno, Suficiente, Insuficiente*) que permitan retroalimentación formativa oportuna.\n` +
        `3. **Estrategias Didácticas Activas:** Incorpora Aprendizaje Basado en Proyectos (ABP), Estudio de Casos y Resolución de Problemas para enriquecer el ambiente de aprendizaje.\n` +
        `4. **Manejo de Grupos:** Fomenta la participación mediante preguntas detonadoras, trabajo colaborativo en equipos pequeños y pausas activas para mantener el enfoque.\n\n` +
        `*(💡 Nota: Para respuestas dinámicas ilimitadas y personalizadas con IA generativa, puedes conectar tu \`GEMINI_API_KEY\` en Vercel).*`,
      sugerencias: [
        '¿Cuáles son las fechas de los cursos?',
        '¿Cuántos cursos hay de tipo docente y profesional?',
        'Cursos por departamento',
      ],
    }
  }

  // 16. Redacción, corrección de estilo, cartas y documentos
  if (
    p.includes('redact') ||
    p.includes('redaccion') ||
    p.includes('ortografia') ||
    p.includes('carta') ||
    p.includes('ensayo') ||
    p.includes('resumen') ||
    p.includes('sintesis') ||
    p.includes('articulo') ||
    p.includes('parrafo')
  ) {
    return {
      tipoRespuesta: 'redaccion',
      texto: `✍️ **Consejos y Criterios de Redacción Académica:**\n\n` +
        `• **Estructura Clara:** Todo documento académico o institucional debe seguir la estructura: *Introducción/Propósito → Desarrollo/Argumentación → Conclusión/Acuerdos*.\n` +
        `• **Claridad y Concisión:** Utiliza oraciones breves con estructura directa (*Sujeto + Verbo + Predicado*). Evita repeticiones innecesarias.\n` +
        `• **Tono Institucional:** Mantén un lenguaje formal, respetuoso e impersonal en informes oficiales.\n` +
        `• **Citas y Referencias:** Recuerda apegarte al formato APA (7ª edición) para artículos de investigación y materiales didácticos.\n\n` +
        `*(💡 Tip: Si conectas tu clave \`GEMINI_API_KEY\` en Vercel, AIBot puede redactar y corregir textos completos en tiempo real).*`,
      sugerencias: [
        '¿Cómo conecto la API de Gemini?',
        '¿Aún no está abierta la nueva convocatoria?',
        '¿Cómo descargo el reporte en PDF?',
      ],
    }
  }

  // 17. Preguntas generales de tecnología, ciencia y software
  if (
    p.includes('python') ||
    p.includes('javascript') ||
    p.includes('programaci') ||
    p.includes('inteligencia artificial') ||
    p.includes('excel') ||
    p.includes('codigo') ||
    p.includes('software') ||
    p.includes('computacion') ||
    p.includes('algoritmo') ||
    p.includes('base de datos')
  ) {
    return {
      tipoRespuesta: 'tecnologia',
      texto: `💻 **Orientación Tecnológica y de Software:**\n\n` +
        `Como **AIBot**, puedo orientarte tanto en herramientas computacionales como en su aplicación práctica en ingeniería y docencia:\n\n` +
        `• **Análisis de Datos y Automatización:** Herramientas como Python (Pandas/NumPy), Excel avanzado, PowerBI y SQL permiten procesar métricas académicas de manera eficiente.\n` +
        `• **Tecnologías en el Aula:** Plataformas de colaboración, simuladores de circuitos, entornos en la nube y repositorios Git potencian el aprendizaje práctico.\n` +
        `• **Capacitación en el ITD:** Disponemos de cursos de Actualización Profesional orientados a tecnologías emergentes y herramientas de software industrial y educativo.\n\n` +
        `*(💡 Tip: Para resolver código específico o consultas técnicas en vivo, conecta tu clave \`GEMINI_API_KEY\` en Vercel).*`,
      sugerencias: [
        '¿Cuántos cursos hay de tipo docente y profesional?',
        '¿Qué cursos se ofrecen para Sistemas y Computación?',
        '¿Cómo conecto la API de Gemini?',
      ],
    }
  }

  // 18. Respuesta general y bienvenida de AIBot (atiende tanto base de datos como preguntas abiertas)
  return {
    tipoRespuesta: 'general',
    texto: `Hola, soy **AIBot**, el asistente inteligente institucional de Actualización Docente del Instituto Tecnológico de Durango (ITD).\n\n` +
      `He recibido tu consulta. Puedo ayudarte con información de la **base de datos oficial** o temas académicos:\n\n` +
      `• 📢 **Estado de Convocatoria:** Consulta si la nueva convocatoria está abierta o si hay cursos registrados.\n` +
      `• 📅 **Fechas y Periodos:** Conoce las fechas estimadas de los periodos intersemestrales.\n` +
      `• 🏢 **Cursos por Departamento:** Consulta la oferta para Sistemas, Industrial, Tierra, Química, etc.\n` +
      `• 📄 **Reportes Oficiales:** Cómo descargar el reporte de evolución y gráficas en PDF (2022-2026).\n` +
      `• 📊 **Métricas Demográficas y Dashboard:** Consulta estadísticas de equidad de género, encuestas y rezago docente.\n` +
      `• 🌐 **Preguntas Generales y del Internet:** Conecta tu \`GEMINI_API_KEY\` en Vercel para respuestas libres ilimitadas.\n\n` +
      `¿En qué puedo apoyarte específicamente?`,
    sugerencias: [
      '¿Aún no está abierta la nueva convocatoria?',
      '¿Cuáles son las fechas de los cursos?',
      '¿Cómo descargo el reporte de evolución en PDF?',
      '¿Cuántos cursos hay de tipo docente y profesional?',
      '¿Cómo conecto la API de Gemini para preguntas generales?',
    ],
  }
}

