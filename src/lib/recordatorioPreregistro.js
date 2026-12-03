// src/lib/recordatorioPreregistro.js
// Detección de documentación faltante en preregistros y envío de recordatorios
// manuales o automáticos (después de 24 horas) por correo electrónico y WhatsApp.
import { supabase } from './supabaseClient';

const STORAGE_LOCAL_RECORDS = 'itd_prereg_recordatorios_v1';
const STORAGE_AUTO_ENABLED = 'itd_auto_recordatorio_prereg_24h';
const SESSION_LAST_SCAN = 'itd_auto_rec_ultima_revision';

function esErrorColumnaInexistente(err) {
  if (!err) return false;
  const msg = `${err.message || ''} ${err.details || ''} ${err.hint || ''}`.toLowerCase();
  return err.code === '42703' || err.code === 'PGRST204' || msg.includes('column') || msg.includes('schema cache');
}

export function estaAutoRecordatorioActivo() {
  try {
    const val = localStorage.getItem(STORAGE_AUTO_ENABLED);
    return val === null ? true : val === 'true';
  } catch {
    return true;
  }
}

export function setAutoRecordatorioActivo(activo) {
  try {
    localStorage.setItem(STORAGE_AUTO_ENABLED, activo ? 'true' : 'false');
  } catch {}
}

export function leerRegistroEnviosLocal() {
  try {
    const raw = localStorage.getItem(STORAGE_LOCAL_RECORDS);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function guardarRegistroEnvioLocal(preregistroId, fechaISO, total) {
  try {
    const actual = leerRegistroEnviosLocal();
    actual[preregistroId] = { fechaISO, total };
    localStorage.setItem(STORAGE_LOCAL_RECORDS, JSON.stringify(actual));
  } catch {}
}

export function obtenerUltimoRecordatorio(item) {
  const localMap = leerRegistroEnviosLocal();
  const local = localMap[item?.id];
  const dbISO = item?.recordatorio_enviado_at || null;
  const localISO = local?.fechaISO || null;

  let fechaISO = dbISO;
  if (localISO && (!dbISO || new Date(localISO).getTime() > new Date(dbISO).getTime())) {
    fechaISO = localISO;
  }

  const total = Math.max(Number(item?.recordatorio_total || 0), Number(local?.total || 0));
  return { fechaISO, total };
}

export function horasTranscurridasDesde(fechaISO) {
  if (!fechaISO) return Infinity;
  const ms = Date.now() - new Date(fechaISO).getTime();
  if (Number.isNaN(ms)) return 0;
  return Math.max(0, ms / (1000 * 60 * 60));
}

/**
 * Evalúa los 4 documentos obligatorios de un preregistro y devuelve cuáles faltan.
 * @param {object} item Registro de preregistro_cursos
 * @param {object|null} evaluacion Registro en evaluaciones_instructores
 * @param {string[]|null} archivosStorage Lista de nombres en Storage `${item.id}/` (null si no se consultó)
 */
export function obtenerDocumentosFaltantes(item, evaluacion, archivosStorage = null) {
  const faltantes = [];
  const completos = [];

  // 1. Oficio de Registro
  if (item?.oficio_no) {
    completos.push('1. Oficio de Registro');
  } else {
    faltantes.push({
      clave: 'oficio',
      etiqueta: '1. Oficio de Registro',
      detalle: 'Completa los datos del oficio de solicitud.',
    });
  }

  // 2. Evaluación de Criterios del Instructor
  if (evaluacion) {
    completos.push('2. Evaluación de Criterios del Instructor');
  } else {
    faltantes.push({
      clave: 'criterios',
      etiqueta: '2. Evaluación de Criterios del Instructor',
      detalle: 'Ingresa a "Preregistro de Curso" y presiona el botón "Evaluar Instructor" en tu tarjeta.',
    });
  }

  // 3. CVU del Instructor (PDF)
  const tieneCvu = Array.isArray(archivosStorage)
    ? archivosStorage.includes('1_cvu_instructor.pdf')
    : true;
  if (tieneCvu) {
    completos.push('3. CVU del Instructor (PDF)');
  } else {
    faltantes.push({
      clave: 'cvu',
      etiqueta: '3. CVU del Instructor (PDF)',
      detalle: 'Edita tu propuesta y sube el archivo PDF del CVU del instructor.',
    });
  }

  // 4. Ficha Técnica del Curso (PDF)
  const tieneFicha = Array.isArray(archivosStorage)
    ? archivosStorage.includes('2_ficha_tecnica.pdf')
    : true;
  if (tieneFicha) {
    completos.push('4. Ficha Técnica del Curso (PDF)');
  } else {
    faltantes.push({
      clave: 'ficha',
      etiqueta: '4. Ficha Técnica del Curso (PDF)',
      detalle: 'Edita tu propuesta y sube el archivo PDF de la Ficha Técnica.',
    });
  }

  return { faltantes, completos };
}

function escaparHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function construirCorreoRecordatorio({ item, faltantes, completos, urlPortal }) {
  const nombre = item?.docentes?.nombre_completo || item?.nombre_jefe || 'Docente / Jefe(a) de Departamento';
  const curso = item?.curso || 'Curso propuesto';
  const portal = urlPortal || (typeof window !== 'undefined' ? window.location.origin : 'https://itdurango.edu.mx');
  const asunto = `Recordatorio: Documentación pendiente de tu preregistro "${curso}" - ITD`;

  const listaFaltantesHtml = faltantes
    .map(
      (f) => `
      <li style="margin-bottom:8px;color:#991b1b;">
        <strong>❌ ${escaparHtml(f.etiqueta)}</strong><br/>
        <span style="font-size:13px;color:#7f1d1d;">${escaparHtml(f.detalle)}</span>
      </li>`
    )
    .join('');

  const listaCompletosHtml = completos.length
    ? `
      <div style="background-color:#f0fdf4;border:1px solid #bbf7d0;border-radius:8px;padding:12px 16px;margin-top:16px;">
        <p style="margin:0 0 6px;font-size:13px;font-weight:bold;color:#166534;">Documentos ya recibidos:</p>
        <ul style="margin:0;padding-left:18px;font-size:13px;color:#15803d;">
          ${completos.map((c) => `<li>✅ ${escaparHtml(c)}</li>`).join('')}
        </ul>
      </div>`
    : '';

  const html = `<!DOCTYPE html>
<html lang="es"><head><meta charset="utf-8"></head>
<body style="margin:0;padding:0;background-color:#f3f4f6;font-family:'Segoe UI',Arial,sans-serif;">
  <table width="100%" border="0" cellspacing="0" cellpadding="0"><tr><td align="center" style="padding:20px;">
    <div style="max-width:620px;margin:0 auto;background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 8px 20px rgba(0,0,0,0.08);">
      <div style="background-color:#1B396A;padding:24px 20px;text-align:center;">
        <h1 style="color:#ffffff;margin:0;font-size:20px;font-weight:bold;">Recordatorio de Documentación Pendiente</h1>
        <p style="color:#bfdbfe;margin:6px 0 0;font-size:13px;">Coordinación de Actualización Docente · ITD</p>
      </div>
      <div style="padding:28px 26px;color:#1f2937;font-size:14px;line-height:1.6;">
        <p style="margin-top:0;">Hola <strong>${escaparHtml(nombre)}</strong>,</p>
        <p>Detectamos que tu propuesta de curso en <strong>Preregistro</strong> aún tiene documentación pendiente para poder ser revisada y autorizada:</p>
        <div style="background-color:#f8fafc;border:1px solid #cbd5e1;border-radius:8px;padding:12px 14px;margin:14px 0;">
          <p style="margin:0;font-weight:bold;color:#1B396A;text-transform:uppercase;">${escaparHtml(curso)}</p>
          ${item?.oficio_no ? `<p style="margin:4px 0 0;font-size:12px;color:#475569;">Oficio No. ${escaparHtml(String(item.oficio_no).split('/')[0].trim())}</p>` : ''}
        </div>
        <div style="background-color:#fef2f2;border:1px solid #fecaca;border-left:4px solid #dc2626;border-radius:8px;padding:14px 16px;">
          <p style="margin:0 0 8px;font-weight:bold;color:#991b1b;">Documento(s) faltante(s) por completar:</p>
          <ul style="margin:0;padding-left:18px;">${listaFaltantesHtml}</ul>
        </div>
        ${listaCompletosHtml}
        <p style="margin-top:20px;">Para completar tu expediente, ingresa a la plataforma, ve a <strong>Preregistro de Curso</strong> y finaliza lo pendiente:</p>
        <p style="text-align:center;margin:22px 0;">
          <a href="${escaparHtml(portal)}" style="display:inline-block;background-color:#1B396A;color:#ffffff;text-decoration:none;font-weight:bold;padding:11px 22px;border-radius:8px;font-size:14px;">
            Ir a la plataforma ITD →
          </a>
        </p>
      </div>
      <div style="background-color:#f8fafc;padding:16px;text-align:center;border-top:1px solid #e2e8f0;font-size:11px;color:#64748b;">
        Coordinación de Actualización Docente · Instituto Tecnológico de Durango<br/>
        <em>Mensaje automático de seguimiento de preregistro.</em>
      </div>
    </div>
  </td></tr></table>
</body></html>`;

  const texto = `Hola ${nombre},\n\nTu preregistro del curso "${curso}" aún tiene pendiente:\n${faltantes
    .map((f) => `- ${f.etiqueta}: ${f.detalle}`)
    .join('\n')}\n\nIngresa a ${portal} en la sección Preregistro de Curso para completarlo.`;

  return { asunto, html, texto };
}

export function construirCuerpoTextoRecordatorio({ item, faltantes, completos = [], urlPortal }) {
  const nombre = item?.docentes?.nombre_completo || item?.nombre_jefe || 'Docente / Jefe(a) de Departamento';
  const curso = item?.curso || 'Curso propuesto';
  const portal = urlPortal || (typeof window !== 'undefined' ? window.location.origin : 'https://itdurango.edu.mx');
  const oficioLinea = item?.oficio_no
    ? `Oficio No. ${String(item.oficio_no).split('/')[0].trim()}\n`
    : '';

  const listaFaltantes = (faltantes || [])
    .map((f) => `• ❌ ${f.etiqueta}\n  ${f.detalle}`)
    .join('\n');

  const bloqueCompletos =
    completos && completos.length > 0
      ? `\nDocumentos ya recibidos:\n${completos.map((c) => `• ✅ ${c}`).join('\n')}\n`
      : '';

  return (
    `Hola ${nombre},\n\n` +
    `Detectamos que tu propuesta de curso en Preregistro aún tiene documentación pendiente para poder ser revisada y autorizada:\n\n` +
    `Curso: ${curso}\n` +
    oficioLinea +
    `\nDocumento(s) faltante(s) por completar:\n${listaFaltantes}\n` +
    bloqueCompletos +
    `\nPara completar tu expediente, ingresa a la plataforma (${portal}) en la sección "Preregistro de Curso" y finaliza lo pendiente.\n\n` +
    `Atentamente,\n` +
    `Coordinación de Actualización Docente\n` +
    `Instituto Tecnológico de Durango`
  );
}

export function construirGmailRecordatorioLink(item, faltantes, completos = [], urlPortal) {
  const correo = String(item?.docentes?.email || '').trim();
  const curso = item?.curso || 'Curso propuesto';
  const asunto = `Recordatorio: Documentación pendiente de tu preregistro "${curso}" - ITD`;
  const cuerpo = construirCuerpoTextoRecordatorio({ item, faltantes, completos, urlPortal });
  const toParam = correo ? `&to=${encodeURIComponent(correo)}` : '';
  return `https://mail.google.com/mail/?view=cm&fs=1${toParam}&su=${encodeURIComponent(asunto)}&body=${encodeURIComponent(cuerpo)}`;
}

export function construirMailtoRecordatorioLink(item, faltantes, completos = [], urlPortal) {
  const correo = String(item?.docentes?.email || '').trim();
  const curso = item?.curso || 'Curso propuesto';
  const asunto = `Recordatorio: Documentación pendiente de tu preregistro "${curso}" - ITD`;
  const cuerpo = construirCuerpoTextoRecordatorio({ item, faltantes, completos, urlPortal });
  return `mailto:${encodeURIComponent(correo)}?subject=${encodeURIComponent(asunto)}&body=${encodeURIComponent(cuerpo)}`;
}

export function construirWhatsAppRecordatorioLink(item, faltantes, urlPortal) {
  const nombre = item?.docentes?.nombre_completo || item?.nombre_jefe || 'Docente';
  const primerNombre = String(nombre).trim().split(' ')[0] || 'Docente';
  const portal = urlPortal || (typeof window !== 'undefined' ? window.location.origin : '');
  const faltantesLista = faltantes.map((f) => `• ❌ *${f.etiqueta}*: ${f.detalle}`).join('\n');

  const msg =
    `Hola ${primerNombre} 👋,\n\n` +
    `Te recordamos amablemente completar el expediente de tu preregistro de curso:\n` +
    `📘 *${item?.curso || 'Curso'}*\n\n` +
    `Aún falta lo siguiente:\n${faltantesLista}\n\n` +
    `Por favor ingresa al portal (${portal}) en *Preregistro de Curso* para completarlo y poder autorizar tu curso.`;

  const telRaw = String(item?.docentes?.telefono || '').replace(/[^0-9]/g, '');
  const tel = telRaw.length === 10 ? `52${telRaw}` : telRaw;
  if (tel) {
    return `https://api.whatsapp.com/send?phone=${tel}&text=${encodeURIComponent(msg)}`;
  }
  return `https://api.whatsapp.com/send?text=${encodeURIComponent(msg)}`;
}

export async function registrarRecordatorioEnviado(item) {
  const ahoraISO = new Date().toISOString();
  const prev = obtenerUltimoRecordatorio(item);
  const nuevoTotal = prev.total + 1;
  guardarRegistroEnvioLocal(item.id, ahoraISO, nuevoTotal);

  try {
    const respDb = await supabase
      .from('preregistro_cursos')
      .update({
        recordatorio_enviado_at: ahoraISO,
        recordatorio_total: nuevoTotal,
      })
      .eq('id', item.id);
    if (respDb.error && !esErrorColumnaInexistente(respDb.error)) {
      console.warn('No se pudo guardar fecha de recordatorio en BD:', respDb.error.message);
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
    return 'La Edge Function "send-email" desplegada en Supabase es una versión anterior y necesita actualizarse (npx supabase functions deploy send-email).';
  }
  return status && !baseMsg.includes(String(status)) ? `${baseMsg} (HTTP ${status})` : baseMsg;
}

export async function enviarRecordatorioPreregistro({ item, faltantes, completos = [] }) {
  const correo = String(item?.docentes?.email || '').trim();
  if (!correo) {
    throw new Error('El usuario no tiene correo registrado en el sistema.');
  }
  if (!faltantes || faltantes.length === 0) {
    throw new Error('Este preregistro ya tiene sus 4 documentos completos.');
  }

  const nombre = item?.docentes?.nombre_completo || item?.nombre_jefe || 'Docente';
  const urlPortal = typeof window !== 'undefined' ? window.location.origin : 'https://itdurango.edu.mx';
  const { asunto, html, texto } = construirCorreoRecordatorio({ item, faltantes, completos, urlPortal });

  // 1. Intentar usando el tipo dedicado 'recordatorio_preregistro'
  const respPrimario = await supabase.functions.invoke('send-email', {
    body: {
      tipo: 'recordatorio_preregistro',
      email: correo,
      nombre,
      curso: item.curso,
      faltantes,
      completos,
      asunto,
      html,
      mensaje: texto,
    },
  });

  if (respPrimario.error || respPrimario.data?.success === false) {
    const detallePrimario = await extraerDetalleErrorEdge(respPrimario.error, respPrimario.data);

    // 2. Fallback automático si la Edge Function desplegada aún no tiene la rama 'recordatorio_preregistro'
    // pero sí tiene la rama 'informe_ejecutivo'.
    const respFallback = await supabase.functions.invoke('send-email', {
      body: {
        tipo: 'informe_ejecutivo',
        emails: [correo],
        asunto,
        html,
        mensaje: texto,
      },
    });

    if (respFallback.error || respFallback.data?.success === false) {
      const detalleFallback = await extraerDetalleErrorEdge(respFallback.error, respFallback.data);
      throw new Error(detalleFallback || detallePrimario || 'No se pudo enviar el correo de recordatorio.');
    }
  }

  // Registrar fecha de envío en localStorage y en Supabase (si existen columnas)
  const registro = await registrarRecordatorioEnviado(item);
  return { ...registro, correo };
}

let scan24hEnCurso = null;

/**
 * Verifica preregistros pendientes con >24 horas sin documentación completa
 * y envía un recordatorio automático por correo (máximo 1 cada 24 horas).
 */
export async function verificarYEnviarRecordatorios24h({ forzar = false } = {}) {
  if (!forzar && scan24hEnCurso) {
    return scan24hEnCurso;
  }

  const ejecutar = async () => {
    if (!forzar && !estaAutoRecordatorioActivo()) {
      return { enviados: [], errores: [], omitidoPorThrottle: false };
    }

    if (!forzar) {
      try {
        const ultimaRev = Number(sessionStorage.getItem(SESSION_LAST_SCAN) || 0);
        if (ultimaRev && Date.now() - ultimaRev < 10 * 60 * 1000) {
          return { enviados: [], errores: [], omitidoPorThrottle: true };
        }
        sessionStorage.setItem(SESSION_LAST_SCAN, String(Date.now()));
      } catch {}
    }

    const [{ data: preregData }, { data: evalData }] = await Promise.all([
      supabase
        .from('preregistro_cursos')
        .select('*, docentes(nombre_completo, email, telefono, departamento)')
        .neq('estado', 'aprobado')
        .order('created_at', { ascending: true }),
      supabase.from('evaluaciones_instructores').select('*'),
    ]);

    const pendientes = preregData || [];
    if (pendientes.length === 0) return { enviados: [], errores: [] };

    const mapaEval = {};
    (evalData || []).forEach((ev) => {
      mapaEval[ev.preregistro_id] = ev;
    });

    const enviados = [];
    const errores = [];

    for (const item of pendientes) {
      const horasDesdeAlta = horasTranscurridasDesde(item.created_at);
      if (horasDesdeAlta < 24) continue;

      const { fechaISO } = obtenerUltimoRecordatorio(item);
      const horasDesdeUltimoEnvio = horasTranscurridasDesde(fechaISO);
      if (horasDesdeUltimoEnvio < 24) continue;

      if (!item.docentes?.email) continue;

      let archivosStorage = null;
      try {
        const { data: files, error: errFiles } = await supabase.storage
          .from('documentos_preregistro')
          .list(item.id);
        if (!errFiles && Array.isArray(files)) {
          archivosStorage = files.map((f) => f.name);
        }
      } catch {}

      const { faltantes, completos } = obtenerDocumentosFaltantes(
        item,
        mapaEval[item.id] || null,
        archivosStorage
      );

      if (faltantes.length === 0) continue;

      try {
        const res = await enviarRecordatorioPreregistro({ item, faltantes, completos });
        enviados.push({
          id: item.id,
          curso: item.curso,
          nombre: item.docentes?.nombre_completo || item.nombre_jefe,
          correo: res.correo,
          faltantes: faltantes.map((f) => f.etiqueta),
        });
      } catch (err) {
        errores.push({
          id: item.id,
          curso: item.curso,
          error: err.message || String(err),
        });
      }
    }

    return { enviados, errores };
  };

  if (forzar) {
    return ejecutar();
  }

  scan24hEnCurso = ejecutar().finally(() => {
    scan24hEnCurso = null;
  });
  return scan24hEnCurso;
}
