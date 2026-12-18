// src/lib/evidenciasDriveServer.js
// Controlador compartido entre Express (server.ts) y Vercel Serverless (/api/evidencias.js).
// Protege credenciales de Drive en el servidor y verifica sesión + pertenencia en Supabase.

const DEFAULT_SUPABASE_URL = 'https://htkiilwlnglqvcfzekwg.supabase.co';
const DEFAULT_SUPABASE_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imh0a2lpbHdsbmdscXZjZnpla3dnIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODM3OTE5MzYsImV4cCI6MjA5OTM2NzkzNn0.vJslFfPV1YwBWXLc9IXFbLAY4hGZQeKk4AVToBEzQQ8';

const ALLOWED_ACTIONS = new Set(['list', 'upload', 'download', 'delete']);
const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/jpg',
  'image/png',
]);
const ALLOWED_EXTS = ['.pdf', '.jpg', '.jpeg', '.png'];
const MAX_DECODED_BYTES = 4 * 1024 * 1024; // 4 MB (cabe en el límite de 4.5 MB de Vercel)
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function getSupabaseConfig() {
  return {
    url: (process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || DEFAULT_SUPABASE_URL).replace(/\/$/, ''),
    anonKey:
      process.env.VITE_SUPABASE_ANON_KEY ||
      process.env.SUPABASE_ANON_KEY ||
      DEFAULT_SUPABASE_ANON_KEY,
    serviceKey: process.env.SUPABASE_SERVICE_ROLE_KEY || '',
  };
}

function validarUrlAppsScript(rawUrl) {
  let parsed;
  try {
    parsed = new URL(String(rawUrl || '').trim());
  } catch {
    throw new Error('La URL configurada en EVIDENCIAS_SCRIPT_URL no es válida.');
  }
  if (parsed.protocol !== 'https:') {
    throw new Error('EVIDENCIAS_SCRIPT_URL debe usar protocolo HTTPS.');
  }
  const hostsPermitidos = ['script.google.com', 'script.googleusercontent.com'];
  if (!hostsPermitidos.includes(parsed.hostname.toLowerCase())) {
    throw new Error('EVIDENCIAS_SCRIPT_URL debe apuntar a script.google.com.');
  }
  if (!/^\/(?:a\/[^/]+\/)?macros\//.test(parsed.pathname)) {
    throw new Error('EVIDENCIAS_SCRIPT_URL debe ser una URL de Aplicación web (/macros/...).');
  }
  return parsed.toString();
}

function sanitizarNombreCarpeta(raw) {
  const limpio = String(raw || '')
    .replace(/[\r\n\0/\\:*?"<>|]/g, '-')
    .replace(/\.\.+/g, '.')
    .trim();
  if (!limpio || limpio.length > 100) {
    throw new Error('Nombre de carpeta inválido.');
  }
  return limpio;
}

function sanitizarPrefijoFolio(raw) {
  const limpio = String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '_');
  if (!limpio || limpio.length > 64) {
    throw new Error('Prefijo de folio inválido.');
  }
  return limpio;
}

function sanitizarNombreArchivo(rawName, folioPrefix) {
  const limpio = String(rawName || '')
    .trim()
    .replace(/[\r\n\0<>:"/\\|?*]+/g, '_')
    .replace(/\s+/g, '_')
    .replace(/\.\.+/g, '.');

  if (!limpio || limpio.length > 180) {
    throw new Error('Nombre de archivo inválido.');
  }

  const lower = limpio.toLowerCase();
  if (!ALLOWED_EXTS.some((ext) => lower.endsWith(ext))) {
    throw new Error('Solo se permiten archivos PDF, JPG o PNG.');
  }

  const upperPrefix = folioPrefix.toUpperCase();
  const upperName = limpio.toUpperCase();
  if (upperName.startsWith(`${upperPrefix}_`) || upperName.startsWith(`${upperPrefix}-`)) {
    return limpio;
  }
  return `${folioPrefix}_${limpio}`;
}

async function verificarUsuarioSupabase(accessToken, supa) {
  const resp = await fetch(`${supa.url}/auth/v1/user`, {
    headers: {
      apikey: supa.anonKey,
      Authorization: `Bearer ${accessToken}`,
    },
  });
  if (!resp.ok) {
    return null;
  }
  const user = await resp.json();
  if (!user?.email) return null;
  return user;
}

async function consultarRestSupabase(pathAndQuery, accessToken, supa) {
  const authHeader = supa.serviceKey ? `Bearer ${supa.serviceKey}` : `Bearer ${accessToken}`;
  const apiKey = supa.serviceKey || supa.anonKey;
  const resp = await fetch(`${supa.url}/rest/v1/${pathAndQuery}`, {
    headers: {
      apikey: apiKey,
      Authorization: authHeader,
    },
  });
  if (!resp.ok) return null;
  return await resp.json();
}

async function autorizarAccesoPreregistro(user, accessToken, preregistroId, supa) {
  const emailLower = String(user.email || '').trim().toLowerCase();
  if (!emailLower) return { autorizado: false, preregistro: null };

  const adminRows = await consultarRestSupabase(
    `administradores?email=ilike.${encodeURIComponent(emailLower)}&select=email`,
    accessToken,
    supa
  );
  const esAdmin = Array.isArray(adminRows) && adminRows.length > 0;

  const preregRows = await consultarRestSupabase(
    `preregistro_cursos?id=eq.${encodeURIComponent(preregistroId)}&select=id,docente_id,folio_asignado,oficio_no`,
    accessToken,
    supa
  );
  const preregistro = Array.isArray(preregRows) ? preregRows[0] : null;
  if (!preregistro) {
    return { autorizado: false, preregistro: null };
  }

  if (esAdmin) {
    return { autorizado: true, preregistro };
  }

  if (!preregistro.docente_id) {
    return { autorizado: false, preregistro: null };
  }

  const docenteRows = await consultarRestSupabase(
    `docentes?id=eq.${encodeURIComponent(preregistro.docente_id)}&select=id,email`,
    accessToken,
    supa
  );
  const docente = Array.isArray(docenteRows) ? docenteRows[0] : null;
  const esPropietario = docente?.email && docente.email.trim().toLowerCase() === emailLower;

  return { autorizado: Boolean(esPropietario), preregistro };
}

export function esOrigenPermitido(origin, req) {
  if (!origin) return false;
  try {
    const parsedOrigin = new URL(origin);
    const reqHost = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(':')[0].toLowerCase();
    const originHost = parsedOrigin.hostname.toLowerCase();
    if (reqHost && originHost === reqHost) return true;
    if (
      originHost === 'localhost' ||
      originHost === '127.0.0.1' ||
      originHost.endsWith('.vercel.app') ||
      originHost.endsWith('.run.app') ||
      originHost === 'da-itd.github.io'
    ) {
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

export async function procesarSolicitudEvidencias(req, res) {
  const origin = req.headers.origin;
  if (origin && esOrigenPermitido(origin, req)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Access-Control-Allow-Methods', 'POST,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
  }

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ success: false, message: 'Método no permitido.' });
  }

  try {
    const authHeader = String(req.headers.authorization || '');
    if (!authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ success: false, message: 'Sesión no autenticada.' });
    }
    const accessToken = authHeader.slice(7).trim();
    if (!accessToken) {
      return res.status(401).json({ success: false, message: 'Token de sesión ausente.' });
    }

    const supa = getSupabaseConfig();
    const user = await verificarUsuarioSupabase(accessToken, supa);
    if (!user) {
      return res.status(401).json({ success: false, message: 'Tu sesión expiró. Vuelve a iniciar sesión.' });
    }

    const body = req.body || {};
    const action = String(body.action || '').trim();
    if (!ALLOWED_ACTIONS.has(action)) {
      return res.status(400).json({ success: false, message: 'Acción inválida.' });
    }

    const preregistroId = String(body.preregistroId || '').trim();
    if (!UUID_REGEX.test(preregistroId)) {
      return res.status(400).json({ success: false, message: 'Identificador de preregistro inválido.' });
    }

    const { autorizado, preregistro } = await autorizarAccesoPreregistro(
      user,
      accessToken,
      preregistroId,
      supa
    );
    if (!autorizado || !preregistro) {
      return res.status(403).json({
        success: false,
        message: 'No tienes permisos sobre las evidencias de este curso.',
      });
    }

    const scriptUrlRaw = (process.env.EVIDENCIAS_SCRIPT_URL || '').trim();
    const scriptToken = (process.env.EVIDENCIAS_SCRIPT_TOKEN || '').trim();
    if (!scriptUrlRaw || !scriptToken) {
      return res.status(503).json({
        success: false,
        code: 'DRIVE_RELAY_NOT_CONFIGURED',
        message:
          'Falta configurar EVIDENCIAS_SCRIPT_URL y EVIDENCIAS_SCRIPT_TOKEN en las variables del servidor.',
      });
    }

    const scriptUrl = validarUrlAppsScript(scriptUrlRaw);
    const folioPrefix = sanitizarPrefijoFolio(
      body.folioPrefix ||
        preregistro.folio_asignado ||
        (preregistro.oficio_no ? `OFICIO-${String(preregistro.oficio_no).split('/')[0].trim()}` : '') ||
        `CURSO-${preregistroId.slice(0, 8)}`
    );

    const payload = {
      token: scriptToken,
      action,
      folioPrefix,
    };

    if (action === 'list') {
      payload.folderName = sanitizarNombreCarpeta(body.folderName);
    } else if (action === 'upload') {
      const mimeType = String(body.mimeType || '').trim().toLowerCase();
      if (!ALLOWED_MIME_TYPES.has(mimeType)) {
        return res.status(400).json({
          success: false,
          message: 'Tipo de archivo no permitido. Solo PDF, JPG o PNG.',
        });
      }
      const rawBase64 = String(body.fileBase64 || '').replace(/^data:[^;]+;base64,/, '').trim();
      if (!rawBase64) {
        return res.status(400).json({ success: false, message: 'Contenido del archivo vacío.' });
      }
      const approxBytes = Math.floor((rawBase64.length * 3) / 4);
      if (approxBytes > MAX_DECODED_BYTES) {
        return res.status(413).json({
          success: false,
          message: 'El archivo excede el límite de 4 MB para carga directa.',
        });
      }

      payload.folderName = sanitizarNombreCarpeta(body.folderName);
      payload.fileName = sanitizarNombreArchivo(body.fileName, folioPrefix);
      payload.mimeType = mimeType === 'image/jpg' ? 'image/jpeg' : mimeType;
      payload.fileBase64 = rawBase64;
      payload.overwriteExisting = Boolean(body.overwriteExisting);
    } else if (action === 'download' || action === 'delete') {
      const fileId = String(body.fileId || '').trim();
      if (!fileId || !/^[a-zA-Z0-9_-]{10,120}$/.test(fileId)) {
        return res.status(400).json({ success: false, message: 'ID de archivo inválido.' });
      }
      payload.fileId = fileId;
    }

    const upstreamResp = await fetch(scriptUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      redirect: 'follow',
      body: JSON.stringify(payload),
    });

    const rawText = await upstreamResp.text();
    const trimmed = rawText.trim();
    if (
      trimmed.startsWith('<') ||
      trimmed.includes('accounts.google.com') ||
      trimmed.includes('ServiceLogin')
    ) {
      return res.status(502).json({
        success: false,
        message:
          'El servicio de Google Apps Script devolvió una página de acceso. Verifica que esté implementado con "Quién tiene acceso: Cualquier usuario".',
      });
    }

    let parsed;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      return res.status(502).json({
        success: false,
        message: `Respuesta inválida del servicio de Drive (HTTP ${upstreamResp.status}).`,
      });
    }

    if (!parsed?.success && !parsed?.conflict) {
      return res.status(400).json({
        success: false,
        message: parsed?.message || 'Error al procesar evidencias en Google Drive.',
      });
    }

    return res.status(200).json(parsed);
  } catch (err) {
    console.error('Error en /api/evidencias:', err);
    return res.status(500).json({
      success: false,
      message: err?.message || 'Error interno al gestionar evidencias.',
    });
  }
}
