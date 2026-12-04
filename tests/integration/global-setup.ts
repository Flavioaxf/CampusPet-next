import type { TestProject } from 'vitest/node';
import { bootstrapManager, readLocalEnv, resetLocalDatabase, type LocalEnv } from '../support/local-supabase';

declare module 'vitest' {
  export interface ProvidedContext {
    localEnv: LocalEnv;
    manager: { id: string; email: string; password: string };
  }
}

/** Banco local descartável: reset + bootstrap sintético a cada execução da suíte. */
export default async function setup(project: TestProject) {
  const env = readLocalEnv();
  resetLocalDatabase();
  const manager = await bootstrapManager(env, 'Gestor Integração');
  project.provide('localEnv', env);
  project.provide('manager', manager);
}
