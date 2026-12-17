// src/components/AutocompleteInput.jsx
// Input de texto con sugerencias propias (no <datalist> nativo del navegador):
// - Ignora acentos y mayúsculas/minúsculas al comparar (escribir "Jose" o "ces val" encuentra coincidencias).
// - Muestra resultados desde las primeras letras escritas y permite texto libre si no está en la BD.

import { useEffect, useMemo, useRef, useState } from 'react';

function normalizar(texto) {
  return (texto || '')
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export default function AutocompleteInput({
  value = '',
  onChange,
  sugerencias = [],
  placeholder,
  className,
  disabled,
  required,
  mostrarEstadoBD = false,
}) {
  const [abierto, setAbierto] = useState(false);
  const [indiceActivo, setIndiceActivo] = useState(-1);
  const contenedorRef = useRef(null);

  const coincidencias = useMemo(() => {
    const q = normalizar(value);
    if (!q) return [];
    const tokens = q.split(' ').filter(Boolean);

    const exactasPrefijo = [];
    const substringMatch = [];
    const tokenMatch = [];

    for (const s of sugerencias) {
      const sNorm = normalizar(s);
      if (!sNorm) continue;
      if (sNorm.startsWith(q)) {
        exactasPrefijo.push(s);
      } else if (sNorm.includes(q)) {
        substringMatch.push(s);
      } else if (tokens.length > 1 && tokens.every((t) => sNorm.includes(t))) {
        tokenMatch.push(s);
      }
    }

    return [...exactasPrefijo, ...substringMatch, ...tokenMatch].slice(0, 12);
  }, [value, sugerencias]);

  const estaEnBD = useMemo(() => {
    if (!mostrarEstadoBD) return false;
    const q = normalizar(value);
    if (!q) return false;
    return sugerencias.some((s) => normalizar(s) === q);
  }, [value, sugerencias, mostrarEstadoBD]);

  useEffect(() => {
    setIndiceActivo(-1);
  }, [value]);

  useEffect(() => {
    function alClicFuera(e) {
      if (contenedorRef.current && !contenedorRef.current.contains(e.target)) {
        setAbierto(false);
      }
    }
    document.addEventListener('mousedown', alClicFuera);
    return () => document.removeEventListener('mousedown', alClicFuera);
  }, []);

  function seleccionarSugerencia(s) {
    onChange(s);
    setAbierto(false);
    setIndiceActivo(-1);
  }

  function manejarTeclado(e) {
    if (!abierto || coincidencias.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setIndiceActivo((prev) => (prev + 1 < coincidencias.length ? prev + 1 : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setIndiceActivo((prev) => (prev > 0 ? prev - 1 : coincidencias.length - 1));
    } else if (e.key === 'Enter' && indiceActivo >= 0 && coincidencias[indiceActivo]) {
      e.preventDefault();
      seleccionarSugerencia(coincidencias[indiceActivo]);
    } else if (e.key === 'Escape') {
      setAbierto(false);
    }
  }

  const hayTexto = String(value || '').trim().length > 0;
  const mostrarLista = abierto && !disabled && coincidencias.length > 0 && !estaEnBD;

  return (
    <div className="relative" ref={contenedorRef}>
      <div className="relative">
        <input
          type="text"
          value={value}
          onChange={(e) => {
            onChange(e.target.value);
            setAbierto(true);
          }}
          onFocus={() => setAbierto(true)}
          onKeyDown={manejarTeclado}
          placeholder={placeholder}
          className={`${className || ''}${mostrarEstadoBD && hayTexto ? ' pr-24' : ''}`}
          disabled={disabled}
          required={required}
          autoComplete="off"
        />
        {mostrarEstadoBD && hayTexto && (
          <span
            className={`pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[10px] font-bold px-2 py-0.5 rounded-full ${
              estaEnBD
                ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                : 'bg-amber-50 text-amber-800 border border-amber-200'
            }`}
          >
            {estaEnBD ? '✓ Docente BD' : 'Externo / Libre'}
          </span>
        )}
      </div>
      {mostrarLista && (
        <ul className="absolute z-50 mt-1 w-full max-h-56 overflow-y-auto bg-white border border-slate-200 rounded-lg shadow-xl text-sm divide-y divide-slate-100">
          {coincidencias.map((s, idx) => (
            <li
              key={s}
              onMouseDown={(e) => {
                e.preventDefault();
                seleccionarSugerencia(s);
              }}
              className={`px-3 py-2 cursor-pointer flex items-center justify-between gap-2 ${
                idx === indiceActivo ? 'bg-purple-50 text-itd-navy font-semibold' : 'hover:bg-itd-sand/70 text-slate-800'
              }`}
            >
              <span className="truncate">{s}</span>
              <span className="text-[10px] text-emerald-700 font-semibold shrink-0">BD</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
