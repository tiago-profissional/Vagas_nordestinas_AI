import { createPool, type Pool, type PoolOptions } from "mysql2/promise";

// Pool de conexão da tabela `jobs` (vagas coletadas). Antes vivia dentro de
// app/portal/api/database-jobs/route.ts; movido para cá para ser reaproveitado
// pelos metadados de compartilhamento (#53).

const globalForMysql = globalThis as typeof globalThis & {
  mysqlJobsPool?: Pool;
};

function getPoolOptions(): PoolOptions | null {
  const host = process.env.DB_HOST?.trim();
  const database = process.env.DB_NAME?.trim();
  const user = process.env.DB_USER?.trim();
  const password = process.env.DB_PASSWORD;
  const port = Number(process.env.DB_PORT);

  if (!host || !database || !user || !password || !process.env.DB_PORT) {
    return null;
  }
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("DB_PORT inválida.");
  }

  const sslEnabled = /^(1|true|yes)$/i.test(process.env.DB_SSL?.trim() || "");
  const sslCa = process.env.DB_SSL_CA?.trim();

  return {
    host,
    port,
    database,
    user,
    password,
    waitForConnections: true,
    connectionLimit: 5,
    connectTimeout: 5000,
    ...(sslEnabled
      ? { ssl: { ...(sslCa ? { ca: sslCa } : {}), rejectUnauthorized: true } }
      : {}),
  };
}

export function getJobsPool() {
  if (globalForMysql.mysqlJobsPool) return globalForMysql.mysqlJobsPool;

  const options = getPoolOptions();
  if (!options) return null;

  globalForMysql.mysqlJobsPool = createPool(options);
  return globalForMysql.mysqlJobsPool;
}

