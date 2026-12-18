import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabaseClient'
import { formatearRangoFechas } from '../lib/formatoFechas'
import { descargarConstancia } from '../lib/constancias'
import { calcularPeriodoAnteriorTexto, obtenerInscripcionesConEncuestaRespondida } from '../lib/encuesta'
import { obtenerEstadoAsistenciaCursos } from '../lib/asistenciaCursos'
import EncuestaOpinion from './EncuestaOpinion'
import EvidenciasDrivePanel from './EvidenciasDrivePanel'

function normalizar(texto) {
  return (texto || '')
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
}

function formatearFechasSeguro(inicio, fin, textoFallback = '') {
  if (!inicio && !fin) {
    return textoFallback ? String(textoFallback).trim() : 'Fechas registradas en constancia'
  }
  try {
    if (typeof formatearRangoFechas === 'function') {
      const res = formatearRangoFechas(inicio, fin)
      if (res && typeof res === 'string' && !res.includes('undefined') && !res.includes('NaN')) {
        return res
      }
    }
  } catch {}
  const strIni = inicio ? String(inicio).trim() : ''
  const strFin = fin ? String(fin).trim() : ''
  if (strIni && strFin && strIni !== strFin) return `${strIni} al ${strFin}`
  return strIni || strFin || (textoFallback ? String(textoFallback).trim() : 'Fechas registradas en constancia')
}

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

function sonMismaPersona(nom1, nom2) {
  if (!nom1 || !nom2) return false
  const n1 = limpiarTitulos(nom1)
  const n2 = limpiarTitulos(nom2)
  if (!n1 || !n2) return false
  if (n1 === n2) return true

  const palabras1 = obtenerPalabrasClave(nom1)
  const palabras2 = obtenerPalabrasClave(nom2)
  if (palabras1.length === 0 || palabras2.length === 0) return false

  if (palabras1.length === palabras2.length && palabras1.every((p) => palabras2.includes(p))) {
    return true
  }

  const dif1 = palabras1.filter((p) => !palabras2.includes(p))
  const dif2 = palabras2.filter((p) => !palabras1.includes(p))
  if (dif1.length > 0 && dif2.length > 0) return false

  const comunes = palabras1.filter((p) => palabras2.includes(p))
  return comunes.length >= 2 && (dif1.length === 0 || dif2.length === 0)
}

function esInstructorDelCurso(campoInstructor, nombreDocente) {
  if (!campoInstructor || !nombreDocente) return false
  const strInst = typeof campoInstructor === 'string' ? campoInstructor : String(campoInstructor || '')
  if (!strInst.trim()) return false

  const lista = strInst
    .split(/[,;/\n]+|\s+y\s+|\s+e\s+/i)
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

function esAsistenciaActivaAprobada(val) {
  if (val === true || val === 1) return true
  const s = String(val ?? '').toLowerCase().trim()
  return s === 'true' || s === 'si' || s === 'sí' || s === '1' || s === 'aprobada' || s === 'acreditada'
}

function deducirAnioDeTextoOFolio(texto = '', folio = '') {
  const mTxt = String(texto).match(/\b(20\d{2})\b/)
  if (mTxt) return Number(mTxt[1])
  const mFol = String(folio).match(/-(20\d{2})(?:-|$)/)
  if (mFol) return Number(mFol[1])
  return 0
}

function deducirMesDeTexto(texto = '') {
  const t = normalizar(texto)
  if (!t) return 0

  const mIso = t.match(/\b20\d{2}[-/](\d{1,2})[-/]\d{1,2}\b/)
  if (mIso) return Number(mIso[1])

  const mLatam = t.match(/\b\d{1,2}[-/](\d{1,2})[-/]20\d{2}\b/)
  if (mLatam) return Number(mLatam[1])

  const meses = [
    { mes: 1, pat: /\b(ENERO|ENE)\b/ },
    { mes: 2, pat: /\b(FEBRERO|FEB)\b/ },
    { mes: 3, pat: /\b(MARZO|MAR)\b/ },
    { mes: 4, pat: /\b(ABRIL|ABR)\b/ },
    { mes: 5, pat: /\b(MAYO|MAY)\b/ },
    { mes: 6, pat: /\b(JUNIO|JUN)\b/ },
    { mes: 7, pat: /\b(JULIO|JUL)\b/ },
    { mes: 8, pat: /\b(AGOSTO|AGO)\b/ },
    { mes: 9, pat: /\b(SEPTIEMBRE|SETIEMBRE|SEP|SET)\b/ },
    { mes: 10, pat: /\b(OCTUBRE|OCT)\b/ },
    { mes: 11, pat: /\b(NOVIEMBRE|NOV)\b/ },
    { mes: 12, pat: /\b(DICIEMBRE|DIC)\b/ },
  ]

  // Si aparece un rango entre dos meses (ej. "DEL 28 DE JULIO AL 1 DE AGOSTO"), tomar el mayor/final
  let mesEncontrado = 0
  for (const m of meses) {
    if (m.pat.test(t) && m.mes > mesEncontrado) {
      mesEncontrado = m.mes
    }
  }
  return mesEncontrado
}

// Solo se muestran en "Descarga de Constancias" los cursos de Agosto 2026 en adelante,
// porque los periodos anteriores (Enero 2026, 2025, 2024...) utilizaban otro formato de plantilla
// y se consultan en el repositorio histórico externo.
function esAgosto2026EnAdelante(registro) {
  const curso = registro?.cursos || registro || {}
  const conv = curso?.convocatorias || registro?.convocatorias || null

  // 1. Fechas ISO explícitas del curso o convocatoria
  const fechaCurso = String(curso.fecha_inicio || curso.fecha_fin || '').slice(0, 10)
  if (/^\d{4}-\d{2}-\d{2}$/.test(fechaCurso)) {
    return fechaCurso >= '2026-08-01'
  }

  // 2. Metadatos de la convocatoria asociada
  if (conv) {
    const anio = Number(conv.anio)
    const mes = Number(conv.mes)
    const nombreConv = normalizar(conv.nombre || '')
    const fechaConv = String(conv.fecha_inicio || '').slice(0, 10)

    if (anio > 2026) return true
    if (anio && anio < 2026) return false

    if (anio === 2026) {
      if (
        nombreConv.includes('2027') ||
        nombreConv.includes('AGOSTO') ||
        nombreConv.includes('SEPTIEMBRE') ||
        nombreConv.includes('OCTUBRE') ||
        nombreConv.includes('NOVIEMBRE') ||
        nombreConv.includes('DICIEMBRE')
      ) {
        return true
      }
      if (mes >= 8) return true
      if (mes && mes < 8) return false
    }

    if (/^\d{4}-\d{2}-\d{2}$/.test(fechaConv)) {
      return fechaConv >= '2026-08-01'
    }
  }

  // 3. Texto y año del historial (fecha_curso_texto / anio / folio)
  const txt = curso.fecha_curso_texto || registro?.fecha_curso_texto || ''
  const folio = curso.folio || registro?.folio_personal || ''
  const anio = Number(registro?.anio || curso?.anio || deducirAnioDeTextoOFolio(txt, folio) || 0)

  if (anio > 2026) return true
  if (anio && anio < 2026) return false

  if (anio === 2026) {
    const mesTxt = deducirMesDeTexto(txt) || deducirMesDeTexto(curso.nombre || '')
    if (mesTxt >= 8) return true
    if (mesTxt > 0 && mesTxt < 8) return false
  }

  return false
}

// La encuesta de opinión es obligatoria para desbloquear la constancia a partir
// del PRÓXIMO periodo (posterior a Agosto 2026).
// Para el periodo de Agosto 2026 y anteriores, por esta ocasión la descarga se
// habilita únicamente teniendo la asistencia acreditada/activa.
function esPeriodoAgostoOAnterior(ins) {
  const conv = ins.cursos?.convocatorias
  if (conv) {
    const anio = Number(conv.anio)
    const mes = Number(conv.mes)
    const nombre = (conv.nombre || '').toUpperCase()

    if (anio && anio < 2026) return true
    if (anio === 2026) {
      if (nombre.includes('AGOSTO')) return true
      if (mes && mes <= 8) return true
    }
  }

  const fecha = conv?.fecha_inicio || ins.cursos?.fecha_inicio || ''
  if (fecha && fecha < '2026-09-01') {
    return true
  }

  if (ins.origen === 'historial') {
    const anioHist = Number(ins.anio || ins.cursos?.anio || deducirAnioDeTextoOFolio(ins.cursos?.fecha_curso_texto || '', ins.folio_personal || '') || 0)
    const mesHist = deducirMesDeTexto(ins.cursos?.fecha_curso_texto || '')
    if (anioHist && anioHist < 2026) return true
    if (anioHist === 2026 && mesHist > 0 && mesHist <= 8) return true
  }

  return false
}

export default function DescargaConstancias({ docente }) {
  const [inscripciones, setInscripciones] = useState([])
  const [cursosComoInstructor, setCursosComoInstructor] = useState([])
  const [encuestasRespondidas, setEncuestasRespondidas] = useState(new Set())
  const [cargando, setCargando] = useState(true)
  const [generando, setGenerando] = useState(null)
  const [encuestaActiva, setEncuestaActiva] = useState(null) // la inscripción que está contestando ahora
  const [estadoEvidencias, setEstadoEvidencias] = useState({})
  const [estadoAsistenciaCursos, setEstadoAsistenciaCursos] = useState({})

  const actualizarEstadoEvidencias = useCallback((info) => {
    if (!info?.cursoId) return
    setEstadoEvidencias((prev) => {
      const actual = prev[info.cursoId]
      if (
        actual &&
        actual.cargando === info.cargando &&
        actual.total === info.total &&
        actual.error === info.error
      ) {
        return prev
      }
      return {
        ...prev,
        [info.cursoId]: {
          cargando: info.cargando,
          total: info.total,
          error: info.error,
        },
      }
    })
  }, [])

  useEffect(() => {
    if (docente?.id || docente?.email) {
      cargar()
    }
  }, [docente?.id, docente?.email])

  async function cargar() {
    setCargando(true)
    const hoy = new Date().toISOString().slice(0, 10)
    const emailDocente = String(docente?.email || '').trim()

    try {
      const insPromise = docente?.id
        ? supabase
            .from('inscripciones')
            .select('id, estado, folio_personal, fecha_descarga, created_at, asistencia_aprobada, cursos(id, nombre, fecha_inicio, fecha_fin, horas, folio, tipo, departamento, convocatorias(nombre, mes, anio, fecha_inicio))')
            .eq('docente_id', docente.id)
            .neq('estado', 'cancelado')
            .order('fecha_inscripcion', { ascending: false })
        : Promise.resolve({ data: [] })

      const cursosPromise = supabase
        .from('cursos')
        .select('*, convocatorias(nombre, mes, anio, fecha_inicio)')
        .not('instructor', 'is', null)
        .order('fecha_inicio', { ascending: false })
        .limit(2000)

      const histPromise = emailDocente
        ? supabase
            .from('inscripciones_historial')
            .select('*')
            .ilike('email', emailDocente)
        : Promise.resolve({ data: [] })

      const [{ data: insData }, { data: cursosData }, { data: histData }] = await Promise.all([
        insPromise,
        cursosPromise,
        histPromise,
      ])

      const histAprobados = (histData || []).filter((h) => esAprobadoHistorial(h.asistencia_aprobada))
      let historialConCurso = []

      if (histAprobados.length > 0) {
        const folios = [...new Set(histAprobados.map((h) => h.folio_curso).filter(Boolean))]
        let mapaCursos = {}
        if (folios.length > 0) {
          const { data: cursosPorFolio } = await supabase
            .from('cursos')
            .select('id, folio, nombre, fecha_inicio, fecha_fin, horas, tipo, departamento, convocatorias(nombre, mes, anio, fecha_inicio)')
            .in('folio', folios)
          mapaCursos = Object.fromEntries((cursosPorFolio || []).map((c) => [c.folio, c]))
        }

        historialConCurso = histAprobados
          .map((h, idx) => {
            const cursoEncontrado = h.folio_curso ? mapaCursos[h.folio_curso] : null
            const cursoFinal = cursoEncontrado || {
              id: h.curso_id || `hist_${h.id || idx}`,
              folio: h.folio_curso || h.folio_personal || 'HIST',
              nombre: h.curso || h.nombre_curso || h.nombre || 'Curso Registrado',
              horas: h.horas || 30,
              fecha_inicio: h.fecha_inicio || null,
              fecha_fin: h.fecha_fin || null,
              fecha_curso_texto: h.fecha_curso_texto || null,
              anio: h.anio || null,
              departamento: h.departamento || docente?.departamento || 'Instituto Tecnológico de Durango',
              tipo: h.tipo || 'Docente',
            }
            return {
              id: h.id || `hist_${h.folio_personal || idx}_${idx}`,
              folio_personal: h.folio_personal,
              fecha_descarga: h.fecha_descarga || h.created_at,
              asistencia_aprobada: true,
              anio: h.anio || null,
              origen: 'historial',
              cursos: {
                ...cursoFinal,
                fecha_curso_texto: cursoFinal.fecha_curso_texto || h.fecha_curso_texto || null,
              },
            }
          })
          .filter((item) => esAgosto2026EnAdelante(item))
      }

      const activasConOrigen = (insData || [])
        .map((i) => ({
          ...i,
          asistencia_aprobada: esAsistenciaActivaAprobada(i.asistencia_aprobada),
          origen: 'activa',
        }))
        .filter((item) => esAgosto2026EnAdelante(item))

      // Evita duplicados si un mismo registro ya existía en activas y en historial
      const foliosActivos = new Set(
        activasConOrigen
          .map((i) => String(i.folio_personal || '').trim())
          .filter(Boolean)
      )
      const historialSinDuplicados = historialConCurso.filter((h) => {
        const f = String(h.folio_personal || '').trim()
        return !f || !foliosActivos.has(f)
      })

      setInscripciones([...activasConOrigen, ...historialSinDuplicados])

      const aprobadasActivasIds = activasConOrigen
        .filter((i) => i.asistencia_aprobada === true && i.id)
        .map((i) => i.id)
      try {
        setEncuestasRespondidas(await obtenerInscripcionesConEncuestaRespondida(aprobadasActivasIds))
      } catch {
        setEncuestasRespondidas(new Set())
      }

      const comoInstructor = (cursosData || []).filter((c) => {
        if (c.status === 'borrador') return false
        const fechaFin = c.fecha_fin ? String(c.fecha_fin).slice(0, 10) : ''
        if (fechaFin && fechaFin > hoy) return false
        if (!esAgosto2026EnAdelante(c)) return false
        return esInstructorDelCurso(c.instructor, docente?.nombre_completo)
      })
      setCursosComoInstructor(comoInstructor)

      if (comoInstructor.length > 0) {
        try {
          const mapaAsis = await obtenerEstadoAsistenciaCursos(comoInstructor)
          setEstadoAsistenciaCursos(mapaAsis)
        } catch {
          setEstadoAsistenciaCursos({})
        }
      } else {
        setEstadoAsistenciaCursos({})
      }
    } catch (err) {
      console.error('Error cargando constancias del docente:', err)
    } finally {
      setCargando(false)
    }
  }

  async function descargar(ins) {
    setGenerando(ins.id)
    try {
      const fechaEmision = ins.fecha_descarga || new Date().toISOString()
      const conv = ins.cursos?.convocatorias
      await descargarConstancia('constancia', {
        docenteId: docente.id,
        cursoId: ins.cursos?.id,
        nombreCompleto: docente.nombre_completo,
        curso: ins.cursos?.nombre,
        fechaInicio: ins.cursos?.fecha_inicio,
        fechaFin: ins.cursos?.fecha_fin,
        fechaCursoTexto: ins.cursos?.fecha_curso_texto,
        convocatoriaNombre: conv?.nombre,
        convocatoriaMes: conv?.mes,
        convocatoriaAnio: conv?.anio,
        horas: ins.cursos?.horas,
        departamento: ins.cursos?.departamento || docente.departamento,
        folioPersonal: ins.folio_personal,
        tipo: ins.cursos?.tipo,
        fechaDescarga: ins.fecha_descarga,
      })

      // Guardar localmente la fecha si era su primera descarga para re-descargas en la misma sesión
      if (!ins.fecha_descarga) {
        setInscripciones((prev) =>
          prev.map((item) => (item.id === ins.id ? { ...item, fecha_descarga: fechaEmision } : item))
        )
      }
    } catch (err) {
      console.error(err)
      alert('No se pudo generar la constancia: ' + err.message)
    }
    setGenerando(null)
  }

  async function descargarReconocimiento(curso) {
    const estadoEv = estadoEvidencias[curso.id]
    const asistenciaOk = Boolean(estadoAsistenciaCursos[curso.id]?.actualizada)
    if (!asistenciaOk || !estadoEv || estadoEv.cargando || estadoEv.total <= 0) {
      return
    }
    setGenerando(curso.id)
    try {
      const conv = curso?.convocatorias
      await descargarConstancia('reconocimiento', {
        docenteId: docente.id,
        cursoId: curso.id,
        nombreCompleto: docente.nombre_completo,
        curso: curso.nombre,
        fechaInicio: curso.fecha_inicio,
        fechaFin: curso.fecha_fin,
        convocatoriaNombre: conv?.nombre,
        convocatoriaMes: conv?.mes,
        convocatoriaAnio: conv?.anio,
        horas: curso.horas,
        departamento: curso.departamento || docente.departamento,
        folioPersonal: curso.folio,
        tipo: curso.tipo,
      })
    } catch (err) {
      console.error(err)
      alert('No se pudo generar el reconocimiento: ' + err.message)
    }
    setGenerando(null)
  }

  if (cargando) return <p className="text-center text-itd-navyDark/50 py-12">Cargando…</p>

  // Mientras el docente está contestando la encuesta de una inscripción,
  // mostramos solo eso -- al terminar, regresa a la lista ya actualizada.
  if (encuestaActiva) {
    const conv = encuestaActiva.cursos?.convocatorias
    const periodoAnteriorTexto = conv ? calcularPeriodoAnteriorTexto(conv.mes, conv.anio) : ''
    return (
      <EncuestaOpinion
        docente={docente}
        inscripcion={encuestaActiva}
        curso={encuestaActiva.cursos}
        periodoAnteriorTexto={periodoAnteriorTexto}
        onCancelar={() => setEncuestaActiva(null)}
        onCompletado={async () => {
          setEncuestaActiva(null)
          await cargar()
        }}
      />
    )
  }

  const aprobadas = inscripciones.filter((i) => i.asistencia_aprobada === true)
  const pendientes = inscripciones.filter((i) => i.origen === 'activa' && i.asistencia_aprobada !== true)

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-2xl border border-itd-navy/10 shadow-sm p-6 sm:p-8">
        <h2 className="font-display text-xl font-semibold text-itd-navy mb-1">
          Descarga tus Constancias
        </h2>
        <p className="text-sm text-itd-navyDark/60 mb-4">
          Aquí aparecen tus constancias validadas de <strong>Agosto 2026 en adelante</strong>. Para el periodo de Agosto 2026,
          la descarga está habilitada directamente con tu asistencia aprobada. A partir del próximo periodo,
          se requerirá contar con ambas condiciones (asistencia aprobada y encuesta contestada) para desbloquearla.
        </p>

        {/* Banner destacado: Repositorio de Constancias de otros años */}
        <div className="rounded-xl border border-amber-300 bg-amber-50/90 p-4 mb-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 shadow-2xs">
          <div className="flex items-start gap-3">
            <span className="text-2xl shrink-0">📜</span>
            <div>
              <p className="text-sm font-bold text-amber-950">
                ¿Buscas constancias de Enero 2026, años o periodos anteriores?
              </p>
              <p className="text-xs text-amber-800 mt-0.5">
                Los periodos anteriores a Agosto 2026 cuentan con otro formato oficial y se consultan en el repositorio histórico del ITD.
              </p>
            </div>
          </div>
          <a
            href="https://da-itd.github.io/B"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-2 rounded-lg border border-amber-400 bg-white hover:bg-amber-100 px-4 py-2 text-xs font-bold text-amber-900 transition-colors shadow-2xs shrink-0"
          >
            <span>📜 Ir a constancias de otros años</span>
            <span className="text-sm">↗</span>
          </a>
        </div>

        {aprobadas.length === 0 ? (
          <p className="text-center text-itd-navyDark/50 py-8">
            Todavía no tienes constancias listas para descargar.
          </p>
        ) : (
          <div className="space-y-3 mb-8">
            {aprobadas.map((ins) => {
              const requiereEncuesta = !esPeriodoAgostoOAnterior(ins)
              const yaRespondio = !requiereEncuesta || encuestasRespondidas.has(ins.id)
              const respondioEncuesta = encuestasRespondidas.has(ins.id)

              return (
                <div
                  key={ins.id}
                  className="rounded-xl border border-green-200 bg-green-50 p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                >
                  <div>
                    <p className="font-medium text-sm text-itd-navyDark">
                      {ins.cursos?.nombre}
                      {ins.origen === 'historial' && (
                        <span className="ml-2 text-[11px] font-normal text-amber-700 bg-amber-100 px-2 py-0.5 rounded-full">
                          archivado
                        </span>
                      )}
                    </p>
                    <p className="text-xs text-itd-navyDark/60 mt-1">
                      Folio {ins.folio_personal} · {formatearFechasSeguro(ins.cursos?.fecha_inicio, ins.cursos?.fecha_fin, ins.cursos?.fecha_curso_texto)} · {ins.cursos?.horas} hrs
                    </p>
                  </div>
                  <div className="flex flex-col sm:items-end gap-1.5 shrink-0">
                    {yaRespondio ? (
                      <>
                        <button
                          onClick={() => descargar(ins)}
                          disabled={generando === ins.id}
                          className="rounded-lg bg-itd-navy text-white px-4 py-2 text-sm font-medium hover:bg-itd-navyDark disabled:opacity-50"
                        >
                          {generando === ins.id ? 'Generando…' : '⬇ Descargar constancia'}
                        </button>
                        {!requiereEncuesta && (
                          respondioEncuesta ? (
                            <span className="text-[11px] text-green-700 font-medium">✓ Encuesta contestada</span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setEncuestaActiva(ins)}
                              className="text-xs text-itd-navy/70 hover:text-itd-navy underline text-left sm:text-right"
                            >
                              📝 Contestar encuesta (opcional)
                            </button>
                          )
                        )}
                      </>
                    ) : (
                      <button
                        onClick={() => setEncuestaActiva(ins)}
                        className="rounded-lg bg-itd-gold text-itd-navyDark px-4 py-2 text-sm font-medium hover:brightness-95"
                      >
                        📝 Contestar encuesta para desbloquear
                      </button>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}

        {pendientes.length > 0 && (
          <div>
            <h3 className="text-sm font-semibold text-itd-navyDark/70 mb-2">
              En espera de validación de asistencia
            </h3>
            <div className="space-y-2">
              {pendientes.map((ins) => (
                <div key={ins.id} className="rounded-lg border border-itd-navy/10 px-4 py-2 text-sm text-itd-navyDark/60">
                  {ins.cursos?.nombre}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {cursosComoInstructor.length > 0 && (
        <div className="bg-white rounded-2xl border border-itd-navy/10 shadow-sm p-6 sm:p-8">
          <h2 className="font-display text-xl font-semibold text-itd-navy mb-1">
            Tus Reconocimientos como Instructor
          </h2>
          <p className="text-sm text-itd-navyDark/60 mb-6">
            Cursos que impartiste y ya concluyeron. Para habilitar la descarga de tu reconocimiento,
            deben cumplirse ambas condiciones: que <strong>Coordinación haya actualizado la lista de asistencia</strong> del curso y subir al menos una evidencia en el recuadro inferior.
          </p>
          <div className="space-y-3">
            {cursosComoInstructor.map((curso) => {
              const estadoEv = estadoEvidencias[curso.id] || { cargando: true, total: 0, error: false }
              const evidenciasCargadas = !estadoEv.cargando && estadoEv.total > 0
              const asistenciaActualizada = Boolean(estadoAsistenciaCursos[curso.id]?.actualizada)
              const puedeDescargar = !estadoEv.cargando && evidenciasCargadas && asistenciaActualizada

              return (
                <div
                  key={curso.id}
                  className="rounded-xl border border-purple-200 bg-purple-50 p-4 space-y-3"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                    <div>
                      <p className="font-medium text-sm text-itd-navyDark">{curso.nombre}</p>
                      <p className="text-xs text-itd-navyDark/60 mt-1">
                        Folio {curso.folio} · {formatearFechasSeguro(curso.fecha_inicio, curso.fecha_fin)} · {curso.horas} hrs
                      </p>
                      <div className="flex flex-wrap items-center gap-2 mt-2">
                        <span
                          className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-semibold border ${
                            asistenciaActualizada
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                              : 'bg-amber-50 text-amber-900 border-amber-300'
                          }`}
                        >
                          {asistenciaActualizada
                            ? '✓ Lista de asistencia actualizada'
                            : '⏳ Pendiente lista de asistencia por Coordinación'}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-semibold border ${
                            estadoEv.cargando
                              ? 'bg-slate-50 text-slate-600 border-slate-200'
                              : evidenciasCargadas
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                : 'bg-amber-50 text-amber-900 border-amber-300'
                          }`}
                        >
                          {estadoEv.cargando
                            ? '⏳ Verificando evidencias…'
                            : evidenciasCargadas
                              ? `✓ ${estadoEv.total} ${estadoEv.total === 1 ? 'evidencia cargada' : 'evidencias cargadas'}`
                              : '⏳ Falta subir al menos 1 evidencia'}
                        </span>
                      </div>
                    </div>
                    <div className="flex flex-col sm:items-end gap-1 shrink-0">
                      {estadoEv.cargando ? (
                        <button
                          type="button"
                          disabled
                          className="rounded-lg bg-slate-200 text-slate-600 px-4 py-2 text-sm font-medium opacity-75 cursor-not-allowed"
                        >
                          Verificando requisitos…
                        </button>
                      ) : puedeDescargar ? (
                        <button
                          type="button"
                          onClick={() => descargarReconocimiento(curso)}
                          disabled={generando === curso.id}
                          className="rounded-lg bg-itd-navy text-white px-4 py-2 text-sm font-medium hover:bg-itd-navyDark disabled:opacity-50 cursor-pointer"
                        >
                          {generando === curso.id ? 'Generando…' : '⬇ Descargar reconocimiento'}
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled
                          className="rounded-lg bg-amber-100 border border-amber-300 text-amber-900 px-4 py-2 text-xs sm:text-sm font-semibold cursor-not-allowed"
                          title={
                            !asistenciaActualizada && !evidenciasCargadas
                              ? 'Requiere que Coordinación actualice la lista de asistencia y subir al menos una evidencia'
                              : !asistenciaActualizada
                                ? 'Coordinación aún no actualiza la lista de asistencia de este curso'
                                : 'Sube al menos una evidencia del curso abajo para desbloquear tu reconocimiento'
                          }
                        >
                          {!asistenciaActualizada && !evidenciasCargadas
                            ? '🔒 Falta lista de asistencia y evidencias'
                            : !asistenciaActualizada
                              ? '🔒 Pendiente lista de asistencia'
                              : '🔒 Sube evidencias para desbloquear'}
                        </button>
                      )}
                    </div>
                  </div>
                  <EvidenciasDrivePanel
                    item={null}
                    cursoAsociado={curso}
                    convocatoria={curso.convocatorias || null}
                    compact
                    onEstadoChange={actualizarEstadoEvidencias}
                  />
                </div>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
