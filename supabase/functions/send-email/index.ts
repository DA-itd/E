// Supabase Edge Function: send-email
// Envía correos de confirmación o cancelación de inscripción, con el mismo
// estilo visual que usaba el sistema anterior (Apps Script + MailApp).
//
// Usa SendGrid con "Single Sender Verification" (se verifica una sola
// dirección de correo dando clic a un enlace -- no requiere acceso al DNS
// del dominio, a diferencia de Resend).
//
// Requiere una variable de entorno (secret) SENDGRID_API_KEY configurada en
// Supabase -> Project Settings -> Edge Functions -> Secrets.
// Regístrate gratis en https://sendgrid.com y verifica tu remitente en
// Settings -> Sender Authentication -> Single Sender Verification.

const SENDGRID_API_KEY = Deno.env.get('SENDGRID_API_KEY')
const FROM_EMAIL = Deno.env.get('FROM_EMAIL') || 'coord_actualizaciondocente@itdurango.edu.mx'
const FROM_NAME = 'Actualización Docente ITD (no responder este correo)'
const LOGO_URL = 'https://raw.githubusercontent.com/DA-itd/web/main/logo_itdurango.png'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

function tarjetaCurso(curso, esCancelacion) {
  if (esCancelacion) {
    return `
      <div style="background-color:#fef2f2;border:1px solid #fecaca;border-radius:8px;padding:16px;margin-bottom:12px;">
        <h3 style="color:#991b1b;margin-top:0;margin-bottom:8px;font-size:16px;text-transform:uppercase;">${curso.nombre}</h3>
        <div style="margin-bottom:8px;">
          <span style="font-weight:bold;color:#7f1d1d;">Folio Cancelado:</span>
          <span style="background-color:#fee2e2;color:#991b1b;padding:4px 8px;border-radius:4px;font-family:monospace;text-decoration:line-through;border:1px solid #fca5a5;">${curso.folio_personal || ''}</span>
        </div>
        <div style="font-size:12px;font-weight:bold;color:#dc2626;display:inline-block;padding:4px 8px;border-radius:12px;border:1px solid #fecaca;">
          BAJA PROCESADA
        </div>
      </div>`
  }
  return `
    <div style="background-color:#f0f9ff;border:1px solid #bae6fd;border-radius:8px;padding:16px;margin-bottom:12px;font-family:'Segoe UI',sans-serif;">
      <h3 style="color:#0369a1;margin-top:0;margin-bottom:8px;font-size:16px;text-transform:uppercase;">${curso.nombre}</h3>
      <div style="margin-bottom:8px;">
        <span style="font-weight:bold;color:#0c4a6e;">Folio de Registro:</span>
        <span style="background-color:#e0f2fe;color:#0284c7;padding:4px 8px;border-radius:4px;font-family:monospace;font-weight:bold;font-size:14px;border:1px solid #7dd3fc;">${curso.folio_personal || ''}</span>
      </div>
      <div style="font-size:13px;color:#4b5563;">
        <p style="margin:2px 0;">Fechas: ${curso.fechas}</p>
        <p style="margin:2px 0;">Horario: ${curso.horario}</p>
        <p style="margin:2px 0;">Lugar: ${curso.lugar}</p>
      </div>
    </div>`
}

function construirCorreo({ tipo, nombre, cursos }) {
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
            <p style="font-size:16px;color:#1f2937;margin-bottom:20px;">Hola <strong>${nombre}</strong>,</p>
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

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    if (!SENDGRID_API_KEY) {
      throw new Error('Falta configurar el secret SENDGRID_API_KEY en Supabase.')
    }

    const body = await req.json()
    const { tipo } = body

    // -------------------------------------------------------------------------
    // CASO 1: ENVÍO DE INFORME EJECUTIVO DEPARTAMENTAL (CON PDF ADJUNTO)
    // -------------------------------------------------------------------------
    if (tipo === 'informe_ejecutivo') {
      const { emails, asunto, mensaje, html, adjuntoBase64, nombreArchivo } = body
      const listaDestinatarios = Array.isArray(emails) ? emails : [body.email].filter(Boolean)

      if (listaDestinatarios.length === 0) {
        throw new Error('Faltan correos destinatarios.')
      }

      const asuntoCorreo = asunto || 'Informe Ejecutivo de Actualización Docente ITD'
      const htmlCorreo = html || `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${asuntoCorreo}</title>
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
              <div style="white-space:pre-wrap;">${mensaje || ''}</div>
              <div style="margin-top:24px;padding:14px;background-color:#f8fafc;border-left:4px solid #005A9C;border-radius:6px;font-size:13px;color:#475569;">
                <p style="margin:0;font-weight:bold;color:#005A9C;">📎 Archivo PDF Adjunto Oficial:</p>
                <p style="margin:4px 0 0;color:#64748b;">${nombreArchivo || 'Informe_Ejecutivo.pdf'} (Incluye resumen ejecutivo, gráficas de ubicación departamental y evolución acumulada multianual 2022-2026).</p>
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

      const attachments = adjuntoBase64
        ? [
            {
              content: adjuntoBase64,
              filename: nombreArchivo || 'Informe_Ejecutivo.pdf',
              type: 'application/pdf',
              disposition: 'attachment',
            },
          ]
        : []

      const sendGridPayload = {
        personalizations: [
          {
            to: [{ email: FROM_EMAIL, name: FROM_NAME }],
            bcc: listaDestinatarios.map((e: string) => ({ email: e.trim() })),
          },
        ],
        from: { email: FROM_EMAIL, name: FROM_NAME },
        subject: asuntoCorreo,
        content: [{ type: 'text/html', value: htmlCorreo }],
        attachments,
      }

      const resp = await fetch('https://api.sendgrid.com/v3/mail/send', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${SENDGRID_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(sendGridPayload),
      })

      if (!resp.ok) {
        let mensajeErr = `Error al enviar correo con SendGrid (${resp.status})`
        try {
          const errData = await resp.json()
          if (errData?.errors?.length) mensajeErr = errData.errors.map((e: any) => e.message).join('; ')
        } catch {}
        throw new Error(mensajeErr)
      }

      return new Response(JSON.stringify({ success: true, count: listaDestinatarios.length }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    // -------------------------------------------------------------------------
    // CASO 1B: RECORDATORIO DE DOCUMENTACIÓN PENDIENTE EN PREREGISTRO
    // -------------------------------------------------------------------------
    if (tipo === 'recordatorio_preregistro') {
      const { email, nombre, curso, asunto, html, mensaje } = body
      if (!email) {
        throw new Error('Falta el correo destinatario para el recordatorio.')
      }
      const asuntoCorreo =
        asunto || `Recordatorio: Documentación pendiente de tu preregistro "${curso || 'Curso'}" - ITD`
      const htmlCorreo =
        html ||
        `<div style="font-family:Arial,sans-serif;padding:20px;"><p>Hola <strong>${nombre || 'Docente'}</strong>,</p><pre style="white-space:pre-wrap;font-family:inherit;">${mensaje || ''}</pre></div>`

      const resp = await fetch('https://api.sendgrid.com/v3/mail/send', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${SENDGRID_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          personalizations: [{ to: [{ email: String(email).trim() }] }],
          from: { email: FROM_EMAIL, name: FROM_NAME },
          subject: asuntoCorreo,
          content: [{ type: 'text/html', value: htmlCorreo }],
        }),
      })

      if (!resp.ok) {
        let mensajeErr = `Error al enviar recordatorio con SendGrid (${resp.status})`
        try {
          const errData = await resp.json()
          if (errData?.errors?.length) mensajeErr = errData.errors.map((e: any) => e.message).join('; ')
        } catch {}
        throw new Error(mensajeErr)
      }

      return new Response(
        JSON.stringify({
          success: true,
          tipo: 'recordatorio_preregistro',
          enviado_a: String(email).trim(),
          curso: curso || '',
          asunto: asuntoCorreo,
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

    if (!email || !nombre || !Array.isArray(cursos) || cursos.length === 0) {
      throw new Error('Faltan datos (email, nombre o cursos).')
    }

    const asunto =
      tipo === 'cancelacion'
        ? 'Confirmación de Cancelación - Actualización Docente ITD'
        : 'Confirmación de Inscripción - Actualización Docente ITD'

    const html = construirCorreo({ tipo, nombre, cursos })

    const resp = await fetch('https://api.sendgrid.com/v3/mail/send', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${SENDGRID_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        personalizations: [{ to: [{ email }] }],
        from: { email: FROM_EMAIL, name: FROM_NAME },
        subject: asunto,
        content: [{ type: 'text/html', value: html }],
      }),
    })

    if (!resp.ok) {
      // SendGrid regresa un cuerpo JSON con errores cuando algo falla.
      let mensaje = `Error al enviar el correo con SendGrid (status ${resp.status}).`
      try {
        const data = await resp.json()
        if (data?.errors?.length) mensaje = data.errors.map((e) => e.message).join('; ')
      } catch {
        // el cuerpo no era JSON, se deja el mensaje genérico
      }
      throw new Error(mensaje)
    }

    // SendGrid responde 202 Accepted sin cuerpo cuando todo sale bien.
    return new Response(JSON.stringify({ success: true }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  } catch (err) {
    return new Response(JSON.stringify({ success: false, message: err.message }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  }
})
