// src/lib/recordatorioEncuesta.js
// Invitación automática y manual por correo electrónico para responder la
// Encuesta de Opinión (Formato ITD-AD-FO-09) el último día del curso,
// 30 a 60 minutos antes de concluir su horario (hora_fin).
import { supabase } from './supabaseClient';
import { formatearRangoFechas, formatearHora } from './formatoFechas';
import { obtenerInscripcionesConEncuestaRespondida } from './encuesta';

const STORAGE_LOCAL_ENCUESTAS = 'itd_encuesta_invitaciones_v1';
const STORAGE_AUTO_ENCUESTA = 'itd_auto_invitacion_encuesta_cierre';
const SESSION_LAST_SCAN = 'itd_auto_encuesta_ultima_revision';
const LOGO_URL = 'https://raw.githubusercontent.com/DA-itd/web/main/logo_itdurango.png';

function esErrorColumnaInexistente(err) {
  if (!err) return false;
  const msg = `${err.message || ''} ${err.details || ''} ${err.hint || ''}`.toLowerCase();
  return err.code === '42703' || err.code === 'PGRST204' || msg.includes('column') || msg.includes('schema cache');
}

export function estaAutoEncuestaActivo() {
  try {
    const val = localStorage.getItem(STORAGE_AUTO_ENCUESTA);
    return val === null ? true : val === 'true';
  } catch {
    return true;
  }
}

export function setAutoEncuestaActivo(activo) {
  try {
    localStorage.setItem(STORAGE_AUTO_ENCUESTA, activo ? 'true' : 'false');
  } catch {}
}

export function leerRegistroEnviosEncuestaLocal() {
  try {
    const raw = localStorage.getItem(STORAGE_LOCAL_ENCUESTAS);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function guardarRegistroEnvioEncuestaLocal(inscripcionId, fechaISO, total) {
  try {
    const actual = leerRegistroEnviosEncuestaLocal();
    actual[inscripcionId] = { fechaISO, total };
    localStorage.setItem(STORAGE_LOCAL_ENCUESTAS, JSON.stringify(actual));
  } catch {}
}

export function obtenerUltimaInvitacionEncuesta(inscripcion) {
  const localMap = leerRegistroEnviosEncuestaLocal();
  const local = localMap[inscripcion?.id];
  const dbISO = inscripcion?.encuesta_recordatorio_enviado_at || null;
  const localISO = local?.fechaISO || null;

  let fechaISO = dbISO;
  if (localISO && (!dbISO || new Date(localISO).getTime() > new Date(dbISO).getTime())) {
    fechaISO = localISO;
  }

  const total = Math.max(
    Number(inscripcion?.encuesta_recordatorio_total || 0),
    Number(local?.total || 0)
  );
  return { fechaISO, total };
}

/**
 * Devuelve fecha y hora actual en Durango (America/Mexico_City).
 */
export function obtenerAhoraDurango(fechaRef = new Date()) {
  try {
    const fmt = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Mexico_City',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
    const parts = Object.fromEntries(fmt.formatToParts(fechaRef).map((p) => [p.type, p.value]));
    const hh = Number(parts.hour === '24' ? '00' : parts.hour);
    const mm = Number(parts.minute || 0);
    return {
      fechaISO: `${parts.year}-${parts.month}-${parts.day}`,
      minutos: hh * 60 + mm,
      horaTexto: `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`,
    };
  } catch {
    const y = fechaRef.getFullYear();
    const m = String(fechaRef.getMonth() + 1).padStart(2, '0');
    const d = String(fechaRef.getDate()).padStart(2, '0');
    const hh = fechaRef.getHours();
    const mm = fechaRef.getMinutes();
    return {
      fechaISO: `${y}-${m}-${d}`,
      minutos: hh * 60 + mm,
      horaTexto: `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`,
    };
  }
}

export function parsearMinutosHora(horaStr) {
  if (!horaStr) return null;
  const match = String(horaStr).match(/(\d{1,2}):(\d{2})/);
  if (!match) return null;
  const hh = Number(match[1]);
  const mm = Number(match[2]);
  if (Number.isNaN(hh) || Number.isNaN(mm) || hh < 0 || hh > 23 || mm < 0 || mm > 59) {
    return null;
  }
  return hh * 60 + mm;
}

function formatearMinutos(mins) {
  const safe = Math.max(0, Math.min(23 * 60 + 59, mins));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function restarDiasISO(fechaISO, dias) {
  const [y, m, d] = String(fechaISO || '').slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return String(fechaISO || '').slice(0, 10);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() - dias);
  return dt.toISOString().slice(0, 10);
}

/**
 * Evalúa si el curso está hoy en su ventana de cierre (60 min antes de hora_fin)
 * o si concluyó recientemente (últimos 60 días) dentro de una convocatoria activa.
 */
export function evaluarVentanaInvitacionCurso(curso, ahora = obtenerAhoraDurango()) {
  const fechaFin = String(curso?.fecha_fin || '').slice(0, 10);
  const fechaLimiteReciente = restarDiasISO(ahora.fechaISO, 60);
  const esUltimoDiaHoy = Boolean(fechaFin && fechaFin === ahora.fechaISO);
  const esRecienConcluido = Boolean(fechaFin && fechaFin < ahora.fechaISO && fechaFin >= fechaLimiteReciente);

  const finMinutos = parsearMinutosHora(curso?.hora_fin);
  const inicioVentanaMin = finMinutos !== null ? Math.max(0, finMinutos - 60) : 13 * 60;
  const horaVentanaTexto = formatearMinutos(inicioVentanaMin);
  const horaFinTexto = finMinutos !== null ? formatearMinutos(finMinutos) : '15:00';

  const enVentanaHoy = esUltimoDiaHoy && ahora.minutos >= inicioVentanaMin;
  const enVentanaEnvio = enVentanaHoy || esRecienConcluido;
  const yaPasoHoraFin =
    Boolean(fechaFin) &&
    (fechaFin < ahora.fechaISO || (esUltimoDiaHoy && finMinutos !== null && ahora.minutos >= finMinutos));

  return {
    esUltimoDiaHoy,
    esRecienConcluido,
    enVentanaHoy,
    enVentanaEnvio,
    yaPasoHoraFin,
    horaVentanaTexto,
    horaFinTexto,
  };
}

function escaparHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function construirCorreoInvitacionEncuesta({ inscripcion, curso, urlPortal }) {
  const nombre = inscripcion?.docentes?.nombre_completo || 'Docente';
  const cursoNombre = curso?.nombre || 'Curso de Actualización Docente';
  const folio = inscripcion?.folio_personal || curso?.folio || '';
  const fechas =
    curso?.fecha_inicio && curso?.fecha_fin
      ? formatearRangoFechas(curso.fecha_inicio, curso.fecha_fin)
      : '';
  const horario =
    curso?.hora_inicio && curso?.hora_fin
      ? `${formatearHora(curso.hora_inicio)} a ${formatearHora(curso.hora_fin)} hrs`
      : curso?.horario || '';
  const instructor = curso?.instructor || '';
  const portal =
    urlPortal ||
    (typeof window !== 'undefined' ? window.location.origin : 'https://act-doc-itd.vercel.app');

  const asunto = `Encuesta de Opinión · ${cursoNombre} - Actualización Docente ITD`;

  const detalles = [
    folio
      ? `<tr><td style="padding:3px 0;color:#475569;font-size:13px;"><strong>Folio:</strong> <span style="font-family:monospace;background:#e0f2fe;color:#0369a1;padding:2px 6px;border-radius:4px;font-weight:bold;">${escaparHtml(folio)}</span></td></tr>`
      : '',
    fechas
      ? `<tr><td style="padding:3px 0;color:#475569;font-size:13px;"><strong>Fechas:</strong> ${escaparHtml(fechas)}</td></tr>`
      : '',
    horario
      ? `<tr><td style="padding:3px 0;color:#475569;font-size:13px;"><strong>Horario:</strong> ${escaparHtml(horario)}</td></tr>`
      : '',
    instructor
      ? `<tr><td style="padding:3px 0;color:#475569;font-size:13px;"><strong>Instructor(a):</strong> ${escaparHtml(instructor)}</td></tr>`
      : '',
  ]
    .filter(Boolean)
    .join('');

  const html = `<!DOCTYPE html>
<html lang="es">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"></head>
<body style="margin:0;padding:0;font-family:'Segoe UI',Arial,sans-serif;background-color:#f3f4f6;">
  <table width="100%" border="0" cellspacing="0" cellpadding="0" style="background-color:#f3f4f6;">
    <tr>
      <td align="center" style="padding:24px 12px;">
        <div style="max-width:600px;margin:0 auto;background-color:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 10px 20px -5px rgba(27,57,106,0.14);text-align:left;">
          <div style="background-color:#1B396A;padding:28px 24px;text-align:center;">
            <img src="${LOGO_URL}" alt="ITD" style="height:72px;margin-bottom:12px;background-color:#ffffff;border-radius:50%;padding:6px;">
            <h1 style="color:#ffffff;margin:0;font-size:21px;font-weight:bold;line-height:1.3;">
              Encuesta de Opinión · Cierre de Curso
            </h1>
            <p style="color:#bfdbfe;margin:6px 0 0;font-size:13px;">
              Coordinación de Actualización Docente · Formato ITD-AD-FO-09
            </p>
          </div>
          <div style="padding:32px 28px;color:#1f2937;font-size:15px;line-height:1.65;">
            <p style="margin-top:0;margin-bottom:16px;">
              Estimado(a) <strong>${escaparHtml(nombre)}</strong>,
            </p>
            <p style="margin-top:0;margin-bottom:18px;color:#374151;">
              Agradecemos tu participación en la jornada de capacitación docente. Nos encontramos en el cierre de tu curso y te invitamos amablemente a responder la <strong>Encuesta de Opinión (ITD-AD-FO-09)</strong>:
            </p>
            <div style="background-color:#f8fafc;border:1px solid #cbd5e1;border-left:4px solid #1B396A;border-radius:8px;padding:16px 18px;margin-bottom:20px;">
              <h2 style="color:#1B396A;margin:0 0 8px 0;font-size:15px;text-transform:uppercase;line-height:1.4;">
                ${escaparHtml(cursoNombre)}
              </h2>
              ${detalles ? `<table width="100%" border="0" cellspacing="0" cellpadding="0">${detalles}</table>` : ''}
            </div>
            <div style="background-color:#fffbeb;border:1px solid #fde68a;border-left:4px solid #d97706;border-radius:8px;padding:14px 16px;margin-bottom:24px;">
              <p style="margin:0 0 6px;font-size:13px;font-weight:bold;color:#92400e;">
                Requisito para liberar tu constancia oficial:
              </p>
              <p style="margin:0;font-size:13px;color:#78350f;line-height:1.5;">
                Responder la encuesta toma menos de <strong>3 minutos</strong> y es un requisito indispensable (junto con el registro de tu asistencia por parte de la coordinación) para habilitar la descarga de tu constancia en PDF.
              </p>
            </div>
            <div style="text-align:center;margin:26px 0;">
              <a href="${escaparHtml(portal)}" style="display:inline-block;background-color:#1B396A;color:#ffffff;text-decoration:none;font-weight:bold;font-size:15px;padding:13px 26px;border-radius:8px;box-shadow:0 4px 10px rgba(27,57,106,0.2);">
                Responder Encuesta de Opinión →
              </a>
            </div>
            <p style="font-size:12px;color:#64748b;text-align:center;margin:0;">
              Ingresa al portal con tu correo institucional <strong>@itdurango.edu.mx</strong> en la sección <strong>Descarga de Constancias</strong>.<br>
              Si el botón no abre, copia y pega este enlace:<br>
              <a href="${escaparHtml(portal)}" style="color:#1B396A;word-break:break-all;">${escaparHtml(portal)}</a>
            </p>
          </div>
          <div style="background-color:#f8fafc;padding:18px 20px;text-align:center;border-top:1px solid #e2e8f0;">
            <p style="font-size:12px;font-weight:bold;color:#475569;margin:0;">
              Coordinación de Actualización Docente · Desarrollo Académico
            </p>
            <p style="font-size:12px;color:#64748b;margin:4px 0 0;">
              Instituto Tecnológico de Durango
            </p>
            <p style="font-size:11px;color:#94a3b8;margin:6px 0 0;font-style:italic;">
              Este es un correo automático, favor de no responder a esta dirección.
            </p>
          </div>
        </div>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return { asunto, html, folio, fechas, horario, instructor, portal };
}

export async function registrarInvitacionEncuestaEnviada(inscripcion) {
  const ahoraISO = new Date().toISOString();
  const prev = obtenerUltimaInvitacionEncuesta(inscripcion);
  const nuevoTotal = prev.total + 1;
  guardarRegistroEnvioEncuestaLocal(inscripcion.id, ahoraISO, nuevoTotal);

  try {
    const respDb = await supabase
      .from('inscripciones')
      .update({
        encuesta_recordatorio_enviado_at: ahoraISO,
        encuesta_recordatorio_total: nuevoTotal,
      })
      .eq('id', inscripcion.id);
    if (respDb.error && !esErrorColumnaInexistente(respDb.error)) {
      console.warn('No se pudo guardar envío de invitación en BD:', respDb.error.message);
    }
  } catch {}

  return { fechaISO: ahoraISO, total: nuevoTotal };
}

async function extraerDetalleErrorEdge(error, data) {
  if (data?.message) return String(data.message);
  if (data?.error) return String(data.error);
  if (!error) return '';

  let status = null;
  let bodyText = '';
  const ctx = error.context;

  if (ctx) {
    status = ctx.status || null;
    try {
      const resp = typeof ctx.clone === 'function' ? ctx.clone() : ctx;
      if (typeof resp.text === 'function') {
        bodyText = await resp.text();
      } else if (typeof ctx === 'string') {
        bodyText = ctx;
      }
    } catch {}
  }

  let parsedMsg = '';
  if (bodyText) {
    try {
      const parsed = JSON.parse(bodyText);
      parsedMsg = parsed?.message || parsed?.error || parsed?.msg || '';
    } catch {
      parsedMsg = bodyText.trim();
    }
  }

  const baseMsg = parsedMsg || error.message || 'Error al invocar la función de correo.';
  const lower = baseMsg.toLowerCase();

  if (status === 404 || lower.includes('requested function was not found')) {
    return 'La Edge Function "send-email" no está desplegada en Supabase (HTTP 404).';
  }
  if (lower.includes('faltan datos (email, nombre o cursos)')) {
    return 'La Edge Function "send-email" desplegada en Supabase necesita actualizarse (npx supabase functions deploy send-email).';
  }
  return status && !baseMsg.includes(String(status)) ? `${baseMsg} (HTTP ${status})` : baseMsg;
}

export async function enviarInvitacionEncuestaDocente({ inscripcion, curso, urlPortal }) {
  const correo = String(inscripcion?.docentes?.email || '').trim();
  if (!correo) {
    throw new Error('El docente no tiene correo electrónico registrado.');
  }

  const nombre = inscripcion?.docentes?.nombre_completo || 'Docente';
  const { asunto, html, folio, fechas, horario, instructor, portal } =
    construirCorreoInvitacionEncuesta({ inscripcion, curso, urlPortal });

  const resp = await supabase.functions.invoke('send-email', {
    body: {
      tipo: 'invitacion_encuesta',
      email: correo,
      nombre,
      curso: curso?.nombre || 'Curso de Actualización Docente',
      folio,
      fechas,
      horario,
      instructor,
      urlPortal: portal,
      asunto,
      html,
    },
  });

  if (resp.error || resp.data?.success === false) {
    const detalle = await extraerDetalleErrorEdge(resp.error, resp.data);
    throw new Error(detalle || 'No se pudo enviar la invitación de encuesta.');
  }

  const registro = await registrarInvitacionEncuestaEnviada(inscripcion);
  return {
    ...registro,
    correo: resp.data?.enviado_a || correo,
    nombre,
    curso: curso?.nombre || '',
  };
}

export async function enviarInvitacionesEncuestaCurso({
  curso,
  inscritos,
  respondidasSet = new Set(),
  respetarYaEnviados = true,
  urlPortal,
}) {
  const enviados = [];
  const omitidos = [];
  const errores = [];

  for (const ins of inscritos || []) {
    if (ins.estado === 'cancelado' || ins.estado === 'baja') {
      omitidos.push({ id: ins.id, motivo: 'inactivo' });
      continue;
    }

    const yaContesto = respondidasSet?.has(ins.id);
    if (yaContesto) {
      omitidos.push({
        id: ins.id,
        nombre: ins.docentes?.nombre_completo || 'Docente',
        motivo: 'encuesta_contestada',
      });
      continue;
    }

    if (respetarYaEnviados) {
      const prev = obtenerUltimaInvitacionEncuesta(ins);
      if (prev.fechaISO) {
        omitidos.push({
          id: ins.id,
          nombre: ins.docentes?.nombre_completo || 'Docente',
          motivo: 'ya_enviado',
        });
        continue;
      }
    }

    if (!String(ins.docentes?.email || '').trim()) {
      omitidos.push({
        id: ins.id,
        nombre: ins.docentes?.nombre_completo || 'Docente',
        motivo: 'sin_correo',
      });
      continue;
    }

    try {
      const res = await enviarInvitacionEncuestaDocente({
        inscripcion: ins,
        curso,
        urlPortal,
      });
      enviados.push({ id: ins.id, ...res });
    } catch (err) {
      errores.push({
        id: ins.id,
        nombre: ins.docentes?.nombre_completo || 'Docente',
        correo: ins.docentes?.email || '',
        error: err?.message || String(err),
      });
    }
  }

  return { enviados, omitidos, errores };
}

let scanEncuestaEnCurso = null;

/**
 * Revisa cursos activos cuya fecha_fin es HOY (hora de Durango) y ya están
 * dentro de la ventana de cierre (60 min antes de hora_fin), enviando la
 * invitación por correo una sola vez a docentes activos sin encuesta respondida.
 */
export async function verificarYEnviarInvitacionesEncuestaAuto({ forzar = false } = {}) {
  if (!forzar && scanEncuestaEnCurso) {
    return scanEncuestaEnCurso;
  }

  const ejecutar = async () => {
    if (!forzar && !estaAutoEncuestaActivo()) {
      return { enviados: [], omitidos: [], errores: [], cursosEvaluados: 0 };
    }

    if (!forzar) {
      try {
        const ultimaRev = Number(sessionStorage.getItem(SESSION_LAST_SCAN) || 0);
        if (ultimaRev && Date.now() - ultimaRev < 10 * 60 * 1000) {
          return { enviados: [], omitidos: [], errores: [], cursosEvaluados: 0, omitidoPorThrottle: true };
        }
        sessionStorage.setItem(SESSION_LAST_SCAN, String(Date.now()));
      } catch {}
    }

    const ahora = obtenerAhoraDurango();
    const fechaLimiteReciente = restarDiasISO(ahora.fechaISO, 60);

    const { data: convs, error: errConvs } = await supabase
      .from('convocatorias')
      .select('id')
      .eq('activo', true);

    if (errConvs || !convs || convs.length === 0) {
      return { enviados: [], omitidos: [], errores: [], cursosEvaluados: 0 };
    }

    const { data: cursosData, error: errCursos } = await supabase
      .from('cursos')
      .select('id, folio, nombre, instructor, fecha_inicio, fecha_fin, hora_inicio, hora_fin, horario, status, cerrado_manualmente, estado')
      .in('convocatoria_id', convs.map((c) => c.id))
      .eq('status', 'activo')
      .gte('fecha_fin', fechaLimiteReciente)
      .lte('fecha_fin', ahora.fechaISO);

    if (errCursos || !cursosData || cursosData.length === 0) {
      return { enviados: [], omitidos: [], errores: [], cursosEvaluados: 0 };
    }

    const cursosEnVentana = cursosData.filter((c) => {
      if (c.cerrado_manualmente || c.estado === 'cerrado' || c.estado === 'concluido') return false;
      return evaluarVentanaInvitacionCurso(c, ahora).enVentanaEnvio;
    });

    if (cursosEnVentana.length === 0) {
      return { enviados: [], omitidos: [], errores: [], cursosEvaluados: 0 };
    }

    const cursoIds = cursosEnVentana.map((c) => c.id);
    let insData = null;

    const respConCols = await supabase
      .from('inscripciones')
      .select('id, curso_id, estado, folio_personal, encuesta_recordatorio_enviado_at, encuesta_recordatorio_total, docentes(id, nombre_completo, email)')
      .in('curso_id', cursoIds);

    if (!respConCols.error) {
      insData = respConCols.data || [];
    } else if (esErrorColumnaInexistente(respConCols.error)) {
      const respBase = await supabase
        .from('inscripciones')
        .select('id, curso_id, estado, folio_personal, docentes(id, nombre_completo, email)')
        .in('curso_id', cursoIds);
      if (respBase.error) throw respBase.error;
      insData = respBase.data || [];
    } else {
      throw respConCols.error;
    }

    insData = (insData || []).filter((i) => i.estado !== 'cancelado' && i.estado !== 'baja');

    if (insData.length === 0) {
      return { enviados: [], omitidos: [], errores: [], cursosEvaluados: cursosEnVentana.length };
    }

    const respondidasSet = await obtenerInscripcionesConEncuestaRespondida(insData.map((i) => i.id));
    const mapaCursos = Object.fromEntries(cursosEnVentana.map((c) => [c.id, c]));

    const enviados = [];
    const omitidos = [];
    const errores = [];

    for (const curso of cursosEnVentana) {
      const inscritosCurso = insData.filter((i) => i.curso_id === curso.id);
      const res = await enviarInvitacionesEncuestaCurso({
        curso: mapaCursos[curso.id],
        inscritos: inscritosCurso,
        respondidasSet,
        respetarYaEnviados: true,
      });
      enviados.push(...res.enviados);
      omitidos.push(...res.omitidos);
      errores.push(...res.errores);
    }

    return {
      enviados,
      omitidos,
      errores,
      cursosEvaluados: cursosEnVentana.length,
    };
  };

  if (forzar) {
    return ejecutar();
  }

  scanEncuestaEnCurso = ejecutar().finally(() => {
    scanEncuestaEnCurso = null;
  });
  return scanEncuestaEnCurso;
}
