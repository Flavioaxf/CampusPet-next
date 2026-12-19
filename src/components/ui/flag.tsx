import { Globe } from 'lucide-react';
import type { ReactNode } from 'react';
import type { CountryCode, PhoneCountry } from '@/lib/phone';

const rows = (...colors: string[]) =>
  colors.map((c, i) => (
    <rect key={i} width="30" height={20 / colors.length + 0.1} y={(20 / colors.length) * i} fill={c} />
  ));
const columns = (...colors: string[]) =>
  colors.map((c, i) => (
    <rect key={i} height="20" width={30 / colors.length + 0.1} x={(30 / colors.length) * i} fill={c} />
  ));

// Desenhos simplificados (sem brasões): o Windows não mostra os emojis de bandeira.
const FLAGS: Record<CountryCode, ReactNode> = {
  BR: (
    <>
      <rect width="30" height="20" fill="#009739" />
      <path d="M15 2 27 10 15 18 3 10Z" fill="#fedd00" />
      <circle cx="15" cy="10" r="4.2" fill="#012169" />
      <path d="M11 9.2a9 9 0 0 1 8 2.6" stroke="#fff" strokeWidth="0.9" fill="none" />
    </>
  ),
  AR: (
    <>
      {rows('#74acdf', '#fff', '#74acdf')}
      <circle cx="15" cy="10" r="2" fill="#f6b40e" />
    </>
  ),
  BO: rows('#d52b1e', '#f9e300', '#007934'),
  CL: (
    <>
      {rows('#fff', '#d52b1e')}
      <rect width="10" height="10" fill="#0039a6" />
      <path d="m5 2.4.8 2h2.1L6.200 5.700l.7 2.100L5 6.500l-1.900 1.300.7-2.100L2.100 4.400h2.100Z" fill="#fff" />
    </>
  ),
  CO: (
    <>
      <rect width="30" height="10" fill="#fcd116" />
      <rect width="30" height="5" y="10" fill="#003893" />
      <rect width="30" height="5" y="15" fill="#ce1126" />
    </>
  ),
  PY: (
    <>
      {rows('#d52b1e', '#fff', '#0038a8')}
      <circle cx="15" cy="10" r="1.9" fill="none" stroke="#009b3a" strokeWidth="0.9" />
    </>
  ),
  PE: columns('#d91023', '#fff', '#d91023'),
  UY: (
    <>
      {rows('#fff', '#0038a8', '#fff', '#0038a8', '#fff', '#0038a8', '#fff', '#0038a8', '#fff')}
      <rect width="11" height="11.1" fill="#fff" />
      <circle cx="5.500" cy="5.500" r="2.800" fill="#fcd116" />
    </>
  ),
  PT: (
    <>
      <rect width="30" height="20" fill="#da291c" />
      <rect width="12" height="20" fill="#046a38" />
      <circle cx="12" cy="10" r="3.600" fill="#ffe900" />
      <rect x="10.400" y="8" width="3.200" height="4" rx="1" fill="#fff" stroke="#da291c" />
    </>
  ),
  ES: (
    <>
      <rect width="30" height="20" fill="#aa151b" />
      <rect width="30" height="10" y="5" fill="#f1bf00" />
    </>
  ),
  FR: columns('#002395', '#fff', '#ed2939'),
  IT: columns('#009246', '#fff', '#ce2b37'),
  DE: rows('#000', '#d00', '#ffce00'),
  US: (
    <>
      {rows('#b22234', '#fff', '#b22234', '#fff', '#b22234', '#fff', '#b22234')}
      <rect width="13" height="11.400" fill="#3c3b6e" />
      <g fill="#fff">
        {[2.5, 6.5, 10.5].flatMap((x) =>
          [2.5, 5.7, 8.9].map((y) => <circle key={`${x}-${y}`} cx={x} cy={y} r="0.800" />),
        )}
      </g>
    </>
  ),
};

/** Bandeira decorativa: o nome do país está sempre no controle ao lado. */
export function Flag({ country }: { country: PhoneCountry }) {
  if (country === 'other') return <Globe className="size-5 text-slate-700" aria-hidden="true" />;
  return (
    <svg
      viewBox="0 0 30 20"
      className="h-4 w-6 shrink-0 rounded-[2px] ring-1 ring-black/20"
      aria-hidden="true"
      data-flag={country}
    >
      {FLAGS[country]}
    </svg>
  );
}
