// Precisa ser o primeiro import do app (main.tsx): o Zod lê esta opção ao criar cada esquema.
// Sem compilação de validadores por `new Function`: a CSP do shell não libera `unsafe-eval` (D1),
// e o Zod nem sonda essa possibilidade (a sonda geraria uma violação de CSP a cada carregamento).
import { config } from 'zod';

config({ jitless: true });
