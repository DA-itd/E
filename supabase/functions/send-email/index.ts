// Supabase Edge Function: send-email
// Envía correos de confirmación, cancelación, recordatorio e informes PDF.
//
// Proveedores soportados (en orden de prioridad):
// 1. Google Apps Script (RECOMENDADO - gratuito con tu cuenta Google Workspace / Gmail):
//    Requiere configurar en Supabase -> Project Settings -> Edge Functions -> Secrets:
//      - APPS_SCRIPT_WEBHOOK_URL : URL /exec de la Aplicación web (ver supabase/apps-script-correo.gs)
//      - APPS_SCRIPT_TOKEN       : Mismo token secreto guardado en Propiedades del Script
// 2. SendGrid (respaldo si no hay APPS_SCRIPT_WEBHOOK_URL):
//      - SENDGRID_API_KEY

const APPS_SCRIPT_WEBHOOK_URL = Deno.env.get('APPS_SCRIPT_WEBHOOK_URL') || ''
const APPS_SCRIPT_TOKEN = Deno.env.get('APPS_SCRIPT_TOKEN') || ''
const SENDGRID_API_KEY = Deno.env.get('SENDGRID_API_KEY') || ''
const FROM_EMAIL = Deno.env.get('FROM_EMAIL') || 'coord_actualizaciondocente@itdurango.edu.mx'
const FROM_NAME = 'Actualización Docente ITD (no responder este correo)'
const LOGO_URL = 'https://raw.githubusercontent.com/DA-itd/web/main/logo_itdurango.png'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

function escapeHtml(valor: unknown): string {
  return String(valor ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function validarUrlAppsScript(rawUrl: string): URL {
  let parsed: URL
  try {
    parsed = new URL(rawUrl.trim())
  } catch {
    throw new Error('La URL configurada en APPS_SCRIPT_WEBHOOK_URL no es válida.')
  }
  if (parsed.protocol !== 'https:') {
    throw new Error('APPS_SCRIPT_WEBHOOK_URL debe usar protocolo HTTPS.')
  }
  const hostsPermitidos = ['script.google.com', 'script.googleusercontent.com']
  if (!hostsPermitidos.includes(parsed.hostname.toLowerCase())) {
    throw new Error('APPS_SCRIPT_WEBHOOK_URL debe apuntar a script.google.com.')
  }
  if (!/^\/(?:a\/[^/]+\/)?macros\//.test(parsed.pathname)) {
    throw new Error('APPS_SCRIPT_WEBHOOK_URL debe ser una URL de Aplicación web de Apps Script (/macros/...).')
  }
  return parsed
}

function esEmailValido(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
}

interface AdjuntoCorreo {
  content: string
  filename: string
  type: string
  disposition?: string
}

async function enviarViaAppsScript({
  to,
  bcc = [],
  subject,
  html,
  attachments = [],
}: {
  to: string
  bcc?: string[]
  subject: string
  html: string
  attachments?: AdjuntoCorreo[]
}) {
  const url = validarUrlAppsScript(APPS_SCRIPT_WEBHOOK_URL)
  if (!APPS_SCRIPT_TOKEN.trim()) {
    throw new Error('Falta configurar el secret APPS_SCRIPT_TOKEN en Supabase.')
  }

  const resp = await fetch(url.toString(), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    redirect: 'follow',
    body: JSON.stringify({
      token: APPS_SCRIPT_TOKEN.trim(),
      to,
      bcc,
      subject,
      htmlBody: html,
      fromName: FROM_NAME,
      attachments: attachments.map((a) => ({
        content: a.content,
        filename: a.filename,
        type: a.type,
      })),
    }),
  })

  const rawText = await resp.text()
  const trimmed = rawText.trim()

  if (
    trimmed.startsWith('<') ||
    trimmed.includes('accounts.google.com') ||
    trimmed.includes('ServiceLogin')
  ) {
    throw new Error(
      'Google Apps Script devolvió una pantalla de acceso en lugar de JSON. Verifica que la implementación web tenga "Quién tiene acceso: Cualquier usuario".'
    )
  }

  let parsed: { success?: boolean; message?: string; error?: string } | null = null
  try {
    parsed = JSON.parse(trimmed)
  } catch {
    if (!resp.ok) {
      throw new Error(`Error al conectar con Google Apps Script (HTTP ${resp.status}).`)
    }
    throw new Error('Respuesta inesperada de Google Apps Script (no es JSON).')
  }

  if (!resp.ok || parsed?.success === false) {
    throw new Error(
      parsed?.message ||
        parsed?.error ||
        `Error al enviar correo con Google Apps Script (HTTP ${resp.status}).`
    )
  }

  return parsed
}

async function enviarViaSendGrid({
  to,
  bcc = [],
  subject,
  html,
  attachments = [],
}: {
  to: string
  bcc?: string[]
  subject: string
  html: string
  attachments?: AdjuntoCorreo[]
}) {
  const personalization: Record<string, unknown> = {
    to: [{ email: to }],
  }
  if (bcc.length > 0) {
    personalization.bcc = bcc.map((email) => ({ email }))
  }

  const payload: Record<string, unknown> = {
    personalizations: [personalization],
    from: { email: FROM_EMAIL, name: FROM_NAME },
    subject,
    content: [{ type: 'text/html', value: html }],
  }
  if (attachments.length > 0) {
    payload.attachments = attachments
  }

  const resp = await fetch('https://api.sendgrid.com/v3/mail/send', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${SENDGRID_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  })

  if (!resp.ok) {
    let mensaje = `Error al enviar el correo con SendGrid (status ${resp.status}).`
    try {
      const data = await resp.json()
      if (data?.errors?.length) {
        mensaje = data.errors.map((e: { message: string }) => e.message).join('; ')
      }
    } catch {
      // el cuerpo no era JSON
    }
    throw new Error(mensaje)
  }
}

async function despacharCorreo(params: {
  to: string
  bcc?: string[]
  subject: string
  html: string
  attachments?: AdjuntoCorreo[]
}) {
  if (APPS_SCRIPT_WEBHOOK_URL.trim()) {
    await enviarViaAppsScript(params)
    return 'google-apps-script'
  }
  if (SENDGRID_API_KEY.trim()) {
    await enviarViaSendGrid(params)
    return 'sendgrid'
  }
  throw new Error(
    'Falta configurar el proveedor de correo en Supabase (APPS_SCRIPT_WEBHOOK_URL o SENDGRID_API_KEY).'
  )
}

interface CursoCorreo {
  nombre?: string
  folio_personal?: string | null
  fechas?: string
  horario?: string
  lugar?: string
}

function tarjetaCurso(curso: CursoCorreo, esCancelacion: boolean) {
  const nombreCurso = escapeHtml(curso.nombre)
  const folioPersonal = escapeHtml(curso.folio_personal || '')
  const fechas = escapeHtml(curso.fechas || '')
  const horario = escapeHtml(curso.horario || '')
  const lugar = escapeHtml(curso.lugar || '')

  if (esCancelacion) {
    return `
      <div style="background-color:#fef2f2;border:1px solid #fecaca;border-radius:8px;padding:16px;margin-bottom:12px;">
        <h3 style="color:#991b1b;margin-top:0;margin-bottom:8px;font-size:16px;text-transform:uppercase;">${nombreCurso}</h3>
        <div style="margin-bottom:8px;">
          <span style="font-weight:bold;color:#7f1d1d;">Folio Cancelado:</span>
          <span style="background-color:#fee2e2;color:#991b1b;padding:4px 8px;border-radius:4px;font-family:monospace;text-decoration:line-through;border:1px solid #fca5a5;">${folioPersonal}</span>
        </div>
        <div style="font-size:12px;font-weight:bold;color:#dc2626;display:inline-block;padding:4px 8px;border-radius:12px;border:1px solid #fecaca;">
          BAJA PROCESADA
        </div>
      </div>`
  }
  return `
    <div style="background-color:#f0f9ff;border:1px solid #bae6fd;border-radius:8px;padding:16px;margin-bottom:12px;font-family:'Segoe UI',sans-serif;">
      <h3 style="color:#0369a1;margin-top:0;margin-bottom:8px;font-size:16px;text-transform:uppercase;">${nombreCurso}</h3>
      <div style="margin-bottom:8px;">
        <span style="font-weight:bold;color:#0c4a6e;">Folio de Registro:</span>
        <span style="background-color:#e0f2fe;color:#0284c7;padding:4px 8px;border-radius:4px;font-family:monospace;font-weight:bold;font-size:14px;border:1px solid #7dd3fc;">${folioPersonal}</span>
      </div>
      <div style="font-size:13px;color:#4b5563;">
        <p style="margin:2px 0;">Fechas: ${fechas}</p>
        <p style="margin:2px 0;">Horario: ${horario}</p>
        <p style="margin:2px 0;">Lugar: ${lugar}</p>
      </div>
    </div>`
}

function construirCorreo({
  tipo,
  nombre,
  cursos,
}: {
  tipo: string
  nombre: string
  cursos: CursoCorreo[]
}) {
  const esCancelacion = tipo === 'cancelacion'
  const colorHeader = esCancelacion ? '#9D2449' : '#1B396A'
  const colorTexto = esCancelacion ? '#fecaca' : '#bfdbfe'
  const titulo = esCancelacion ? 'Confirmación de Cancelación' : 'Confirmación de Inscripción'
  const mensaje = esCancelacion
    ? 'Hemos procesado tu solicitud de <strong>baja</strong> para los siguientes cursos.'
    : 'Hemos recibido y procesado exitosamente tu solicitud de inscripción.'
  const tarjetas = cursos.map((c) => tarjetaCurso(c, esCancelacion)).join('')
  const pieMensaje = esCancelacion
    ? '<p style="font-size:14px;color:#6b7280;text-align:center;">Si deseas inscribirte nuevamente, deberás realizar el proceso sujeto a cupo disponible.</p>'
    : '<p style="font-size:16px;font-weight:bold;color:#1B396A;text-align:center;">¡Te esperamos en los cursos!</p>'

  return `<!DOCTYPE html><html><head><meta charset="utf-8"></head>
    <body style="margin:0;padding:0;font-family:'Segoe UI',sans-serif;background-color:#f3f4f6;">
      <table width="100%" border="0" cellspacing="0" cellpadding="0"><tr><td align="center" style="padding:20px;">
        <div style="max-width:600px;margin:0 auto;background-color:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 10px 15px -3px rgba(0,0,0,0.1);">
          <div style="background-color:${colorHeader};padding:30px 20px;text-align:center;">
            <img src="${LOGO_URL}" alt="ITD" style="height:80px;margin-bottom:15px;background-color:white;border-radius:50%;padding:8px;">
            <h1 style="color:white;margin:0;font-size:24px;font-weight:bold;">${titulo}</h1>
            <p style="color:${colorTexto};margin:5px 0 0;font-size:14px;">Coordinación de Actualización Docente</p>
          </div>
          <div style="padding:40px 30px;">
            <p style="font-size:16px;color:#1f2937;margin-bottom:20px;">Hola <strong>${escapeHtml(nombre)}</strong>,</p>
            <p style="font-size:15px;color:#4b5563;line-height:1.6;margin-bottom:25px;">${mensaje}</p>
            ${tarjetas}
            <div style="margin-top:30px;padding-top:20px;border-top:1px solid #e5e7eb;">
              ${esCancelacion ? '' : `
              <div style="background-color:#fffbeb;border-left:4px solid #f59e0b;padding:12px;margin-bottom:20px;border-radius:4px;">
                <p style="font-size:13px;color:#92400e;margin:0;"><strong>Importante:</strong> Guarda este correo como comprobante de tu inscripción.</p>
              </div>`}
              ${pieMensaje}
            </div>
          </div>
          <div style="background-color:#f8fafc;padding:20px;text-align:center;border-top:1px solid #e2e8f0;">
            <p style="font-size:12px;font-weight:bold;color:#64748b;margin:0;">Coordinación de Actualización Docente</p>
            <p style="font-size:12px;color:#94a3b8;margin:5px 0;">Instituto Tecnológico de Durango</p>
            <p style="font-size:11px;color:#94a3b8;margin:5px 0 0;font-style:italic;">Este es un correo automático, favor de no responder a esta dirección.</p>
          </div>
        </div>
      </td></tr></table>
    </body></html>`
}

function construirCorreoInvitacionEncuesta({
  nombre,
  curso,
  folio,
  fechas,
  horario,
  instructor,
  urlPortal,
}: {
  nombre: string
  curso: string
  folio?: string
  fechas?: string
  horario?: string
  instructor?: string
  urlPortal?: string
}) {
  const portal = escapeHtml((urlPortal || 'https://act-doc-itd.vercel.app').trim())
  const nombreSeguro = escapeHtml(nombre || 'Docente')
  const cursoSeguro = escapeHtml(curso || 'Curso de Actualización Docente')
  const folioSeguro = escapeHtml(folio || '')
  const fechasSeguro = escapeHtml(fechas || '')
  const horarioSeguro = escapeHtml(horario || '')
  const instructorSeguro = escapeHtml(instructor || '')

  const detallesHtml = [
    folioSeguro
      ? `<tr><td style="padding:3px 0;color:#475569;font-size:13px;"><strong>Folio:</strong> <span style="font-family:monospace;background:#e0f2fe;color:#0369a1;padding:2px 6px;border-radius:4px;font-weight:bold;">${folioSeguro}</span></td></tr>`
      : '',
    fechasSeguro
      ? `<tr><td style="padding:3px 0;color:#475569;font-size:13px;"><strong>Fechas:</strong> ${fechasSeguro}</td></tr>`
      : '',
    horarioSeguro
      ? `<tr><td style="padding:3px 0;color:#475569;font-size:13px;"><strong>Horario:</strong> ${horarioSeguro}</td></tr>`
      : '',
    instructorSeguro
      ? `<tr><td style="padding:3px 0;color:#475569;font-size:13px;"><strong>Instructor(a):</strong> ${instructorSeguro}</td></tr>`
      : '',
  ]
    .filter(Boolean)
    .join('')

  return `<!DOCTYPE html>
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
              Estimado(a) <strong>${nombreSeguro}</strong>,
            </p>
            <p style="margin-top:0;margin-bottom:18px;color:#374151;">
              Agradecemos tu participación en la jornada de capacitación docente. Nos encontramos en el cierre de tu curso y te invitamos amablemente a responder la <strong>Encuesta de Opinión (ITD-AD-FO-09)</strong>:
            </p>

            <div style="background-color:#f8fafc;border:1px solid #cbd5e1;border-left:4px solid #1B396A;border-radius:8px;padding:16px 18px;margin-bottom:20px;">
              <h2 style="color:#1B396A;margin:0 0 8px 0;font-size:15px;text-transform:uppercase;line-height:1.4;">
                ${cursoSeguro}
              </h2>
              ${detallesHtml ? `<table width="100%" border="0" cellspacing="0" cellpadding="0">${detallesHtml}</table>` : ''}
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
              <a href="${portal}" style="display:inline-block;background-color:#1B396A;color:#ffffff;text-decoration:none;font-weight:bold;font-size:15px;padding:13px 26px;border-radius:8px;box-shadow:0 4px 10px rgba(27,57,106,0.2);">
                Responder Encuesta de Opinión →
              </a>
            </div>

            <p style="font-size:12px;color:#64748b;text-align:center;margin:0;">
              Ingresa al portal con tu correo institucional <strong>@itdurango.edu.mx</strong> en la sección <strong>Descarga de Constancias</strong>.<br>
              Si el botón no abre, copia y pega este enlace:<br>
              <a href="${portal}" style="color:#1B396A;word-break:break-all;">${portal}</a>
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
</html>`
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const body = await req.json()
    const { tipo } = body

    // -------------------------------------------------------------------------
    // CASO 1: ENVÍO DE INFORME EJECUTIVO DEPARTAMENTAL (CON PDF ADJUNTO)
    // -------------------------------------------------------------------------
    if (tipo === 'informe_ejecutivo') {
      const { emails, asunto, mensaje, html, adjuntoBase64, nombreArchivo } = body
      const listaDestinatarios = (Array.isArray(emails) ? emails : [body.email])
        .map((e: unknown) => String(e || '').trim())
        .filter((e: string) => esEmailValido(e))

      if (listaDestinatarios.length === 0) {
        throw new Error('Faltan correos destinatarios válidos.')
      }

      const asuntoCorreo = String(
        asunto || 'Informe Ejecutivo de Actualización Docente ITD'
      ).trim()
      const archivoSeguro = escapeHtml(nombreArchivo || 'Informe_Ejecutivo.pdf')
      const mensajeSeguro = escapeHtml(mensaje || '')
      const htmlCorreo =
        html ||
        `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${escapeHtml(asuntoCorreo)}</title>
</head>
<body style="margin:0;padding:0;background-color:#f4f4f4;font-family:Arial,Helvetica,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f4f4f4;padding:20px 0;">
    <tr>
      <td align="center">
        <table width="700" cellpadding="0" cellspacing="0" border="0" style="background:#ffffff;border-radius:8px;overflow:hidden;box-shadow:0 4px 6px rgba(0,0,0,0.08);max-width:95%;">
          <tr>
            <td style="background:#7A003C;padding:25px;text-align:center;">
              <h1 style="margin:0;color:#ffffff;font-size:24px;font-weight:bold;">
                Informe Ejecutivo de Satisfacción y Desempeño Docente
              </h1>
              <p style="margin:8px 0 0 0;color:#f5f5f5;font-size:14px;">
                Coordinación de Actualización Docente
              </p>
            </td>
          </tr>
          <tr>
            <td style="padding:35px;color:#333333;font-size:15px;line-height:1.7;">
              <div style="white-space:pre-wrap;">${mensajeSeguro}</div>
              <div style="margin-top:24px;padding:14px;background-color:#f8fafc;border-left:4px solid #005A9C;border-radius:6px;font-size:13px;color:#475569;">
                <p style="margin:0;font-weight:bold;color:#005A9C;">📎 Archivo PDF Adjunto Oficial:</p>
                <p style="margin:4px 0 0;color:#64748b;">${archivoSeguro} (Incluye resumen ejecutivo, gráficas de ubicación departamental y evolución acumulada multianual 2022-2026).</p>
              </div>
              <br>
              <p style="margin-bottom:0;">
                <strong>Atentamente,</strong><br>
                Alejandro Calderón Rentería<br>
                Coordinación de Actualización Docente<br>
                Instituto Tecnológico de Durango
              </p>
            </td>
          </tr>
          <tr>
            <td style="background:#eeeeee;padding:15px;text-align:center;font-size:12px;color:#666666;">
              Instituto Tecnológico de Durango · Desarrollo Académico<br>
              Coordinación de Actualización Docente
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`

      const attachments: AdjuntoCorreo[] = adjuntoBase64
        ? [
            {
              content: String(adjuntoBase64),
              filename: String(nombreArchivo || 'Informe_Ejecutivo.pdf'),
              type: 'application/pdf',
              disposition: 'attachment',
            },
          ]
        : []

      const provider = await despacharCorreo({
        to: FROM_EMAIL,
        bcc: listaDestinatarios,
        subject: asuntoCorreo,
        html: htmlCorreo,
        attachments,
      })

      return new Response(
        JSON.stringify({ success: true, count: listaDestinatarios.length, provider }),
        {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        }
      )
    }

    // -------------------------------------------------------------------------
    // CASO 1B: RECORDATORIO DE DOCUMENTACIÓN PENDIENTE EN PREREGISTRO
    // -------------------------------------------------------------------------
    if (tipo === 'recordatorio_preregistro') {
      const { email, nombre, curso, asunto, html, mensaje } = body
      const emailLimpio = String(email || '').trim()
      if (!esEmailValido(emailLimpio)) {
        throw new Error('Falta un correo destinatario válido para el recordatorio.')
      }

      const asuntoCorreo = String(
        asunto || `Recordatorio: Documentación pendiente de tu preregistro "${curso || 'Curso'}" - ITD`
      ).trim()
      const htmlCorreo =
        html ||
        `<div style="font-family:Arial,sans-serif;padding:20px;"><p>Hola <strong>${escapeHtml(
          nombre || 'Docente'
        )}</strong>,</p><pre style="white-space:pre-wrap;font-family:inherit;">${escapeHtml(
          mensaje || ''
        )}</pre></div>`

      const provider = await despacharCorreo({
        to: emailLimpio,
        subject: asuntoCorreo,
        html: htmlCorreo,
      })

      return new Response(
        JSON.stringify({
          success: true,
          tipo: 'recordatorio_preregistro',
          enviado_a: emailLimpio,
          curso: curso || '',
          asunto: asuntoCorreo,
          provider,
        }),
        {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        }
      )
    }

    // -------------------------------------------------------------------------
    // CASO 1C: INVITACIÓN PROFESIONAL A ENCUESTA DE OPINIÓN (ITD-AD-FO-09)
    // -------------------------------------------------------------------------
    if (tipo === 'invitacion_encuesta') {
      const { email, nombre, curso, folio, fechas, horario, instructor, urlPortal, asunto, html } = body
      const emailLimpio = String(email || '').trim()
      if (!esEmailValido(emailLimpio)) {
        throw new Error('Falta un correo destinatario válido para enviar la invitación.')
      }

      const cursoNombre = String(curso || 'Curso de Actualización Docente').trim()
      const asuntoCorreo = String(
        asunto || `Encuesta de Opinión · ${cursoNombre} - Actualización Docente ITD`
      ).trim()

      const htmlCorreo =
        html ||
        construirCorreoInvitacionEncuesta({
          nombre: String(nombre || 'Docente'),
          curso: cursoNombre,
          folio: folio ? String(folio) : '',
          fechas: fechas ? String(fechas) : '',
          horario: horario ? String(horario) : '',
          instructor: instructor ? String(instructor) : '',
          urlPortal: urlPortal ? String(urlPortal) : '',
        })

      const provider = await despacharCorreo({
        to: emailLimpio,
        subject: asuntoCorreo,
        html: htmlCorreo,
      })

      return new Response(
        JSON.stringify({
          success: true,
          tipo: 'invitacion_encuesta',
          enviado_a: emailLimpio,
          curso: cursoNombre,
          asunto: asuntoCorreo,
          provider,
        }),
        {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        }
      )
    }

    // -------------------------------------------------------------------------
    // CASO 2: CONFIRMACIÓN O CANCELACIÓN DE INSCRIPCIÓN A CURSOS
    // -------------------------------------------------------------------------
    const { email, nombre, cursos } = body
    const emailLimpio = String(email || '').trim()

    if (!esEmailValido(emailLimpio) || !nombre || !Array.isArray(cursos) || cursos.length === 0) {
      throw new Error('Faltan datos (email, nombre o cursos).')
    }

    const asunto =
      tipo === 'cancelacion'
        ? 'Confirmación de Cancelación - Actualización Docente ITD'
        : 'Confirmación de Inscripción - Actualización Docente ITD'

    const html = construirCorreo({ tipo, nombre: String(nombre), cursos })

    const provider = await despacharCorreo({
      to: emailLimpio,
      subject: asunto,
      html,
    })

    return new Response(JSON.stringify({ success: true, provider }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  } catch (err) {
    return new Response(
      JSON.stringify({ success: false, message: err instanceof Error ? err.message : String(err) }),
      {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    )
  }
})
