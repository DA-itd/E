// src/lib/driveEvidencias.ts
import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import { esPeriodoExtemporaneo, normalizarSemanaPeriodo } from './preregistroCursoMatch';

export const SCOPES = ['https://www.googleapis.com/auth/drive'];

export const EVIDENCIAS_ROOT_FOLDER_ID = '1JGnHSKsHyx1OZ5LRDIkU05ElkRVyH2-u';
export const EVIDENCIAS_ROOT_FOLDER_URL =
  'https://drive.google.com/drive/folders/1JGnHSKsHyx1OZ5LRDIkU05ElkRVyH2-u?usp=sharing';

const MESES_NOMBRE: Record<number, string> = {
  1: 'Enero',
  2: 'Febrero',
  3: 'Marzo',
  4: 'Abril',
  5: 'Mayo',
  6: 'Junio',
  7: 'Julio',
  8: 'Agosto',
  9: 'Septiembre',
  10: 'Octubre',
  11: 'Noviembre',
  12: 'Diciembre',
};

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
const auth = getAuth(app);

const provider = new GoogleAuthProvider();
SCOPES.forEach((scope) => provider.addScope(scope));
provider.setCustomParameters({ prompt: 'select_account' });

// Token almacenado únicamente en memoria (nunca en localStorage ni sessionStorage)
let isSigningIn = false;
let cachedAccessToken: string | null = null;
let currentUser: User | null = null;
let authChecked = false;

export interface DriveAuthState {
  isCheckingAuth: boolean;
  needsAuth: boolean;
  user: User | null;
  accessToken: string | null;
}

type AuthListener = (state: DriveAuthState) => void;
const listeners = new Set<AuthListener>();

function getSnapshot(): DriveAuthState {
  const tieneSesionValida = Boolean(currentUser && cachedAccessToken);
  return {
    isCheckingAuth: !authChecked,
    needsAuth: !tieneSesionValida,
    user: currentUser,
    accessToken: cachedAccessToken,
  };
}

function notifyListeners() {
  const snap = getSnapshot();
  listeners.forEach((cb) => {
    try {
      cb(snap);
    } catch {}
  });
}

onAuthStateChanged(auth, (user) => {
  authChecked = true;
  currentUser = user;
  if (!user) {
    cachedAccessToken = null;
  } else if (!cachedAccessToken && !isSigningIn) {
    cachedAccessToken = null;
  }
  notifyListeners();
});

export function subscribeDriveAuth(listener: AuthListener): () => void {
  listeners.add(listener);
  listener(getSnapshot());
  return () => {
    listeners.delete(listener);
  };
}

export function getAccessToken(): string | null {
  return cachedAccessToken;
}

export function invalidateDriveToken(): void {
  cachedAccessToken = null;
  notifyListeners();
}

export async function googleDriveSignIn(): Promise<{ user: User; accessToken: string }> {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('No se obtuvo el token de acceso de Google Drive.');
    }
    currentUser = result.user;
    cachedAccessToken = credential.accessToken;
    authChecked = true;
    notifyListeners();
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
}

export async function googleDriveSignOut(): Promise<void> {
  await signOut(auth);
  currentUser = null;
  cachedAccessToken = null;
  notifyListeners();
}

function escaparQueryDrive(str: string): string {
  return String(str || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

export function resolverPrefijoFolio(item: any, cursoAsociado?: any): string {
  const folio = String(item?.folio_asignado || cursoAsociado?.folio || '').trim().toUpperCase();
  if (folio) {
    return folio.replace(/[^A-Z0-9_-]/g, '_');
  }
  const oficio = String(item?.oficio_no || '').split('/')[0].trim();
  if (oficio) {
    return `OFICIO-${oficio.replace(/[^A-Z0-9_-]/gi, '')}`;
  }
  return `CURSO-${String(item?.id || 'SIN_FOLIO').slice(0, 8).toUpperCase()}`;
}

export function resolverNombreCarpetaPeriodo(
  item: any,
  cursoAsociado?: any,
  convocatoria?: any
): string {
  const folioStr = String(item?.folio_asignado || cursoAsociado?.folio || '').trim();
  const matchAnioFolio = folioStr.match(/(\d{4})$/);
  const fechaIni = String(item?.fecha_inicio || cursoAsociado?.fecha_inicio || '').slice(0, 10);

  let anio = matchAnioFolio ? Number(matchAnioFolio[1]) : 0;
  if (!anio && /^\d{4}/.test(fechaIni)) anio = Number(fechaIni.slice(0, 4));
  if (!anio && convocatoria?.anio) anio = Number(convocatoria.anio);
  if (!anio) anio = new Date().getFullYear();

  const periodoNorm = normalizarSemanaPeriodo(item?.periodo || cursoAsociado?.semana || '');

  if (esPeriodoExtemporaneo(periodoNorm) || esPeriodoExtemporaneo(item?.periodo)) {
    return `${anio} - Extemporáneo`;
  }

  let mesEtiqueta = '';
  if (convocatoria?.mes && MESES_NOMBRE[Number(convocatoria.mes)]) {
    mesEtiqueta = MESES_NOMBRE[Number(convocatoria.mes)];
  } else if (convocatoria?.nombre) {
    const nUpper = String(convocatoria.nombre).toUpperCase();
    if (nUpper.includes('ENERO')) mesEtiqueta = 'Enero';
    else if (nUpper.includes('AGOSTO')) mesEtiqueta = 'Agosto';
  }

  if (periodoNorm === 'PERIODO_1') {
    return mesEtiqueta ? `${anio} ${mesEtiqueta} - Periodo 1` : `${anio} - Periodo 1`;
  }
  if (periodoNorm === 'PERIODO_2') {
    return mesEtiqueta ? `${anio} ${mesEtiqueta} - Periodo 2` : `${anio} - Periodo 2`;
  }

  const limpio = String(item?.periodo || cursoAsociado?.semana || 'General')
    .replace(/[/\\:*?"<>|]/g, '-')
    .trim();
  return `${anio} - ${limpio}`;
}

export function construirNombreArchivoEvidencia(folioPrefijo: string, nombreOriginal: string): string {
  const limpio = String(nombreOriginal || 'evidencia')
    .trim()
    .replace(/[\r\n<>:"/\\|?*]+/g, '_')
    .replace(/\s+/g, '_');

  const upperFolio = folioPrefijo.toUpperCase();
  const upperNombre = limpio.toUpperCase();
  if (upperNombre.startsWith(`${upperFolio}_`) || upperNombre.startsWith(`${upperFolio}-`)) {
    return limpio;
  }
  return `${folioPrefijo}_${limpio}`;
}

const MIME_PERMITIDOS = new Set(['application/pdf', 'image/jpeg', 'image/jpg', 'image/png']);
const EXT_PERMITIDAS = ['.pdf', '.jpg', '.jpeg', '.png'];
const MAX_EVIDENCIA_BYTES = 25 * 1024 * 1024; // 25 MB por archivo en Drive

export function validarArchivoEvidencia(file: File | null | undefined): string | null {
  if (!file) return 'No se seleccionó ningún archivo.';
  const nombreLower = String(file.name || '').toLowerCase();
  const tipoValido =
    MIME_PERMITIDOS.has(String(file.type || '').toLowerCase()) ||
    EXT_PERMITIDAS.some((ext) => nombreLower.endsWith(ext));

  if (!tipoValido) {
    return `El archivo "${file.name}" no es válido. Solo se permiten PDF, JPG o PNG.`;
  }
  if (file.size > MAX_EVIDENCIA_BYTES) {
    return `El archivo "${file.name}" excede el máximo de 25 MB.`;
  }
  return null;
}

export class DriveApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function manejarErrorDrive(res: Response): Promise<never> {
  let detalle = '';
  try {
    const json = await res.json();
    detalle = json?.error?.message || '';
  } catch {}

  if (res.status === 401) {
    invalidateDriveToken();
    throw new DriveApiError(
      'Tu sesión de Google Drive expiró. Conecta de nuevo con Google Drive.',
      401
    );
  }
  if (res.status === 403 || res.status === 404) {
    throw new DriveApiError(
      'Sin permisos o acceso a la carpeta EVIDENCIAS en Google Drive. Verifica que tu cuenta tenga acceso de Editor en la carpeta compartida.',
      res.status
    );
  }
  throw new DriveApiError(detalle || `Error de Google Drive (${res.status}).`, res.status);
}

export interface DriveArchivoItem {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  webViewLink?: string;
  createdTime?: string;
}

export interface DriveCarpetaInfo {
  id: string;
  name: string;
  webViewLink?: string;
}

export async function buscarSubcarpetaPorNombre(
  accessToken: string,
  nombreCarpeta: string
): Promise<DriveCarpetaInfo | null> {
  const q = `name = '${escaparQueryDrive(nombreCarpeta)}' and '${EVIDENCIAS_ROOT_FOLDER_ID}' in parents and mimeType = 'application/vnd.google-apps.folder' and trashed = false`;
  const params = new URLSearchParams({
    q,
    fields: 'files(id,name,webViewLink)',
    supportsAllDrives: 'true',
    includeItemsFromAllDrives: 'true',
    pageSize: '5',
  });

  const res = await fetch(`https://www.googleapis.com/drive/v3/files?${params.toString()}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) await manejarErrorDrive(res);
  const data = await res.json();
  return data?.files?.[0] || null;
}

export async function asegurarSubcarpetaPeriodo(
  accessToken: string,
  nombreCarpeta: string
): Promise<DriveCarpetaInfo> {
  const existente = await buscarSubcarpetaPorNombre(accessToken, nombreCarpeta);
  if (existente) return existente;

  const params = new URLSearchParams({
    supportsAllDrives: 'true',
    fields: 'id,name,webViewLink',
  });

  const res = await fetch(`https://www.googleapis.com/drive/v3/files?${params.toString()}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: nombreCarpeta,
      mimeType: 'application/vnd.google-apps.folder',
      parents: [EVIDENCIAS_ROOT_FOLDER_ID],
    }),
  });
  if (!res.ok) await manejarErrorDrive(res);
  return await res.json();
}

export async function listarEvidenciasCurso(
  accessToken: string,
  nombreCarpeta: string,
  folioPrefijo: string
): Promise<{ carpeta: DriveCarpetaInfo | null; archivos: DriveArchivoItem[] }> {
  const carpeta = await buscarSubcarpetaPorNombre(accessToken, nombreCarpeta);
  if (!carpeta) {
    return { carpeta: null, archivos: [] };
  }

  const q = `'${carpeta.id}' in parents and name contains '${escaparQueryDrive(folioPrefijo)}' and mimeType != 'application/vnd.google-apps.folder' and trashed = false`;
  const params = new URLSearchParams({
    q,
    fields: 'files(id,name,mimeType,size,webViewLink,createdTime)',
    orderBy: 'createdTime desc',
    supportsAllDrives: 'true',
    includeItemsFromAllDrives: 'true',
    pageSize: '50',
  });

  const res = await fetch(`https://www.googleapis.com/drive/v3/files?${params.toString()}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) await manejarErrorDrive(res);
  const data = await res.json();
  const archivos = (data?.files || []).filter((f: DriveArchivoItem) =>
    String(f.name || '').toUpperCase().startsWith(folioPrefijo.toUpperCase())
  );
  return { carpeta, archivos };
}

export async function buscarArchivoExistenteEnCarpeta(
  accessToken: string,
  carpetaId: string,
  nombreArchivo: string
): Promise<DriveArchivoItem | null> {
  const q = `'${carpetaId}' in parents and name = '${escaparQueryDrive(nombreArchivo)}' and trashed = false`;
  const params = new URLSearchParams({
    q,
    fields: 'files(id,name,mimeType,size,webViewLink,createdTime)',
    supportsAllDrives: 'true',
    includeItemsFromAllDrives: 'true',
    pageSize: '5',
  });

  const res = await fetch(`https://www.googleapis.com/drive/v3/files?${params.toString()}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) await manejarErrorDrive(res);
  const data = await res.json();
  return data?.files?.[0] || null;
}

export async function subirArchivoEvidenciaDrive(
  accessToken: string,
  carpetaId: string,
  file: File,
  nombreFinal: string,
  overwriteFileId?: string
): Promise<DriveArchivoItem> {
  const metadata: Record<string, any> = {
    name: nombreFinal,
    mimeType: file.type || 'application/octet-stream',
  };
  if (!overwriteFileId) {
    metadata.parents = [carpetaId];
  }

  const boundary = `itd_evidencia_${Date.now()}_${Math.random().toString(16).slice(2)}`;
  const metaPart = new Blob(
    [
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(
        metadata
      )}\r\n--${boundary}\r\nContent-Type: ${file.type || 'application/octet-stream'}\r\n\r\n`,
    ],
    { type: 'text/plain' }
  );
  const closingPart = new Blob([`\r\n--${boundary}--`], { type: 'text/plain' });
  const body = new Blob([metaPart, file, closingPart], {
    type: `multipart/related; boundary=${boundary}`,
  });

  const params = new URLSearchParams({
    uploadType: 'multipart',
    supportsAllDrives: 'true',
    fields: 'id,name,mimeType,size,webViewLink,createdTime',
  });

  const url = overwriteFileId
    ? `https://www.googleapis.com/upload/drive/v3/files/${overwriteFileId}?${params.toString()}`
    : `https://www.googleapis.com/upload/drive/v3/files?${params.toString()}`;

  const res = await fetch(url, {
    method: overwriteFileId ? 'PATCH' : 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body,
  });

  if (!res.ok) await manejarErrorDrive(res);
  return await res.json();
}

export async function enviarEvidenciaAPapeleraDrive(
  accessToken: string,
  fileId: string
): Promise<void> {
  const params = new URLSearchParams({ supportsAllDrives: 'true' });
  const res = await fetch(`https://www.googleapis.com/drive/v3/files/${fileId}?${params.toString()}`, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ trashed: true }),
  });
  if (!res.ok) await manejarErrorDrive(res);
}
