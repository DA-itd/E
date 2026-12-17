// src/components/AdminConstancias.jsx
import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabaseClient'
import { formatearRangoFechas } from '../lib/formatoFechas'
import { descargarConstancia } from '../lib/constancias'
import { dividirCoInstructores, esInstructorEnCampo } from '../lib/instructores'

function normalizar(texto) {
  if (texto === null || texto === undefined) return ''
  return String(texto)
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
}

// Formateo de fechas a prueba de fallos: nunca lanza excepciones por fechas nulas o formatos históricos
function formatearFechasSeguro(inicio, fin) {
  if (!inicio && !fin) return 'Fechas registradas en constancia'
  try {
    if (typeof formatearRangoFechas === 'function') {
      const res = formatearRangoFechas(inicio, fin)
      if (res && typeof res === 'string' && !res.includes('undefined') && !res.includes('NaN')) {
        return res
      }
    }
  } catch {
    // Si falla formatearRangoFechas por nulo o formato no estándar
  }
  const strIni = inicio ? String(inicio).trim() : ''
  const strFin = fin ? String(fin).trim() : ''
  if (strIni && strFin && strIni !== strFin) {
    return `${strIni} al ${strFin}`
  }
  return strIni || strFin || 'Fechas registradas en constancia'
}

// Limpia títulos profesionales y honoríficos (Dr., Ing., Mtro., etc.)
function limpiarTitulos(texto) {
  return normalizar(texto)
    .replace(/\b(DR|DRA|ING|MTRO|MTRA|LIC|DOC|PHD|MC|MA|PROF|PROFA|ARQ|CP|C\.P\.)\b\.?/gi, '')
    .replace(/[.,\-_/]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function obtenerPalabrasClave(texto) {
  const ignorar = new Set(['DE', 'DEL', 'LA', 'LAS', 'LOS', 'SAN', 'SANTA', 'Y', 'E'])
  return limpiarTitulos(texto)
    .split(' ')
    .filter((p) => p.length > 2 && !ignorar.has(p))
}

// Comprueba si dos nombres corresponden a la misma persona de forma rigurosa
// Evita falsos positivos entre personas con nombres o apellidos compartidos (ej. José Luis vs José Lauro)
function sonMismaPersona(nom1, nom2) {
  if (!nom1 || !nom2) return false
  const n1 = limpiarTitulos(nom1)
  const n2 = limpiarTitulos(nom2)
  if (!n1 || !n2) return false
  if (n1 === n2) return true

  const palabras1 = obtenerPalabrasClave(nom1)
  const palabras2 = obtenerPalabrasClave(nom2)
  if (palabras1.length === 0 || palabras2.length === 0) return false

  // Caso 1: Exactamente las mismas palabras en cualquier orden
  if (palabras1.length === palabras2.length && palabras1.every((p) => palabras2.includes(p))) {
    return true
  }

  // Palabras diferentes en cada lado
  const dif1 = palabras1.filter((p) => !palabras2.includes(p))
  const dif2 = palabras2.filter((p) => !palabras1.includes(p))

  // Si AMBOS tienen nombres/apellidos diferentes, son personas distintas
  // Ejemplo: "JOSE LAURO SOLIS GALLEGOS" vs "JOSE LUIS SOLIS HERNANDEZ":
  // dif1=["LAURO", "GALLEGOS"] y dif2=["LUIS", "HERNANDEZ"] => false definitivo
  if (dif1.length > 0 && dif2.length > 0) {
    return false
  }

  // Caso 2: Una es un subconjunto de la otra (ej. omitieron segundo nombre o segundo apellido)
  const comunes = palabras1.filter((p) => palabras2.includes(p))
  if (comunes.length >= 2 && (dif1.length === 0 || dif2.length === 0)) {
    return true
  }

  return false
}

// Verifica si un docente es instructor o co-instructor del curso
function esInstructorDelCurso(campoInstructor, nombreDocente) {
  if (!campoInstructor || !nombreDocente) return false
  const strInst = typeof campoInstructor === 'string' ? campoInstructor : String(campoInstructor || '')
  if (!strInst.trim()) return false

  // Soporta cursos con co-instructores separados por ',', ';', '/', ' e ', ' y ', o saltos de línea
  const lista = strInst
    .split(/[,;\/\n]+|\s+y\s+|\s+e\s+/i)
    .map((s) => s.trim())
    .filter(Boolean)

  return lista.some((inst) => sonMismaPersona(inst, nombreDocente))
}

function esAprobadoHistorial(val) {
  if (val === null || val === undefined || val === '') return true
  const s = String(val).toLowerCase().trim()
  if (s === 'no' || s === 'false' || s === '0' || s === 'cancelado' || s === 'reprobado' || s === 'baja') return false
  return true
}

// Garantiza que la entidad curso sea siempre un objeto plano seguro para React y PDF
function normalizarCurso(cursoRaw, fallback = {}) {
  const c = Array.isArray(cursoRaw) ? cursoRaw[0] : cursoRaw
  if (c && typeof c === 'object') {
    return {
      id: c.id || fallback.id || 'curso',
      nombre: c.nombre || fallback.nombre || 'Curso Registrado',
      folio: c.folio || fallback.folio || 'S/F',
      instructor: c.instructor || fallback.instructor || '',
      horas: c.horas ?? fallback.horas ?? 30,
      fecha_inicio: c.fecha_inicio ?? fallback.fecha_inicio ?? null,
      fecha_fin: c.fecha_fin ?? fallback.fecha_fin ?? null,
      fecha_curso_texto: c.fecha_curso_texto ?? fallback.fecha_curso_texto ?? null,
      convocatorias: c.convocatorias || fallback.convocatorias || null,
      departamento: c.departamento || fallback.departamento || 'Instituto Tecnológico de Durango',
      tipo: c.tipo || fallback.tipo || 'Docente',
      status: c.status || fallback.status || 'Activo',
    }
  }
  return {
    id: fallback.id || 'curso',
    nombre: fallback.nombre || 'Curso Registrado',
    folio: fallback.folio || 'S/F',
    instructor: fallback.instructor || '',
    horas: fallback.horas ?? 30,
    fecha_inicio: fallback.fecha_inicio ?? null,
    fecha_fin: fallback.fecha_fin ?? null,
    fecha_curso_texto: fallback.fecha_curso_texto ?? null,
    convocatorias: fallback.convocatorias || null,
    departamento: fallback.departamento || 'Instituto Tecnológico de Durango',
    tipo: fallback.tipo || 'Docente',
    status: fallback.status || 'Activo',
  }
}

export default function AdminConstancias() {
  const [todosDocentes, setTodosDocentes] = useState([])
  const [todosCursos, setTodosCursos] = useState([])
  const [cargandoLista, setCargandoLista] = useState(true)
  const [busqueda, setBusqueda] = useState('')
  const [docenteSel, setDocenteSel] = useState(null)
  const [inscripciones, setInscripciones] = useState([])
  const [cursosComoInstructor, setCursosComoInstructor] = useState([])
  const [cargandoDetalle, setCargandoDetalle] = useState(false)
  const [generando, setGenerando] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    cargarDatosIniciales()
  }, [])

  async function cargarDatosIniciales() {
    setCargandoLista(true)
    setError('')
    try {
      const [{ data: docentesData, error: errDoc }, { data: cursosData, error: errCur }] =
        await Promise.all([
          supabase
            .from('docentes')
            .select('id, nombre_completo, email, departamento')
            .order('nombre_completo'),
          supabase
            .from('cursos')
            .select('id, folio, nombre, instructor, departamento, fecha_inicio, fecha_fin, horas, tipo, status, convocatorias(nombre, mes, anio, fecha_inicio)')
            .not('instructor', 'is', null)
            .order('fecha_inicio', { ascending: false })
            .limit(2000),
        ])

      if (errDoc) console.warn('Error al cargar docentes:', errDoc)
      if (errCur) console.warn('Error al cargar cursos:', errCur)

      setTodosDocentes(docentesData || [])
      setTodosCursos(cursosData || [])
    } catch (e) {
      setError('No se pudo cargar la lista completa: ' + e.message)
    } finally {
      setCargandoLista(false)
    }
  }

  // Búsqueda inteligente tolerante a palabras, nombres y títulos (ej. "jose lauro", "solis gallegos")
  const sugerencias = useMemo(() => {
    const q = normalizar(busqueda)
    if (q.length < 2) return []

    const tokensQ = q.split(' ').filter((w) => w.length > 1)

    // 1. Docentes del catálogo oficial
    const docentesEncontrados = todosDocentes
      .filter((d) => {
        const nom = normalizar(d.nombre_completo)
        const em = normalizar(d.email)
        if (nom.includes(q) || em.includes(q)) return true
        if (tokensQ.length > 1) {
          const aciertos = tokensQ.filter((t) => nom.includes(t) || em.includes(t)).length
          if (aciertos >= Math.max(2, Math.ceil(tokensQ.length * 0.6))) return true
        }
        return false
      })
      .map((d) => ({
        id: d.id,
        tipoElemento: 'docente',
        nombre_completo: d.nombre_completo || 'Docente sin nombre',
        email: d.email || 'Sin correo',
        departamento: d.departamento || 'Sin departamento',
        badge: 'Docente registrado',
      }))

    // 2. Instructores de cursos (dividiendo co-instructores para que cada uno tenga búsqueda y Reconocimiento propio)
    const mapaInstructores = new Map()
    for (const c of todosCursos) {
      if (!c.instructor) continue
      const nomCurso = normalizar(c.nombre)
      const folioCurso = normalizar(c.folio)
      const listaInd = dividirCoInstructores(c.instructor)

      for (const instIndividual of listaInd) {
        const instNorm = normalizar(instIndividual)
        let coincide = instNorm.includes(q) || nomCurso.includes(q) || folioCurso.includes(q)
        if (!coincide && tokensQ.length > 1) {
          const aciertos = tokensQ.filter((t) => instNorm.includes(t) || nomCurso.includes(t)).length
          if (aciertos >= Math.max(2, Math.ceil(tokensQ.length * 0.6))) {
            coincide = true
          }
        }

        if (coincide) {
          const instructorClave = String(instIndividual).trim()
          const keyNorm = normalizar(instructorClave)
          if (instructorClave && !mapaInstructores.has(keyNorm)) {
            mapaInstructores.set(keyNorm, {
              id: `inst_${c.id}_${keyNorm}`,
              tipoElemento: 'instructor',
              nombre_completo: instructorClave,
              email: `Instructor del curso: ${c.nombre || ''}`,
              departamento: c.departamento || 'Desarrollo Académico',
              badge: 'Instructor de Curso',
              cursoDirecto: c,
            })
          }
        }
      }
    }

    const instructoresEncontrados = Array.from(mapaInstructores.values())

    // Combinar sin duplicar nombres de la misma persona
    const combinados = [...docentesEncontrados]
    for (const inst of instructoresEncontrados) {
      const yaExiste = combinados.some((d) => sonMismaPersona(d.nombre_completo, inst.nombre_completo))
      if (!yaExiste) {
        combinados.push(inst)
      }
    }

    return combinados.slice(0, 10)
  }, [busqueda, todosDocentes, todosCursos])

  async function seleccionar(item) {
    if (!item) return
    setDocenteSel(item)
    setBusqueda('')
    setCargandoDetalle(true)
    setError('')

    try {
      // Cursos como instructor: busca cualquier curso donde figure legítimamente como instructor o co-instructor
      const cursosImpartidos = todosCursos
        .filter((c) => esInstructorDelCurso(c.instructor, item.nombre_completo))
        .map((c) => normalizarCurso(c, { id: c.id, nombre: c.nombre, folio: c.folio, departamento: c.departamento }))
      setCursosComoInstructor(cursosImpartidos)

      // Si tiene ID real en la tabla docentes, buscar también inscripciones de cursos como alumno
      let inscripcionesActivas = []
      let historialConCurso = []

      if (item.tipoElemento === 'docente' && item.id && !String(item.id).startsWith('inst_')) {
        try {
          const { data: insData } = await supabase
            .from('inscripciones')
            .select('id, folio_personal, fecha_descarga, created_at, asistencia_aprobada, cursos(id, nombre, fecha_inicio, fecha_fin, horas, folio, tipo, departamento, convocatorias(nombre, mes, anio, fecha_inicio))')
            .eq('docente_id', item.id)
            .eq('estado', 'activo')
            .eq('asistencia_aprobada', true)
            .order('fecha_inscripcion', { ascending: false })

          inscripcionesActivas = (insData || []).map((i) => ({
            ...i,
            origen: 'activa',
            cursos: normalizarCurso(i.cursos, {
              id: `act_${i.id}`,
              folio: i.folio_personal,
              departamento: item.departamento,
            }),
          }))

          // Historial previo (años anteriores: 2024, 2025, etc.)
          if (item.email && String(item.email).includes('@')) {
            const { data: histData } = await supabase
              .from('inscripciones_historial')
              .select('*')
              .ilike('email', String(item.email).trim())

            if (histData && histData.length > 0) {
              const histAprobados = histData.filter((h) => esAprobadoHistorial(h.asistencia_aprobada))
              const folios = [...new Set(histAprobados.map((h) => h.folio_curso).filter(Boolean))]

              let mapaCursos = {}
              if (folios.length > 0) {
                const { data: cursosPorFolio } = await supabase
                  .from('cursos')
                  .select('id, folio, nombre, fecha_inicio, fecha_fin, horas, tipo, departamento, convocatorias(nombre, mes, anio, fecha_inicio)')
                  .in('folio', folios)

                mapaCursos = Object.fromEntries((cursosPorFolio || []).map((c) => [c.folio, c]))
              }

              historialConCurso = histAprobados.map((h, idx) => {
                const cursoEncontrado = mapaCursos[h.folio_curso]
                const cursoFinal = cursoEncontrado || {
                  id: h.curso_id || `hist_${h.id || idx}`,
                  folio: h.folio_curso || h.folio_personal || 'HIST',
                  nombre: h.curso || h.nombre_curso || h.nombre || 'Curso Registrado',
                  horas: h.horas || 30,
                  fecha_inicio: h.fecha_inicio || null,
                  fecha_fin: h.fecha_fin || null,
                  fecha_curso_texto: h.fecha_curso_texto || null,
                  departamento: h.departamento || item.departamento || 'Instituto Tecnológico de Durango',
                  tipo: h.tipo || 'Docente',
                }
                return {
                  id: h.id || `hist_${h.folio_personal || idx}_${idx}`,
                  folio_personal: h.folio_personal,
                  fecha_descarga: h.fecha_descarga || h.created_at,
                  origen: 'historial',
                  cursos: normalizarCurso(cursoFinal, { fecha_curso_texto: h.fecha_curso_texto || null }),
                }
              })
            }
          }
        } catch (err) {
          console.warn('Error cargando inscripciones:', err)
        }
      }

      setInscripciones([...inscripcionesActivas, ...historialConCurso])
    } catch (err) {
      console.error('Error al seleccionar docente:', err)
      setError('Ocurrió un error al cargar la información: ' + err.message)
    } finally {
      setCargandoDetalle(false)
    }
  }

  function regresarABusqueda() {
    setDocenteSel(null)
    setInscripciones([])
    setCursosComoInstructor([])
    setError('')
  }

  async function descargar(ins) {
    const cursoObj = normalizarCurso(ins?.cursos)
    setGenerando(ins.id)
    try {
      await descargarConstancia('constancia', {
        docenteId: docenteSel?.id,
        cursoId: cursoObj.id,
        nombreCompleto: docenteSel?.nombre_completo,
        curso: cursoObj.nombre,
        fechaInicio: cursoObj.fecha_inicio,
        fechaFin: cursoObj.fecha_fin,
        fechaCursoTexto: cursoObj.fecha_curso_texto,
        convocatoriaNombre: cursoObj.convocatorias?.nombre,
        convocatoriaMes: cursoObj.convocatorias?.mes,
        convocatoriaAnio: cursoObj.convocatorias?.anio,
        horas: cursoObj.horas,
        departamento: cursoObj.departamento || docenteSel?.departamento,
        folioPersonal: ins.folio_personal,
        tipo: cursoObj.tipo,
        fechaDescarga: ins.fecha_descarga,
      })
    } catch (err) {
      console.error(err)
      alert('No se pudo generar la constancia: ' + err.message)
    } finally {
      setGenerando(null)
    }
  }

  async function descargarReconocimiento(curso) {
    const cursoObj = normalizarCurso(curso)
    setGenerando(cursoObj.id)
    try {
      const instructoresCurso = dividirCoInstructores(cursoObj.instructor)
      const nombreTitular =
        docenteSel?.nombre_completo ||
        (instructoresCurso.length === 1 ? instructoresCurso[0] : cursoObj.instructor)
      await descargarConstancia('reconocimiento', {
        docenteId: docenteSel?.id || cursoObj.id,
        cursoId: cursoObj.id,
        nombreCompleto: nombreTitular,
        curso: cursoObj.nombre,
        fechaInicio: cursoObj.fecha_inicio,
        fechaFin: cursoObj.fecha_fin,
        convocatoriaNombre: cursoObj.convocatorias?.nombre,
        convocatoriaMes: cursoObj.convocatorias?.mes,
        convocatoriaAnio: cursoObj.convocatorias?.anio,
        horas: cursoObj.horas,
        departamento: cursoObj.departamento || docenteSel?.departamento,
        folioPersonal: cursoObj.folio,
        tipo: cursoObj.tipo,
      })
    } catch (err) {
      console.error(err)
      alert('No se pudo generar el reconocimiento: ' + err.message)
    } finally {
      setGenerando(null)
    }
  }

  return (
    <div className="bg-white rounded-2xl border border-itd-navy/10 shadow-sm p-6 sm:p-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-2">
        <h2 className="font-display text-xl font-bold text-itd-navy flex items-center gap-2">
          <span>📜</span>
          <span>Constancias y Reconocimientos Oficiales</span>
        </h2>
        <div className="flex items-center gap-2">
          <a
            href="https://da-itd.github.io/B"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-300 px-3 py-1 rounded-lg transition-colors shadow-2xs"
            title="Abrir repositorio oficial histórico de constancias de otros años"
          >
            <span>📜 Constancias de otros años</span>
            <span>↗</span>
          </a>
          <span className="text-xs bg-itd-navy/5 text-itd-navy font-semibold px-2.5 py-1 rounded-full border border-itd-navy/10 hidden sm:inline-block">
            Soporte Administrativo
          </span>
        </div>
      </div>

      <p className="text-sm text-itd-navyDark/60 mb-6">
        Busca por nombre, correo, nombre de curso o folio para emitir y descargar de inmediato las
        <strong> constancias de acreditación</strong> (participante) o los <strong>reconocimientos oficiales de instructor</strong>.
      </p>

      {error && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 font-medium mb-4 flex items-center justify-between gap-2">
          <span>⚠️ {error}</span>
          <button
            type="button"
            onClick={() => setError('')}
            className="text-rose-500 hover:text-rose-800 font-bold px-2 py-0.5"
          >
            ✕
          </button>
        </div>
      )}

      {!docenteSel && (
        <div className="relative">
          <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-2">
            Buscar docente o instructor:
          </label>
          <div className="relative">
            <input
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder={
                cargandoLista
                  ? 'Cargando catálogo…'
                  : 'Escribe nombre del docente (ej. José Lauro Solís, Gallegos, etc.)…'
              }
              disabled={cargandoLista}
              autoFocus
              className="w-full rounded-xl border border-slate-300 focus:border-itd-navy focus:ring-2 focus:ring-itd-navy/10 px-4 py-3 text-sm transition-all outline-hidden pr-10"
            />
            {busqueda && (
              <button
                type="button"
                onClick={() => setBusqueda('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-sm font-bold"
              >
                ✕
              </button>
            )}
          </div>

          {busqueda.trim().length >= 2 && (
            <div className="mt-2 rounded-xl border border-slate-200 bg-white shadow-lg overflow-hidden divide-y divide-slate-100 max-h-96 overflow-y-auto">
              {sugerencias.length === 0 ? (
                <div className="p-4 text-center text-slate-500 text-xs">
                  No se encontró ningún docente o instructor coincidente con "{busqueda}".
                </div>
              ) : (
                sugerencias.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => seleccionar(item)}
                    className="w-full text-left px-4 py-3 hover:bg-slate-50 transition-colors flex items-center justify-between gap-3 group cursor-pointer"
                  >
                    <div>
                      <p className="text-sm font-bold text-itd-navy group-hover:text-itd-guinda transition-colors">
                        {item.nombre_completo}
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {item.email} {item.departamento ? `· ${item.departamento}` : ''}
                      </p>
                    </div>

                    <span
                      className={`text-[10px] font-black uppercase tracking-wider px-2.5 py-1 rounded-full shrink-0 border ${
                        item.badge === 'Instructor de Curso'
                          ? 'bg-purple-50 text-purple-700 border-purple-200'
                          : 'bg-blue-50 text-blue-700 border-blue-200'
                      }`}
                    >
                      {item.badge}
                    </span>
                  </button>
                ))
              )}
            </div>
          )}
        </div>
      )}

      {docenteSel && (
        <div className="space-y-6">
          <button
            type="button"
            onClick={regresarABusqueda}
            className="text-xs font-bold text-itd-navy hover:text-itd-guinda transition-colors flex items-center gap-1.5 cursor-pointer"
          >
            <span>←</span>
            <span>Buscar a otra persona</span>
          </button>

          {/* Tarjeta del perfil seleccionado */}
          <div className="rounded-2xl border border-itd-navy/15 bg-gradient-to-r from-slate-50 via-white to-slate-50 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
            <div className="flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-xl bg-itd-navy text-white flex items-center justify-center font-display text-lg font-black shrink-0 shadow-xs">
                {(docenteSel.nombre_completo || 'D').charAt(0).toUpperCase()}
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-base font-bold text-itd-navy">
                    {docenteSel.nombre_completo || 'Docente'}
                  </h3>
                  <span className="text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300 px-2 py-0.5 rounded-full">
                    Activo en Sistema
                  </span>
                </div>
                <p className="text-xs text-slate-600 mt-0.5 font-medium">
                  {docenteSel.email} {docenteSel.departamento ? `· ${docenteSel.departamento}` : ''}
                </p>
              </div>
            </div>
          </div>

          {cargandoDetalle ? (
            <p className="text-center text-slate-400 py-8 text-xs font-medium">
              Cargando constancias y reconocimientos…
            </p>
          ) : (
            <div className="space-y-6">
              {/* SECCIÓN 1: RECONOCIMIENTOS COMO INSTRUCTOR */}
              <div>
                <div className="flex items-center justify-between mb-3">
                  <h4 className="text-xs font-bold text-slate-600 uppercase tracking-wider flex items-center gap-2">
                    <span>👨‍🏫</span>
                    <span>Reconocimientos como Instructor ({cursosComoInstructor.length})</span>
                  </h4>
                  {cursosComoInstructor.length > 0 && (
                    <span className="text-[11px] text-purple-700 font-semibold bg-purple-50 px-2 py-0.5 rounded-md border border-purple-200">
                      Listo para descargar en PDF con sello y QR
                    </span>
                  )}
                </div>

                {cursosComoInstructor.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-200 p-4 text-center text-slate-400 text-xs">
                    No tiene cursos registrados como instructor en este periodo.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {cursosComoInstructor.map((curso, idx) => (
                      <div
                        key={curso.id || `cur_inst_${idx}`}
                        className="rounded-xl border border-purple-200 bg-purple-50/70 hover:bg-purple-50 p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 transition-all shadow-xs"
                      >
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap mb-1">
                            <span className="text-[10px] font-mono font-bold bg-purple-200/80 text-purple-900 px-2 py-0.5 rounded">
                              Folio: {curso.folio || 'Sin folio'}
                            </span>
                            <span className="text-[10px] font-bold bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded">
                              Estatus: {curso.status || 'Activo'}
                            </span>
                          </div>
                          <p className="font-bold text-sm text-itd-navy">{curso.nombre}</p>
                          <p className="text-xs text-slate-600 mt-1">
                            📅 {formatearFechasSeguro(curso.fecha_inicio, curso.fecha_fin)} · ⏱️ {curso.horas} hrs · 🏛️ {curso.departamento}
                          </p>
                          {dividirCoInstructores(curso.instructor).length > 1 && (
                            <p className="text-[11px] text-purple-800 mt-1 font-medium">
                              👥 Instructores registrados: {curso.instructor} (se emitirá reconocimiento individual para {docenteSel.nombre_completo})
                            </p>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() => descargarReconocimiento(curso)}
                          disabled={generando === curso.id}
                          className="shrink-0 rounded-xl bg-purple-700 hover:bg-purple-800 active:scale-95 text-white px-4 py-2.5 text-xs font-bold transition-all shadow-xs disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer"
                        >
                          <span>{generando === curso.id ? '⏳' : '⬇'}</span>
                          <span>
                            {generando === curso.id ? 'Generando PDF…' : 'Descargar Reconocimiento'}
                          </span>
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* SECCIÓN 2: CONSTANCIAS COMO PARTICIPANTE */}
              <div>
                <div className="flex items-center justify-between mb-3">
                  <h4 className="text-xs font-bold text-slate-600 uppercase tracking-wider flex items-center gap-2">
                    <span>🎓</span>
                    <span>Cursos Acreditados como Participante ({inscripciones.length})</span>
                  </h4>
                </div>

                {inscripciones.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-200 p-4 text-center text-slate-400 text-xs">
                    No tiene cursos con asistencia acreditada como participante.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {inscripciones.map((ins, idx) => (
                      <div
                        key={ins.id || `ins_${ins.folio_personal || idx}_${idx}`}
                        className="rounded-xl border border-emerald-200 bg-emerald-50/70 hover:bg-emerald-50 p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 transition-all shadow-xs"
                      >
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap mb-1">
                            <span className="text-[10px] font-mono font-bold bg-emerald-200/80 text-emerald-900 px-2 py-0.5 rounded">
                              Folio: {ins.folio_personal || 'Sin folio'}
                            </span>
                            {ins.origen === 'historial' && (
                              <span className="text-[10px] font-semibold text-amber-800 bg-amber-100 border border-amber-200 px-2 py-0.5 rounded-full">
                                Periodo Anterior (Archivado)
                              </span>
                            )}
                          </div>
                          <p className="font-bold text-sm text-itd-navy">{ins.cursos?.nombre}</p>
                          <p className="text-xs text-slate-600 mt-1">
                            📅 {ins.cursos?.fecha_inicio || ins.cursos?.fecha_fin ? formatearFechasSeguro(ins.cursos?.fecha_inicio, ins.cursos?.fecha_fin) : (ins.cursos?.fecha_curso_texto || 'Fechas registradas en constancia')} · ⏱️ {ins.cursos?.horas} hrs · 🏛️ {ins.cursos?.departamento}
                          </p>
                        </div>

                        <button
                          type="button"
                          onClick={() => descargar(ins)}
                          disabled={generando === ins.id}
                          className="shrink-0 rounded-xl bg-itd-navy hover:bg-itd-navyDark active:scale-95 text-white px-4 py-2.5 text-xs font-bold transition-all shadow-xs disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer"
                        >
                          <span>{generando === ins.id ? '⏳' : '⬇'}</span>
                          <span>
                            {generando === ins.id ? 'Generando PDF…' : 'Descargar Constancia'}
                          </span>
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
