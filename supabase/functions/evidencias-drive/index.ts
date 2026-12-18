// Supabase Edge Function: evidencias-drive
// Respaldo para despliegues estáticos (ej. GitHub Pages) cuando no existe /api/evidencias.
// Lee EVIDENCIAS_SCRIPT_URL y EVIDENCIAS_SCRIPT_TOKEN desde Supabase Edge Function Secrets.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

const ALLOWED_ACTIONS = new Set(['list', 'upload', 'download', 'delete'])
const ALLOWED_MIME_TYPES = new Set(['application/pdf', 'image/jpeg', 'image/jpg', 'image/png'])
const ALLOWED_EXTS = ['.pdf', '.jpg', '.jpeg', '.png']
const MAX_DECODED_BYTES = 5 * 1024 * 1024
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const supabaseAdmin = createClient(
  Deno.env.get('SUPABASE_URL') || '',
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || ''
)

function validarUrlAppsScript(rawUrl: string): string {
  const parsed = new URL(rawUrl.trim())
  if (parsed.protocol !== 'https:') {
    throw new Error('EVIDENCIAS_SCRIPT_URL debe usar protocolo HTTPS.')
  }
  const hostsPermitidos = ['script.google.com', 'script.googleusercontent.com']
  if (!hostsPermitidos.includes(parsed.hostname.toLowerCase())) {
    throw new Error('EVIDENCIAS_SCRIPT_URL debe apuntar a script.google.com.')
  }
  if (!/^\/(?:a\/[^/]+\/)?macros\//.test(parsed.pathname)) {
    throw new Error('EVIDENCIAS_SCRIPT_URL debe apuntar a /macros/...')
  }
  return parsed.toString()
}

function sanitizarNombreCarpeta(raw: unknown): string {
  const limpio = String(raw || '')
    .replace(/[\r\n\0/\\:*?"<>|]/g, '-')
    .replace(/\.\.+/g, '.')
    .trim()
  if (!limpio || limpio.length > 100) throw new Error('Nombre de carpeta inválido.')
  return limpio
}

function sanitizarPrefijoFolio(raw: unknown): string {
  const limpio = String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '_')
  if (!limpio || limpio.length > 64) throw new Error('Prefijo de folio inválido.')
  return limpio
}

function sanitizarNombreArchivo(rawName: unknown, folioPrefix: string): string {
  const limpio = String(rawName || '')
    .trim()
    .replace(/[\r\n\0<>:"/\\|?*]+/g, '_')
    .replace(/\s+/g, '_')
    .replace(/\.\.+/g, '.')
  if (!limpio || limpio.length > 180) throw new Error('Nombre de archivo inválido.')
  const lower = limpio.toLowerCase()
  if (!ALLOWED_EXTS.some((ext) => lower.endsWith(ext))) {
    throw new Error('Solo se permiten archivos PDF, JPG o PNG.')
  }
  const upperPrefix = folioPrefix.toUpperCase()
  const upperName = limpio.toUpperCase()
  if (upperName.startsWith(`${upperPrefix}_`) || upperName.startsWith(`${upperPrefix}-`)) {
    return limpio
  }
  return `${folioPrefix}_${limpio}`
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })

  try {
    const authHeader = req.headers.get('Authorization') || ''
    const jwt = authHeader.replace(/^Bearer\s+/i, '').trim()
    if (!jwt) {
      return new Response(JSON.stringify({ success: false, message: 'Sesión no autenticada.' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const { data: userData, error: userErr } = await supabaseAdmin.auth.getUser(jwt)
    const userEmail = (userData?.user?.email || '').trim().toLowerCase()
    if (userErr || !userEmail) {
      return new Response(JSON.stringify({ success: false, message: 'Sesión expirada o inválida.' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const body = await req.json()
    const action = String(body?.action || '').trim()
    const preregistroId = String(body?.preregistroId || '').trim()
    if (!ALLOWED_ACTIONS.has(action) || !UUID_REGEX.test(preregistroId)) {
      return new Response(JSON.stringify({ success: false, message: 'Parámetros inválidos.' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const { data: adminRow } = await supabaseAdmin
      .from('administradores')
      .select('email')
      .ilike('email', userEmail)
      .maybeSingle()

    const { data: prereg } = await supabaseAdmin
      .from('preregistro_cursos')
      .select('id, docente_id, folio_asignado, oficio_no')
      .eq('id', preregistroId)
      .maybeSingle()

    if (!prereg) {
      return new Response(JSON.stringify({ success: false, message: 'Preregistro no encontrado.' }), {
        status: 404,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    let esPropietario = false
    if (!adminRow && prereg.docente_id) {
      const { data: doc } = await supabaseAdmin
        .from('docentes')
        .select('email')
        .eq('id', prereg.docente_id)
        .maybeSingle()
      esPropietario = (doc?.email || '').trim().toLowerCase() === userEmail
    }

    if (!adminRow && !esPropietario) {
      return new Response(JSON.stringify({ success: false, message: 'No autorizado.' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const scriptUrlRaw = (Deno.env.get('EVIDENCIAS_SCRIPT_URL') || '').trim()
    const scriptToken = (Deno.env.get('EVIDENCIAS_SCRIPT_TOKEN') || '').trim()
    if (!scriptUrlRaw || !scriptToken) {
      return new Response(
        JSON.stringify({
          success: false,
          code: 'DRIVE_RELAY_NOT_CONFIGURED',
          message: 'Falta configurar EVIDENCIAS_SCRIPT_URL y EVIDENCIAS_SCRIPT_TOKEN en Supabase Secrets.',
        }),
        { status: 503, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    const scriptUrl = validarUrlAppsScript(scriptUrlRaw)
    const folioPrefix = sanitizarPrefijoFolio(
      body.folioPrefix ||
        prereg.folio_asignado ||
        (prereg.oficio_no ? `OFICIO-${String(prereg.oficio_no).split('/')[0].trim()}` : '') ||
        `CURSO-${preregistroId.slice(0, 8)}`
    )

    const payload: Record<string, unknown> = { token: scriptToken, action, folioPrefix }
    if (action === 'list') {
      payload.folderName = sanitizarNombreCarpeta(body.folderName)
    } else if (action === 'upload') {
      const mimeType = String(body.mimeType || '').trim().toLowerCase()
      if (!ALLOWED_MIME_TYPES.has(mimeType)) {
        throw new Error('Tipo de archivo no permitido. Solo PDF, JPG o PNG.')
      }
      const rawBase64 = String(body.fileBase64 || '').replace(/^data:[^;]+;base64,/, '').trim()
      if (!rawBase64 || Math.floor((rawBase64.length * 3) / 4) > MAX_DECODED_BYTES) {
        throw new Error('Archivo vacío o demasiado grande (máximo 5 MB).')
      }
      payload.folderName = sanitizarNombreCarpeta(body.folderName)
      payload.fileName = sanitizarNombreArchivo(body.fileName, folioPrefix)
      payload.mimeType = mimeType === 'image/jpg' ? 'image/jpeg' : mimeType
      payload.fileBase64 = rawBase64
      payload.overwriteExisting = Boolean(body.overwriteExisting)
    } else {
      const fileId = String(body.fileId || '').trim()
      if (!/^[a-zA-Z0-9_-]{10,120}$/.test(fileId)) throw new Error('ID de archivo inválido.')
      payload.fileId = fileId
    }

    const upstream = await fetch(scriptUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      redirect: 'follow',
      body: JSON.stringify(payload),
    })

    const text = (await upstream.text()).trim()
    const parsed = JSON.parse(text)
    return new Response(JSON.stringify(parsed), {
      status: parsed?.success || parsed?.conflict ? 200 : 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  } catch (err) {
    return new Response(
      JSON.stringify({ success: false, message: err instanceof Error ? err.message : String(err) }),
      { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  }
})
