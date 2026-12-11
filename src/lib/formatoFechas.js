const MESES = [
  'ENERO', 'FEBRERO', 'MARZO', 'ABRIL', 'MAYO', 'JUNIO',
  'JULIO', 'AGOSTO', 'SEPTIEMBRE', 'OCTUBRE', 'NOVIEMBRE', 'DICIEMBRE',
]

const MESES_TITULO = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
]

function partes(fechaISO) {
  const [anio, mes, dia] = String(fechaISO || '').split('-').map(Number)
  return { anio, mes, dia }
}

export function formatearRangoFechas(fechaInicioISO, fechaFinISO) {
  const ini = partes(fechaInicioISO)
  const fin = partes(fechaFinISO)

  if (fechaInicioISO === fechaFinISO) {
    return `${ini.dia} DE ${MESES[ini.mes - 1]} DE ${ini.anio}`
  }
  if (ini.mes === fin.mes && ini.anio === fin.anio) {
    return `DEL ${ini.dia} AL ${fin.dia} DE ${MESES[ini.mes - 1]} DE ${ini.anio}`
  }
  if (ini.anio === fin.anio) {
    return `DEL ${ini.dia} DE ${MESES[ini.mes - 1]} AL ${fin.dia} DE ${MESES[fin.mes - 1]} DE ${ini.anio}`
  }
  return `DEL ${ini.dia} DE ${MESES[ini.mes - 1]} DE ${ini.anio} AL ${fin.dia} DE ${MESES[fin.mes - 1]} DE ${ini.anio}`
}

export function formatearRangoFechasTitulo(fechaInicioISO, fechaFinISO) {
  if (!fechaInicioISO || !fechaFinISO) return ''
  const ini = partes(fechaInicioISO)
  const fin = partes(fechaFinISO)
  if (!ini.anio || !ini.mes || !ini.dia || !fin.anio || !fin.mes || !fin.dia) return ''

  if (fechaInicioISO === fechaFinISO) {
    return `${ini.dia} de ${MESES_TITULO[ini.mes - 1]} de ${ini.anio}`
  }
  if (ini.mes === fin.mes && ini.anio === fin.anio) {
    return `Del ${ini.dia} al ${fin.dia} de ${MESES_TITULO[ini.mes - 1]} de ${ini.anio}`
  }
  if (ini.anio === fin.anio) {
    return `Del ${ini.dia} de ${MESES_TITULO[ini.mes - 1]} al ${fin.dia} de ${MESES_TITULO[fin.mes - 1]} de ${ini.anio}`
  }
  return `Del ${ini.dia} de ${MESES_TITULO[ini.mes - 1]} de ${ini.anio} al ${fin.dia} de ${MESES_TITULO[fin.mes - 1]} de ${fin.anio}`
}

export function formatearHora(horaHHMMSS) {
  return horaHHMMSS.slice(0, 5)
}
