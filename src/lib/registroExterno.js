import { supabase, DOMINIO_PERMITIDO } from './supabaseClient'
import { formatearRangoFechas, formatearHora } from './formatoFechas'

export const CURP_REGEX =
  /^[A-Z]{1}[AEIOUX]{1}[A-Z]{2}[0-9]{2}(0[1-9]|1[0-2])(0[1-9]|1[0-9]|2[0-9]|3[01])[HM](AS|BC|BS|CC|CS|CH|CL|CM|DF|DG|GT|GR|HG|JC|MC|MN|MS|NT|NL|OC|PL|QO|QR|SP|SL|SR|TC|TS|TL|VZ|YN|ZS|NE)[B-DF-HJ-NP-TV-Z]{3}[A-Z0-9][0-9]$/

export const NIVELES_ACADEMICOS = ['Licenciatura', 'Maestría', 'Doctorado', 'Especialidad']

export const ESTADOS_MEXICO = [
  'Aguascalientes',
  'Baja California',
  'Baja California Sur',
  'Campeche',
  'Chiapas',
  'Chihuahua',
  'Ciudad de México',
  'Coahuila',
  'Colima',
  'Durango',
  'Estado de México',
  'Guanajuato',
  'Guerrero',
  'Hidalgo',
  'Jalisco',
  'Michoacán',
  'Morelos',
  'Nayarit',
  'Nuevo León',
  'Oaxaca',
  'Puebla',
  'Querétaro',
  'Quintana Roo',
  'San Luis Potosí',
  'Sinaloa',
  'Sonora',
  'Tabasco',
  'Tamaulipas',
  'Tlaxcala',
  'Veracruz',
  'Yucatán',
  'Zacatecas',
]

export function validarCurp(curp) {
  return CURP_REGEX.test(String(curp || '').trim().toUpperCase())
}

export function validarEmailFormato(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || '').trim().toLowerCase())
}

export function esCorreoInstitucionalITD(email) {
  const limpio = String(email || '').trim().toLowerCase()
  const partes = limpio.split('@')
  if (partes.length !== 2) return false
  const dominio = partes[1]
  const base = DOMINIO_PERMITIDO.toLowerCase()
  return dominio === base || dominio.endsWith('.' + base)
}

export function esErrorMigracionRegistroExterno(err) {
  if (!err) return false
  const msg = `${err.message || ''} ${err.details || ''} ${err.hint || ''}`.toLowerCase()
  return (
    err.code === '42883' || // undefined_function
    err.code === '42P01' || // undefined_table
    err.code === '42703' || // undefined_column
    err.code === 'PGRST202' || // function not found in schema cache
    err.code === 'PGRST204' || // column not found in schema cache
    err.code === 'PGRST205' || // table not found in schema cache
    msg.includes('configuracion_portal') ||
    msg.includes('registro_externo_activo') ||
    msg.includes('obtener_registro_externo_disponible') ||
    msg.includes('schema cache')
  )
}

export async function obtenerEstadoRegistroExternoPublico() {
  try {
    const { data, error } = await supabase.rpc('obtener_registro_externo_disponible')
    if (!error && data) {
      const cursos = Array.isArray(data?.cursos) ? data.cursos : []
      return {
        habilitado: Boolean(data?.habilitado),
        cursos,
        migracionPendiente: false,
      }
    }

    if (error) {
      console.warn('Aviso RPC obtener_registro_externo_disponible:', error)
    }

    // Respaldo directo si el RPC aún no está disponible o falló el caché de esquema
    const { data: cfg, error: errCfg } = await supabase
      .from('configuracion_portal')
      .select('valor_bool')
      .eq('clave', 'registro_externo_habilitado')
      .maybeSingle()

    if (errCfg) {
      return {
        habilitado: false,
        cursos: [],
        migracionPendiente: esErrorMigracionRegistroExterno(errCfg) || esErrorMigracionRegistroExterno(error),
      }
    }

    if (!cfg?.valor_bool) {
      return { habilitado: false, cursos: [], migracionPendiente: false }
    }

    const [{ data: cursosRaw, error: errCursos }, { data: cuposRaw }] = await Promise.all([
      supabase
        .from('cursos')
        .select(
          'id, folio, nombre, instructor, departamento, fecha_inicio, fecha_fin, hora_inicio, hora_fin, horario, lugar, tipo, horas, cupo_max, semana, cerrado_manualmente, convocatorias!inner(nombre, activo)'
        )
        .eq('registro_externo_activo', true)
        .eq('convocatorias.activo', true)
        .order('fecha_inicio', { ascending: true }),
      supabase.from('vista_cupo_cursos').select('curso_id, disponibles'),
    ])

    if (errCursos) {
      return {
        habilitado: false,
        cursos: [],
        migracionPendiente: esErrorMigracionRegistroExterno(errCursos),
      }
    }

    const mapaCupo = {}
    ;(cuposRaw || []).forEach((v) => {
      mapaCupo[v.curso_id] = v.disponibles
    })

    const cursosActivos = (cursosRaw || [])
      .filter((c) => !c.cerrado_manualmente)
      .map((c) => ({
        ...c,
        convocatoria_nombre: c.convocatorias?.nombre || '',
        cupo_disponible: mapaCupo[c.id] ?? c.cupo_max ?? 30,
      }))

    return {
      habilitado: true,
      cursos: cursosActivos,
      migracionPendiente: false,
    }
  } catch {
    return { habilitado: false, cursos: [], migracionPendiente: false }
  }
}

export async function obtenerConfigRegistroExternoAdmin() {
  const { data, error } = await supabase
    .from('configuracion_portal')
    .select('clave, valor_bool, actualizado_en')
    .eq('clave', 'registro_externo_habilitado')
    .maybeSingle()

  if (error) {
    return {
      habilitado: false,
      actualizadoEn: null,
      migracionPendiente: esErrorMigracionRegistroExterno(error),
      error,
    }
  }

  return {
    habilitado: Boolean(data?.valor_bool),
    actualizadoEn: data?.actualizado_en || null,
    migracionPendiente: false,
    error: null,
  }
}

export async function guardarConfigRegistroExternoAdmin(habilitado) {
  const { data, error } = await supabase
    .from('configuracion_portal')
    .upsert(
      {
        clave: 'registro_externo_habilitado',
        valor_bool: Boolean(habilitado),
        actualizado_en: new Date().toISOString(),
      },
      { onConflict: 'clave' }
    )
    .select()
    .single()

  return { data, error }
}

export async function alternarCursoExternoAdmin(cursoId, nuevoValor) {
  const { data, error } = await supabase
    .from('cursos')
    .update({ registro_externo_activo: Boolean(nuevoValor) })
    .eq('id', cursoId)
    .select()
    .single()

  return { data, error }
}

const MENSAJES_RPC_EXTERNO = {
  REGISTRO_EXTERNO_DESHABILITADO:
    'El registro para participantes externos no está habilitado en este momento por la Coordinación.',
  CORREO_INVALIDO: 'Ingresa un correo electrónico válido.',
  CORREO_ITD_NO_PERMITIDO:
    'Los correos @itdurango.edu.mx deben ingresar desde el botón institucional "Continuar con Google". Este formulario es exclusivo para participantes externos al ITD.',
  CURP_INVALIDO:
    'El CURP no tiene un formato válido (18 caracteres). Verifica fecha de nacimiento, sexo, estado y homoclave.',
  NOMBRE_INVALIDO: 'Ingresa tu nombre completo tal como aparecerá en tu constancia.',
  PROCEDENCIA_INVALIDA: 'Indica tu institución o Tecnológico de procedencia y el estado.',
  TELEFONO_INVALIDO: 'Si ingresas teléfono WhatsApp, debe tener 10 dígitos (o déjalo vacío).',
  GENERO_INVALIDO: 'Selecciona tu género.',
  NIVEL_INVALIDO: 'Selecciona al menos un nivel académico.',
  CURSO_NO_HABILITADO_EXTERNO:
    'El curso seleccionado ya no está habilitado para registro externo. Recarga la ventana o contacta al organizador.',
  CUPO_LLENO: 'Este curso alcanzó su cupo máximo disponible.',
  PERSONA_ITD_EXISTENTE:
    'Este CURP ya pertenece a personal registrado con cuenta @itdurango.edu.mx. Ingresa con el botón institucional de Google.',
  CURP_YA_REGISTRADO:
    'Ese CURP ya está registrado con otro correo electrónico. Verifica tus datos o usa el correo con el que te registraste antes.',
  LIMITE_CURSOS: 'Ya alcanzaste el límite de cursos activos permitidos en esta convocatoria.',
  TRASLAPE_FECHAS:
    'Las fechas de este curso se empalman con otro curso en el que ya estás inscrito.',
}

export function traducirErrorRegistroExterno(error) {
  const raw = `${error?.message || ''} ${error?.details || ''}`
  for (const [clave, msg] of Object.entries(MENSAJES_RPC_EXTERNO)) {
    if (raw.includes(clave)) return msg
  }
  if (error?.code === '23505') {
    return 'Ya existe un registro con ese CURP o correo electrónico. Verifica tu información.'
  }
  if (error?.code === '23514') {
    return 'Alguno de los campos (como el CURP) no cumple con el formato requerido.'
  }
  return 'No se pudo completar tu registro en este momento. Verifica tus datos e intenta de nuevo.'
}

export async function extraerDetalleErrorCorreo(error, data) {
  if (data?.message) return String(data.message)
  if (!error) return ''
  let bodyText = ''
  try {
    if (error.context && typeof error.context.clone === 'function') {
      bodyText = await error.context.clone().text()
    } else if (error.context && typeof error.context.text === 'function') {
      bodyText = await error.context.text()
    }
  } catch {}
  if (bodyText) {
    try {
      const parsed = JSON.parse(bodyText)
      if (parsed?.message || parsed?.error) {
        return String(parsed.message || parsed.error)
      }
    } catch {
      return bodyText.trim()
    }
  }
  return error.message || 'No se pudo enviar el correo de confirmación.'
}

export async function enviarCorreoConfirmacionCursos({ email, nombre, cursos }) {
  const emailLimpio = String(email || '').trim().toLowerCase()
  const nombreLimpio = String(nombre || '').trim().toUpperCase()
  const listaCursos = Array.isArray(cursos) ? cursos : []

  if (!emailLimpio || !nombreLimpio || listaCursos.length === 0) {
    return { ok: false, errorMsg: 'Faltan datos para enviar el comprobante por correo.' }
  }

  try {
    const { data: respData, error: respErr } = await supabase.functions.invoke('send-email', {
      body: {
        tipo: 'confirmacion',
        email: emailLimpio,
        nombre: nombreLimpio,
        cursos: listaCursos,
      },
    })

    if (respErr || respData?.success === false) {
      const detalle = await extraerDetalleErrorCorreo(respErr, respData)
      console.warn('No se pudo enviar correo de confirmación:', detalle)
      return {
        ok: false,
        errorMsg: detalle || 'El servicio de correo no pudo completar el envío.',
      }
    }

    return { ok: true, enviadoA: emailLimpio }
  } catch (err) {
    console.warn('Excepción al enviar correo de confirmación:', err)
    return {
      ok: false,
      errorMsg: err?.message || 'Error de conexión al intentar enviar el correo.',
    }
  }
}

export async function enviarConfirmacionRegistroExterno({
  email,
  nombre,
  curso,
  resultado,
}) {
  if (!curso) {
    return { ok: false, errorMsg: 'Faltan datos del curso para enviar el comprobante por correo.' }
  }

  const horarioTexto =
    curso.hora_inicio && curso.hora_fin
      ? `${formatearHora(curso.hora_inicio)} a ${formatearHora(curso.hora_fin)} hrs`
      : resultado?.horario || curso.horario || 'Por confirmar'

  const fechasTexto =
    formatearRangoFechas(
      resultado?.fecha_inicio || curso.fecha_inicio,
      resultado?.fecha_fin || curso.fecha_fin
    ) || 'Por confirmar'

  return enviarCorreoConfirmacionCursos({
    email,
    nombre,
    cursos: [
      {
        nombre: resultado?.curso_nombre || curso.nombre,
        folio_personal: resultado?.folio_personal || null,
        fechas: fechasTexto,
        horario: horarioTexto,
        lugar: resultado?.lugar || curso.lugar || 'Por confirmar',
      },
    ],
  })
}

export async function registrarParticipanteExterno({
  curso,
  nombreCompleto,
  curp,
  email,
  institucion,
  estado,
  telefono,
  genero,
  niveles,
}) {
  const emailLimpio = String(email || '').trim().toLowerCase()
  const curpLimpio = String(curp || '').trim().toUpperCase()
  const telLimpio = String(telefono || '').replace(/\D/g, '')
  const nombreMayus = String(nombreCompleto || '').trim().toUpperCase()

  if (esCorreoInstitucionalITD(emailLimpio)) {
    return { ok: false, errorMsg: MENSAJES_RPC_EXTERNO.CORREO_ITD_NO_PERMITIDO }
  }

  const { data, error } = await supabase.rpc('registrar_participante_externo', {
    p_curso_id: curso.id,
    p_nombre_completo: nombreMayus,
    p_curp: curpLimpio,
    p_email: emailLimpio,
    p_institucion: String(institucion || '').trim().toUpperCase(),
    p_estado: String(estado || '').trim().toUpperCase(),
    p_telefono: telLimpio,
    p_genero: genero,
    p_nivel: Array.isArray(niveles) ? niveles.join(', ') : String(niveles || ''),
  })

  if (error || !data?.ok) {
    return {
      ok: false,
      errorMsg: traducirErrorRegistroExterno(error),
    }
  }

  let emailStatus = { ok: false, omitido: true }
  if (!data.ya_inscrito && curso) {
    emailStatus = await enviarConfirmacionRegistroExterno({
      email: emailLimpio,
      nombre: nombreMayus,
      curso,
      resultado: data,
    })
  }

  return {
    ok: true,
    resultado: data,
    emailStatus,
  }
}
