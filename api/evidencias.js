// api/evidencias.js - Vercel Serverless Function para gestión de Evidencias en Drive sin login de usuario
import { procesarSolicitudEvidencias } from '../src/lib/evidenciasDriveServer.js';

export default async function handler(req, res) {
  return await procesarSolicitudEvidencias(req, res);
}
