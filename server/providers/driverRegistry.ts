/**
 * Validated runtime provider driver registry (A07).
 * Fails fast on startup when an unsupported or unconfigured driver is requested
 * instead of silently ignoring environment variables.
 */

export interface ValidatedDriverConfig {
  cacheDriver: 'memory';
  searchDriver: 'bilingual-db';
  queueDriver: 'db-cron';
  storageDriver: 'local-disk';
  paymentDriver: 'bd-gateway';
  logisticsDriver: 'bd-courier';
}

const SUPPORTED_DRIVERS = {
  CACHE_DRIVER: ['memory'] as const,
  SEARCH_DRIVER: ['bilingual-db'] as const,
  QUEUE_DRIVER: ['db-cron'] as const,
  STORAGE_DRIVER: ['local-disk'] as const,
  PAYMENT_DRIVER: ['bd-gateway'] as const,
  LOGISTICS_DRIVER: ['bd-courier'] as const,
};

export function validateDriverConfig(
  env: NodeJS.ProcessEnv = process.env
): ValidatedDriverConfig {
  const check = <K extends keyof typeof SUPPORTED_DRIVERS>(
    key: K,
    fallback: (typeof SUPPORTED_DRIVERS)[K][number]
  ): (typeof SUPPORTED_DRIVERS)[K][number] => {
    const raw = (env[key] || '').trim().toLowerCase();
    const normalized =
      !raw || raw === '0' || raw === 'false' || raw === 'off' || raw === 'none'
        ? fallback
        : raw;
    const allowed = SUPPORTED_DRIVERS[key] as readonly string[];
    if (!allowed.includes(normalized)) {
      throw new Error(
        `Unsupported ${key}="${normalized}". Implemented drivers for this build: ${allowed.join(', ')}. Configure a supported driver or install the external adapter before startup.`
      );
    }
    return normalized as (typeof SUPPORTED_DRIVERS)[K][number];
  };

  return {
    cacheDriver: check('CACHE_DRIVER', 'memory'),
    searchDriver: check('SEARCH_DRIVER', 'bilingual-db'),
    queueDriver: check('QUEUE_DRIVER', 'db-cron'),
    storageDriver: check('STORAGE_DRIVER', 'local-disk'),
    paymentDriver: check('PAYMENT_DRIVER', 'bd-gateway'),
    logisticsDriver: check('LOGISTICS_DRIVER', 'bd-courier'),
  };
}
