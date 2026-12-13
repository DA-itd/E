import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../../lib/supabaseClient'
import { formatearRangoFechas } from '../../lib/formatoFechas'
import {
  esConvocatoriaExtemporanea,
  esPeriodoExtemporaneo,
  etiquetaPeriodoCorto,
  normalizarSemanaPeriodo,
  seleccionarConvocatoriaPrincipal,
} from '../../lib/preregistroCursoMatch'
import {
  MAX_CURSOS_POR_CONVOCATORIA,
  contarCursosEnMismaCategoria,
  esCursoExtemporaneo,
  formatearHorarioCurso,
  hayTraslapeHorarioYFecha,
} from '../../lib/validacionCursos'
import BotonEscuchar from '../BotonEscuchar'

export default function PasoCursos({ docente, onSiguiente, onRegresar }) {
  const [cargando, setCargando] = useState(true)
  const [convocatorias, setConvocatorias] = useState([])
  const [cursos, setCursos] = useState([])
  const [cupos, setCupos] = useState({})
  const [misActivas, setMisActivas] = useState([]) // [{id, curso_id, folio_personal, cursos}]
  const [seleccion, setSeleccion] = useState([]) // curso_id seleccionados en convocatorias abiertas
  const [semanaActiva, setSemanaActiva] = useState(null)
  const [busqueda, setBusqueda] = useState('')
  const [avisoCupo, setAvisoCupo] = useState({})
  const [liberando, setLiberando] = useState(null)
  const [debugError, setDebugError] = useState('')

  useEffect(() => {
    cargar()
  }, [])

  async function cargar() {
    setCargando(true)
    const hoy = new Date().toISOString().slice(0, 10)

    let { data: convData, error: convError } = await supabase
      .from('convocatorias')
      .select('*')
      .eq('activo', true)
      .order('fecha_inicio', { ascending: false })

    if (!convData || convData.length === 0) {
      const { data: ultimaConv } = await supabase
        .from('convocatorias')
        .select('*')
        .order('fecha_inicio', { ascending: false })
        .limit(1)
      if (ultimaConv && ultimaConv.length > 0) {
        convData = ultimaConv
      }
    }

    const convIds = (convData || []).map((c) => c.id)

    const [resCursos, resCupo, resMis] = await Promise.all([
      convIds.length
        ? supabase.from('cursos').select('*').in('convocatoria_id', convIds).eq('status', 'activo').order('semana')
        : Promise.resolve({ data: [] }),
      supabase.from('vista_cupo_cursos').select('*'),
      supabase
        .from('inscripciones')
        .select('id, curso_id, folio_personal, cursos(id, convocatoria_id, nombre, semana, fecha_inicio, fecha_fin, hora_inicio, hora_fin, horario)')
        .eq('docente_id', docente.id)
        .eq('estado', 'activo'),
    ])
    
    if (convError) console.error("Error convocatorias:", convError)
    if (resCursos.error) console.error("Error cursos:", resCursos.error)
    if (resCupo.error) console.error("Error cupo (vista):", resCupo.error)
    if (resMis.error) console.error("Error inscripciones:", resMis.error)
    
    let errorMsg = ''
    if (convError) errorMsg += 'ConvErr: ' + convError.message + ' | '
    if (resCursos.error) errorMsg += 'CursosErr: ' + resCursos.error.message + ' | '
    if (resCupo.error && resCupo.error.code !== '42P01') errorMsg += 'CupoErr: ' + resCupo.error.message + ' | ' // 42P01 es undefined_table
    if (resMis.error) errorMsg += 'MisErr: ' + resMis.error.message + ' | '
    if (errorMsg) setDebugError(errorMsg)
    
    const { data: cursosData } = resCursos
    const { data: cupoData } = resCupo
    const { data: misData } = resMis

    const convExtemporaneaIds = new Set(
      (convData || []).filter((c) => esConvocatoriaExtemporanea(c)).map((c) => c.id)
    )
    const cursosNormalizados = (cursosData || []).map((c) => {
      const esExt = esPeriodoExtemporaneo(c.semana) || convExtemporaneaIds.has(c.convocatoria_id)
      return {
        ...c,
        semanaGrupo: esExt ? 'Extemporáneo' : normalizarSemanaPeriodo(c.semana || ''),
      }
    })

    const convIdSet = new Set(convIds)
    const cursosIdsAbiertos = new Set(cursosNormalizados.map((c) => c.id))
    // Excluir inscripciones históricas de convocatorias pasadas (cerradas), que conservan estado = 'activo'.
    const activasVigentes = (misData || []).filter(
      (r) => cursosIdsAbiertos.has(r.curso_id) || convIdSet.has(r.cursos?.convocatoria_id)
    )

    setConvocatorias(convData || [])
    setCursos(cursosNormalizados)
    const mapaCupo = {}
    ;(cupoData || []).forEach((c) => (mapaCupo[c.curso_id] = c))
    setCupos(mapaCupo)
    setMisActivas(activasVigentes)
    setSeleccion(activasVigentes.map((r) => r.curso_id))

    const ordenSemana = (s) => (s === 'PERIODO_1' ? 1 : s === 'PERIODO_2' ? 2 : s === 'Extemporáneo' ? 4 : 3)
    const semanas = [...new Set(cursosNormalizados.map((c) => c.semanaGrupo))].sort(
      (a, b) => ordenSemana(a) - ordenSemana(b) || a.localeCompare(b)
    )

    // Si los periodos regulares ya cerraron o concluyeron en fecha y hay registro
    // extemporáneo abierto, mostrar primero "Extemporáneo" para que no quede oculto.
    const tieneVigenteEn = (sem) =>
      cursosNormalizados.some(
        (c) =>
          c.semanaGrupo === sem &&
          !c.cerrado_manualmente &&
          (!c.fecha_fin || String(c.fecha_fin).slice(0, 10) >= hoy)
      )
    const primeraSemanaVigente =
      semanas.find((s) => s !== 'Extemporáneo' && tieneVigenteEn(s)) ||
      (semanas.includes('Extemporáneo') ? 'Extemporáneo' : semanas[0] || null)

    setSemanaActiva((prev) => (prev && semanas.includes(prev) ? prev : primeraSemanaVigente))

    setCargando(false)
  }

  const semanasDisponibles = useMemo(() => {
    const infoPorSemana = {}
    for (const c of cursos) {
      const clave = c.semanaGrupo || normalizarSemanaPeriodo(c.semana || '')
      if (!infoPorSemana[clave]) {
        infoPorSemana[clave] = { fechaInicio: c.fecha_inicio, fechaFin: c.fecha_fin }
      } else {
        if (c.fecha_inicio && (!infoPorSemana[clave].fechaInicio || c.fecha_inicio < infoPorSemana[clave].fechaInicio)) {
          infoPorSemana[clave].fechaInicio = c.fecha_inicio
        }
        if (c.fecha_fin && (!infoPorSemana[clave].fechaFin || c.fecha_fin > infoPorSemana[clave].fechaFin)) {
          infoPorSemana[clave].fechaFin = c.fecha_fin
        }
      }
    }
    const ordenSemana = (s) => (s === 'PERIODO_1' ? 1 : s === 'PERIODO_2' ? 2 : s === 'Extemporáneo' ? 4 : 3)
    return Object.entries(infoPorSemana)
      .map(([semana, info]) => ({ semana, ...info }))
      .sort((a, b) => ordenSemana(a.semana) - ordenSemana(b.semana) || (a.fechaInicio > b.fechaInicio ? 1 : -1))
  }, [cursos])

  const cursosDeLaSemana = useMemo(() => {
    if (busqueda.trim()) {
      const q = busqueda.trim().toLowerCase()
      return cursos.filter(
        (c) =>
          c.nombre?.toLowerCase().includes(q) ||
          c.folio?.toLowerCase().includes(q) ||
          c.instructor?.toLowerCase().includes(q)
      )
    }
    return cursos.filter((c) => (c.semanaGrupo || normalizarSemanaPeriodo(c.semana || '')) === semanaActiva)
  }, [cursos, semanaActiva, busqueda])

  const cursosActivosSeleccionados = useMemo(() => {
    const mapaCursos = new Map()
    cursos.forEach((c) => mapaCursos.set(c.id, c))
    misActivas.forEach((r) => {
      if (r.cursos && !mapaCursos.has(r.curso_id)) {
        mapaCursos.set(r.curso_id, r.cursos)
      }
    })
    return seleccion.map((id) => mapaCursos.get(id)).filter(Boolean)
  }, [cursos, misActivas, seleccion])

  async function liberarCurso(curso) {
    const inscripcion = misActivas.find((r) => r.curso_id === curso.id)
    if (!inscripcion) return
    if (!confirm(`¿Seguro que quieres liberar tu lugar en "${curso.nombre}"? Otro docente podrá tomarlo.`)) return

    setLiberando(curso.id)
    const { error } = await supabase
      .from('inscripciones')
      .update({ estado: 'cancelado', fecha_cancelacion: new Date().toISOString() })
      .eq('id', inscripcion.id)
    setLiberando(null)

    if (!error) {
      const horarioTexto = formatearHorarioCurso(curso)
      supabase.functions
        .invoke('send-email', {
          body: {
            tipo: 'cancelacion',
            email: docente.email,
            nombre: docente.nombre_completo,
            cursos: [
              {
                nombre: curso.nombre,
                folio_personal: inscripcion.folio_personal,
                fechas: formatearRangoFechas(curso.fecha_inicio, curso.fecha_fin),
                horario: horarioTexto === 'Horario por confirmar' ? '' : horarioTexto,
                lugar: curso.lugar,
              },
            ],
          },
        })
        .catch(() => {})
      await cargar()
    }
  }

  function toggleCurso(curso) {
    setAvisoCupo((prev) => ({ ...prev, [curso.id]: null }))
    const yaEstaba = misActivas.some((r) => r.curso_id === curso.id)

    if (yaEstaba) {
      liberarCurso(curso)
      return
    }

    if (curso.cerrado_manualmente) {
      setAvisoCupo((prev) => ({ ...prev, [curso.id]: 'Las inscripciones para este curso están cerradas.' }))
      return
    }

    if (seleccion.includes(curso.id)) {
      setSeleccion((prev) => prev.filter((id) => id !== curso.id))
      return
    }

    const cupo = cupos[curso.id]
    const disponibles = cupo ? cupo.disponibles : curso.cupo_max
    if (disponibles <= 0) {
      setAvisoCupo((prev) => ({ ...prev, [curso.id]: 'Este curso ya no tiene cupo disponible.' }))
      return
    }

    // El límite de 2 cursos aplica por convocatoria regular sin contar cursos extemporáneos
    // ni convocatorias pasadas ya cerradas.
    const totalMismaCategoria = contarCursosEnMismaCategoria(
      curso,
      cursosActivosSeleccionados,
      convocatorias
    )
    if (totalMismaCategoria >= MAX_CURSOS_POR_CONVOCATORIA) {
      const esExt = esCursoExtemporaneo(curso, convocatorias)
      setAvisoCupo((prev) => ({
        ...prev,
        [curso.id]: esExt
          ? 'Ya alcanzaste el máximo de 2 cursos en esta convocatoria extemporánea.'
          : 'Ya seleccionaste 2 cursos en esta convocatoria regular. Libera uno para elegir otro.',
      }))
      return
    }

    const cursoEmpalmado = cursosActivosSeleccionados.find((otro) =>
      hayTraslapeHorarioYFecha(curso, otro)
    )
    if (cursoEmpalmado) {
      setAvisoCupo((prev) => ({
        ...prev,
        [curso.id]: `Las fechas y horario de este curso se empalman con "${cursoEmpalmado.nombre}".`,
      }))
      return
    }

    setSeleccion((prev) => [...prev, curso.id])
  }

  if (cargando) {
    return <p className="text-center text-itd-navyDark/50 py-12">Cargando cursos…</p>
  }

  if (convocatorias.length === 0) {
    return (
      <div className="bg-white rounded-2xl border border-itd-navy/10 p-8 text-center text-itd-navyDark/60">
        No hay ninguna convocatoria abierta en este momento. Vuelve a intentarlo cuando se abra el
        siguiente periodo.
        {debugError && <div className="mt-4 text-xs text-red-500 font-mono">DEBUG: {debugError}</div>}
      </div>
    )
  }

  const idsYaInscritos = misActivas.map((r) => r.curso_id)
  const nuevasSeleccionadas = seleccion.filter((id) => !idsYaInscritos.includes(id))
  const convPrincipal = seleccionarConvocatoriaPrincipal(convocatorias)
  const seleccionadosRegulares = cursosActivosSeleccionados.filter(
    (c) => !esCursoExtemporaneo(c, convocatorias) && (!convPrincipal || c.convocatoria_id === convPrincipal.id)
  )
  const seleccionadosExtemporaneos = cursosActivosSeleccionados.filter((c) =>
    esCursoExtemporaneo(c, convocatorias)
  )

  return (
    <div className="bg-white rounded-2xl border border-itd-navy/10 shadow-sm p-6 sm:p-8">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="font-display text-xl font-semibold text-itd-navy">Selección de Cursos</h2>
            <BotonEscuchar texto="Selección de cursos. Puedes elegir hasta dos cursos en el periodo regular, siempre que no se empalmen en fechas y horarios." />
          </div>
          <p className="text-sm text-itd-navyDark/60">
            Seleccionados en periodo regular: <strong>{seleccionadosRegulares.length} / {MAX_CURSOS_POR_CONVOCATORIA}</strong>
            {seleccionadosExtemporaneos.length > 0 && (
              <span> · +{seleccionadosExtemporaneos.length} extemporáneo(s)</span>
            )}
            {idsYaInscritos.length > 0 && ' (incluye los cursos vigentes que ya tenías inscritos)'}
          </p>
        </div>
        <input
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
          placeholder="Buscar curso…"
          className="rounded-lg border border-itd-navy/20 px-3 py-2 text-sm w-full sm:w-64"
        />
      </div>

      {/* Selector de semana */}
      <div className="flex gap-2 mb-4 flex-wrap">
        {semanasDisponibles.map(({ semana, fechaInicio, fechaFin }) => {
          const esExt = esPeriodoExtemporaneo(semana)
          return (
            <button
              key={semana}
              onClick={() => {
                setSemanaActiva(semana)
                setBusqueda('')
              }}
              className={`rounded-lg px-4 py-2 text-sm font-medium border transition-colors cursor-pointer ${
                semana === semanaActiva && !busqueda.trim()
                  ? esExt
                    ? 'bg-purple-800 text-white border-purple-800'
                    : 'bg-itd-navy text-white border-itd-navy'
                  : esExt
                    ? 'bg-purple-50 text-purple-900 border-purple-200 hover:bg-purple-100'
                    : 'bg-white text-itd-navyDark/70 border-itd-navy/15 hover:bg-itd-sand'
              }`}
            >
              <div>{esExt ? '📌 Registro Extemporáneo' : etiquetaPeriodoCorto(semana)}</div>
              <div className={`text-[11px] font-normal ${semana === semanaActiva && !busqueda.trim() ? 'text-white/75' : 'text-itd-navyDark/50'}`}>
                {esExt ? 'Cursos dirigidos / fechas especiales' : formatearRangoFechas(fechaInicio, fechaFin)}
              </div>
            </button>
          )
        })}
      </div>

      {!busqueda.trim() &&
        semanaActiva !== 'Extemporáneo' &&
        semanasDisponibles.some((s) => s.semana === 'Extemporáneo') && (
          <div className="mb-4 rounded-xl border border-purple-200 bg-purple-50/80 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-purple-950">
            <span>
              📌 Hay <strong>{cursos.filter((c) => c.semanaGrupo === 'Extemporáneo').length}</strong> curso(s) con{' '}
              <strong>registro extemporáneo abierto</strong>.
            </span>
            <button
              type="button"
              onClick={() => setSemanaActiva('Extemporáneo')}
              className="rounded-lg bg-purple-700 hover:bg-purple-800 text-white px-3 py-1 font-semibold cursor-pointer"
            >
              Ver registro extemporáneo →
            </button>
          </div>
        )}

      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {cursosDeLaSemana.map((curso) => {
          const cupo = cupos[curso.id]
          const disponibles = cupo ? cupo.disponibles : curso.cupo_max
          const cupoLleno = disponibles <= 0
          const cerrado = Boolean(curso.cerrado_manualmente)
          const seleccionado = seleccion.includes(curso.id)
          const yaEstaba = idsYaInscritos.includes(curso.id)
          const horarioTexto = formatearHorarioCurso(curso)

          return (
            <button
              key={curso.id}
              type="button"
              onClick={() => toggleCurso(curso)}
              disabled={liberando === curso.id}
              className={`text-left rounded-xl border p-4 transition-colors ${
                seleccionado
                  ? 'border-itd-navy bg-itd-navy/5'
                  : cupoLleno || cerrado
                  ? 'border-gray-200 bg-gray-50 opacity-60'
                  : 'border-itd-navy/10 hover:border-itd-navy/30'
              }`}
            >
              <div className="flex flex-wrap items-center gap-1.5 mb-2">
                <span
                  className={`inline-block text-[10px] font-semibold uppercase tracking-wide px-2 py-0.5 rounded-full ${
                    curso.tipo === 'Profesional'
                      ? 'bg-purple-100 text-purple-700'
                      : 'bg-blue-100 text-blue-700'
                  }`}
                >
                  {curso.tipo}
                </span>
                {esPeriodoExtemporaneo(curso.semanaGrupo || curso.semana) && (
                  <span className="inline-block text-[10px] font-semibold uppercase tracking-wide px-2 py-0.5 rounded-full bg-purple-50 text-purple-800 border border-purple-200">
                    Extemporáneo
                  </span>
                )}
              </div>
              <p className="font-medium text-sm text-itd-navyDark leading-snug">{curso.nombre}</p>
              <p className="text-xs text-itd-navyDark/60 mt-2">
                🗓️ {formatearRangoFechas(curso.fecha_inicio, curso.fecha_fin)}
              </p>
              <p className="text-xs text-itd-navyDark/60">
                🕐 {horarioTexto}
              </p>
              <p className="text-xs text-itd-navyDark/60">📍 {curso.lugar || (curso.modalidad === 'Virtual' ? 'Virtual' : 'Por definir')}</p>

              {yaEstaba ? (
                <p className="text-xs mt-2 font-medium text-green-700">
                  {liberando === curso.id ? 'Liberando…' : 'Ya inscrito · toca para liberar tu lugar'}
                </p>
              ) : cerrado ? (
                <p className="text-xs mt-2 font-medium text-itd-guinda">Inscripciones cerradas</p>
              ) : (
                <p className={`text-xs mt-2 font-medium ${cupoLleno ? 'text-itd-guinda' : 'text-itd-navy/70'}`}>
                  {cupoLleno ? 'Cupo lleno' : `${disponibles} lugares disponibles`}
                </p>
              )}
              {avisoCupo[curso.id] && (
                <p className="text-xs mt-2 text-itd-guinda font-medium">{avisoCupo[curso.id]}</p>
              )}
            </button>
          )
        })}
        {cursosDeLaSemana.length === 0 && (
          <p className="col-span-full text-sm text-itd-navyDark/50 py-6 text-center">
            No hay cursos que coincidan con tu búsqueda en esta semana.
          </p>
        )}
      </div>

      {debugError && <div className="mt-4 mb-4 text-xs bg-red-100 text-red-700 p-2 rounded font-mono">DEBUG: {debugError}</div>}
      <div className="flex justify-between items-center mt-8">
        <button onClick={onRegresar} className="text-sm text-itd-navyDark/60 hover:text-itd-navyDark">
          ← Regresar
        </button>
        <div className="flex items-center gap-3">
          {nuevasSeleccionadas.length === 0 && (
            <span className="text-xs text-itd-navyDark/50">Selecciona al menos un curso nuevo</span>
          )}
          <button
            onClick={() => onSiguiente(nuevasSeleccionadas, cursos)}
            disabled={nuevasSeleccionadas.length === 0}
            className="rounded-lg bg-itd-navy text-white px-6 py-2.5 text-sm font-medium hover:bg-itd-navyDark disabled:opacity-40 disabled:cursor-not-allowed"
          >
            Confirmar →
          </button>
        </div>
      </div>
    </div>
  )
}
