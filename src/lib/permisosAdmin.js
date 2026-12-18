// src/lib/permisosAdmin.js
// Pestañas de Administración que se pueden asignar como permiso a un
// administrador normal. "administradores" NO está aquí a propósito:
// esa pestaña es exclusiva del súper administrador y nunca se asigna.
export const PESTANAS_ADMIN = [
  { id: 'asistencia', label: 'Asistencia' },
  { id: 'asistencia-historial', label: 'Asistencia (periodos anteriores)' },
  { id: 'preregistro', label: 'Preregistro' },
  { id: 'convocatorias', label: 'Convocatorias y cursos' },
  { id: 'buscar-docente', label: 'Buscar docente' },
  { id: 'constancias', label: 'Constancias (cualquier docente)' },
  { id: 'reportes', label: 'Reportes' },
  { id: 'analisis-encuestas', label: '📊 Análisis de Encuestas' },
  { id: 'reporte-rh', label: 'Reporte RH' },
  { id: 'programa-institucional', label: 'Programa Institucional' },
  { id: 'proyectos-docencia', label: '📋 Proyectos Docencia' },
  { id: 'avisos', label: 'Avisos' },
  { id: 'respaldo', label: 'Respaldo y Limpieza' },
  { id: 'docentes', label: 'Gestión de Docentes' },
  { id: 'formatos', label: 'Gestión de Formatos' },
  { id: 'recordatorios', label: 'Recordatorios (Correo y WA)' }
]