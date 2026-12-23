// Kleine set lijniconen (24x24, stroke). Decoratief: de tekst ernaast draagt de betekenis.
const PATHS: Record<string, string[]> = {
  x: ['M18 6 6 18', 'M6 6l12 12'],
  user: ['M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2', 'M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z'],
  check: ['M20 6 9 17l-5-5'],
  plus: ['M5 12h14', 'M12 5v14'],
  chevron: ['m6 9 6 6 6-6'],
  vermogen: ['M21.2 15.9A10 10 0 1 1 8 2.8', 'M22 12A10 10 0 0 0 12 2v10z'],
  tijdlijn: ['M22 7l-8.5 8.5-5-5L2 17', 'M16 7h6v6'],
  pensioen: ['M3 21h18', 'M6 17v-6', 'M10 17v-6', 'M14 17v-6', 'M18 17v-6', 'M12 3l8 5H4z'],
  bezit: ['M3 7a2 2 0 0 1 2-2h13v4', 'M3 7v10a2 2 0 0 0 2 2h15v-5', 'M3 7a2 2 0 0 0 2 2h16v5h-4a2.5 2.5 0 0 1 0-5'],
  bescherming: ['M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z'],
  meerwaarde: ['M19 5 5 19', 'M6.5 9a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z', 'M17.5 20a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z'],
  bestanden: ['M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z', 'M14 2v6h6', 'M12 18v-6', 'M9 15l3 3 3-3'],
};

export default function Icon({ name, size = 18 }: { name: keyof typeof PATHS | string; size?: number }) {
  return (
    <svg className="icon-svg" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      {(PATHS[name] ?? []).map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}
