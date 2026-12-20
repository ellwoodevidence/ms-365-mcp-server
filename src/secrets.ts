/**
 * Secrets management module with optional Azure Key Vault support.
 *
 * When MS365_MCP_KEYVAULT_URL is set, secrets are fetched from Azure Key Vault.
 * Otherwise, secrets are read from environment variables (default behaviour).
 */

import logger from './logger.js';
import {
  parseCloudType,
  getDefaultClientId,
  DEFAULT_CLIENT_IDS,
  type CloudType,
} from './cloud-config.js';

// The same set app-mode.ts refuses; kept here so importing secrets.ts doesn't load app mode.
const NON_TENANT_AUTHORITIES = new Set(['common', 'organizations', 'consumers']);

/**
 * Configuration values that can be retrieved from secrets storage.
 */
export interface AppSecrets {
  clientId: string;
  tenantId: string;
  clientSecret?: string;
  cloudType: CloudType;
}

/**
 * Interface for secrets providers.
 */
interface SecretsProvider {
  getSecrets(): Promise<AppSecrets>;
}

/**
 * Default secrets provider that reads from environment variables.
 */
class EnvironmentSecretsProvider implements SecretsProvider {
  async getSecrets(): Promise<AppSecrets> {
    const cloudType = parseCloudType(process.env.MS365_MCP_CLOUD_TYPE);
    return {
      clientId: process.env.MS365_MCP_CLIENT_ID || getDefaultClientId(cloudType),
      tenantId: process.env.MS365_MCP_TENANT_ID || 'common',
      clientSecret: process.env.MS365_MCP_CLIENT_SECRET,
      cloudType,
    };
  }
}

/**
 * Azure Key Vault secrets provider.
 * Requires @azure/identity and @azure/keyvault-secrets packages.
 *
 * Secret name mapping:
 *   - ms365-mcp-client-id -> clientId
 *   - ms365-mcp-tenant-id -> tenantId
 *   - ms365-mcp-client-secret -> clientSecret (optional)
 *   - ms365-mcp-cloud-type -> cloudType (optional, defaults to 'global')
 */
class KeyVaultSecretsProvider implements SecretsProvider {
  private vaultUrl: string;

  constructor(vaultUrl: string) {
    this.vaultUrl = vaultUrl;
  }

  async getSecrets(): Promise<AppSecrets> {
    // Dynamic import to keep these as optional dependencies
    const { DefaultAzureCredential } = await import('@azure/identity');
    const { SecretClient } = await import('@azure/keyvault-secrets');

    const credential = new DefaultAzureCredential();
    const client = new SecretClient(this.vaultUrl, credential);

    logger.info(`Fetching secrets from Key Vault: ${this.vaultUrl}`);

    const [clientIdSecret, tenantIdSecret, clientSecretResult, cloudTypeResult] = await Promise.all(
      [
        client.getSecret('ms365-mcp-client-id'),
        client.getSecret('ms365-mcp-tenant-id').catch(() => null),
        client.getSecret('ms365-mcp-client-secret').catch(() => null),
        client.getSecret('ms365-mcp-cloud-type').catch(() => null),
      ]
    );

    if (!clientIdSecret.value) {
      throw new Error('Required secret ms365-mcp-client-id not found in Key Vault');
    }

    logger.info('Successfully retrieved secrets from Key Vault');

    return {
      clientId: clientIdSecret.value,
      tenantId: tenantIdSecret?.value || 'common',
      clientSecret: clientSecretResult?.value,
      cloudType: parseCloudType(cloudTypeResult?.value),
    };
  }
}

/**
 * Creates a secrets provider based on environment configuration.
 * Uses Key Vault if MS365_MCP_KEYVAULT_URL is set, otherwise uses environment variables.
 */
function createSecretsProvider(): SecretsProvider {
  const vaultUrl = process.env.MS365_MCP_KEYVAULT_URL;

  if (vaultUrl) {
    logger.info('Key Vault URL configured, using Azure Key Vault for secrets');
    return new KeyVaultSecretsProvider(vaultUrl);
  }

  logger.info('Using environment variables for secrets');
  return new EnvironmentSecretsProvider();
}

// Cached secrets to avoid repeated Key Vault calls
let cachedSecrets: AppSecrets | null = null;

/**
 * Retrieves application secrets from the configured provider.
 * Results are cached after the first call.
 */
export async function getSecrets(): Promise<AppSecrets> {
  if (cachedSecrets) {
    return cachedSecrets;
  }

  const provider = createSecretsProvider();
  const secrets = await provider.getSecrets();
  assertOwnAppRegistration(secrets);
  cachedSecrets = secrets;
  return cachedSecrets;
}

/**
 * MS365_MCP_REQUIRE_OWN_APP=true: refuse to run on a built-in client ID or a tenant-independent
 * authority. Without it, an unset MS365_MCP_CLIENT_ID silently falls back to the project's
 * multi-tenant app, so users consent to a third party's app registration in their tenant, and an
 * unset MS365_MCP_TENANT_ID signs in through /common. Off by default, so nothing changes unless
 * a deployment opts in.
 */
export function assertOwnAppRegistration(
  secrets: AppSecrets,
  env: typeof process.env = process.env
): void {
  if (env.MS365_MCP_REQUIRE_OWN_APP !== 'true') return;
  const builtIn = new Set(
    Object.values(DEFAULT_CLIENT_IDS).map((id) => (id as string).toLowerCase())
  );
  if (!secrets.clientId || builtIn.has(secrets.clientId.toLowerCase())) {
    throw new Error(
      'MS365_MCP_REQUIRE_OWN_APP is set but no client ID of your own is configured: set MS365_MCP_CLIENT_ID to your app registration (the built-in client IDs are refused).'
    );
  }
  if (!secrets.tenantId || NON_TENANT_AUTHORITIES.has(secrets.tenantId.toLowerCase())) {
    throw new Error(
      'MS365_MCP_REQUIRE_OWN_APP is set but no tenant is configured: set MS365_MCP_TENANT_ID to your tenant ID (common, organizations and consumers are refused).'
    );
  }
}

/**
 * Clears the cached secrets. Useful for testing or when secrets need to be refreshed.
 */
export function clearSecretsCache(): void {
  cachedSecrets = null;
}
