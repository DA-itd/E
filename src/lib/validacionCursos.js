import { formatearHora } from './formatoFechas'
import { esConvocatoriaExtemporanea, esPeriodoExtemporaneo } from './preregistroCursoMatch'

export const MAX_CURSOS_POR_CONVOCATORIA = 2

export function esCursoExtemporaneo(curso, convocatorias = []) {
  if (!curso) return false
  if (esPeriodoExtemporaneo(curso.semanaGrupo || curso.semana)) return true
  const conv = (convocatorias || []).find((c) => c.id === curso.convocatoria_id)
  if (conv && esConvocatoriaExtemporanea(conv)) return true
  if (curso.convocatorias && esConvocatoriaExtemporanea(curso.convocatorias)) return true
  return false
}

export function formatearHorarioCurso(curso) {
  const textoHorario = String(curso?.horario || '').trim()
  if (textoHorario) return textoHorario
  if (curso?.hora_inicio && curso?.hora_fin) {
    return `${formatearHora(curso.hora_inicio)} a ${formatearHora(curso.hora_fin)} hrs`
  }
  return 'Horario por confirmar'
}

function parsearHoraAMinutos(hh, mm) {
  const h = Number(hh)
  const m = Number(mm)
  if (!Number.isFinite(h) || !Number.isFinite(m) || h < 0 || h > 23 || m < 0 || m > 59) {
    return null
  }
  return h * 60 + m
}

export function extraerRangoHorarioMinutos(curso) {
  if (!curso) return null

  const texto = String(curso.horario || '').trim()
  if (texto) {
    const match = texto.match(/(\d{1,2}):(\d{2})\s*(?:hrs\.?|h)?\s*(?:a|al|-|–|—)\s*(\d{1,2}):(\d{2})/i)
    if (match) {
      const inicio = parsearHoraAMinutos(match[1], match[2])
      const fin = parsearHoraAMinutos(match[3], match[4])
      if (inicio !== null && fin !== null && inicio < fin) {
        return { inicio, fin }
      }
    }
  }

  if (curso.hora_inicio && curso.hora_fin) {
    const mIni = String(curso.hora_inicio).match(/(\d{1,2}):(\d{2})/)
    const mFin = String(curso.hora_fin).match(/(\d{1,2}):(\d{2})/)
    if (mIni && mFin) {
      const inicio = parsearHoraAMinutos(mIni[1], mIni[2])
      const fin = parsearHoraAMinutos(mFin[1], mFin[2])
      if (inicio !== null && fin !== null && inicio < fin) {
        return { inicio, fin }
      }
    }
  }

  return null
}

export function hayTraslapeHorarioYFecha(cursoA, cursoB) {
  if (!cursoA || !cursoB) return false

  const iniA = String(cursoA.fecha_inicio || '').slice(0, 10)
  const finA = String(cursoA.fecha_fin || cursoA.fecha_inicio || '').slice(0, 10)
  const iniB = String(cursoB.fecha_inicio || '').slice(0, 10)
  const finB = String(cursoB.fecha_fin || cursoB.fecha_inicio || '').slice(0, 10)

  if (!iniA || !finA || !iniB || !finB) return false

  const fechasSeEmpalman = iniA <= finB && finA >= iniB
  if (!fechasSeEmpalman) return false

  const horarioA = extraerRangoHorarioMinutos(cursoA)
  const horarioB = extraerRangoHorarioMinutos(cursoB)

  // Si ambos cursos tienen horario definido, solo se empalman si también coincide su rango horario.
  // Intervalos semiabiertos: 09:00-15:00 y 15:00-20:00 no se empalman.
  if (horarioA && horarioB) {
    return horarioA.inicio < horarioB.fin && horarioB.inicio < horarioA.fin
  }

  // Respaldo conservador cuando no se pudo determinar la hora de alguno.
  return true
}

export function contarCursosEnMismaCategoria(cursoObjetivo, listaCursos = [], convocatorias = []) {
  if (!cursoObjetivo) return 0
  const objetivoEsExt = esCursoExtemporaneo(cursoObjetivo, convocatorias)
  return (listaCursos || []).filter((c) => {
    if (!c || c.convocatoria_id !== cursoObjetivo.convocatoria_id) return false
    return esCursoExtemporaneo(c, convocatorias) === objetivoEsExt
  }).length
}
