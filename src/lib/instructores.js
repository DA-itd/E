// src/lib/instructores.js
import { supabase } from './supabaseClient'

export function normalizarNombreInstructor(texto) {
  return String(texto || '')
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
}

export function limpiarTitulosInstructor(texto) {
  return normalizarNombreInstructor(texto)
    .replace(/\b(DR|DRA|ING|MTRO|MTRA|LIC|DOC|PHD|MC|MA|PROF|PROFA|ARQ|CP|C\.P\.)\b\.?/gi, '')
    .replace(/[.,\-_/]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function obtenerPalabrasClave(texto) {
  const ignorar = new Set(['DE', 'DEL', 'LA', 'LAS', 'LOS', 'SAN', 'SANTA', 'Y', 'E'])
  return limpiarTitulosInstructor(texto)
    .split(' ')
    .filter((p) => p.length > 2 && !ignorar.has(p))
}

export function sonMismaPersonaInstructor(nom1, nom2) {
  if (!nom1 || !nom2) return false
  const n1 = limpiarTitulosInstructor(nom1)
  const n2 = limpiarTitulosInstructor(nom2)
  if (!n1 || !n2) return false
  if (n1 === n2) return true

  const palabras1 = obtenerPalabrasClave(nom1)
  const palabras2 = obtenerPalabrasClave(nom2)
  if (palabras1.length === 0 || palabras2.length === 0) return false

  if (palabras1.length === palabras2.length && palabras1.every((p) => palabras2.includes(p))) {
    return true
  }

  const dif1 = palabras1.filter((p) => !palabras2.includes(p))
  const dif2 = palabras2.filter((p) => !palabras1.includes(p))
  if (dif1.length > 0 && dif2.length > 0) return false

  const comunes = palabras1.filter((p) => palabras2.includes(p))
  return comunes.length >= 2 && (dif1.length === 0 || dif2.length === 0)
}

/**
 * Separa un campo de instructores editables ("INSTRUCTOR 1, INSTRUCTOR 2")
 * conservando cada nombre individual en un arreglo.
 */
export function separarInstructores(texto) {
  if (!texto) return []
  return String(texto)
    .split(/[,;\n]+|\s+\/\s+/)
    .map((s) => s.trim())
    .filter(Boolean)
}

/**
 * Divide un campo `cursos.instructor` en co-instructores individuales para búsquedas
 * y generación individual de Reconocimientos (soporta ',', ';', '/', ' y ', ' e ').
 */
export function dividirCoInstructores(campoInstructor) {
  if (!campoInstructor) return []
  return String(campoInstructor)
    .split(/[,;/\n]+|\s+y\s+|\s+e\s+/i)
    .map((s) => s.trim())
    .filter(Boolean)
}

export function esInstructorEnCampo(campoInstructor, nombreDocente) {
  if (!campoInstructor || !nombreDocente) return false
  return dividirCoInstructores(campoInstructor).some((inst) =>
    sonMismaPersonaInstructor(inst, nombreDocente)
  )
}

/**
 * Une un arreglo de nombres de instructor sin duplicados ni vacíos con ", ".
 */
export function unirInstructores(lista) {
  const vistos = new Set()
  const limpios = []
  for (const item of lista || []) {
    const val = String(item || '').trim().replace(/\s+/g, ' ').toUpperCase()
    if (!val) continue
    const clave = normalizarNombreInstructor(val)
    if (vistos.has(clave)) continue
    vistos.add(clave)
    limpios.push(val)
  }
  return limpios.join(', ')
}

/**
 * Obtiene todos los nombres de docentes de `public.docentes` (paginado para no truncar en 1000).
 */
export async function cargarCatalogoDocentesNombres() {
  const TAM = 1000
  let desde = 0
  const nombres = []
  const vistos = new Set()

  while (true) {
    const { data, error } = await supabase
      .from('docentes')
      .select('nombre_completo')
      .order('nombre_completo', { ascending: true })
      .range(desde, desde + TAM - 1)

    if (error || !data || data.length === 0) break

    for (const row of data) {
      const n = String(row?.nombre_completo || '').trim()
      if (!n) continue
      const k = normalizarNombreInstructor(n)
      if (!vistos.has(k)) {
        vistos.add(k)
        nombres.push(n)
      }
    }

    if (data.length < TAM) break
    desde += TAM
  }

  return nombres
}
