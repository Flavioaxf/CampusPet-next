import { bootstrapManager, readLocalEnv, resetLocalDatabase } from '../support/local-supabase';

/** Reset do banco local e bootstrap sintético; credenciais ficam só em memória do processo de teste. */
export default async function globalSetup() {
  const env = readLocalEnv();
  resetLocalDatabase();
  const manager = await bootstrapManager(env, 'Gestor E2E');
  process.env.E2E_MANAGER_EMAIL = manager.email;
  process.env.E2E_MANAGER_PASSWORD = manager.password;
}
