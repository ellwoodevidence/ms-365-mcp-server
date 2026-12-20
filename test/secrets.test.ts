import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { getSecrets, clearSecretsCache, assertOwnAppRegistration } from '../src/secrets.js';
import { DEFAULT_CLIENT_IDS } from '../src/cloud-config.js';

describe('secrets module', () => {
  beforeEach(() => {
    clearSecretsCache();
    vi.unstubAllEnvs();
  });

  afterEach(() => {
    clearSecretsCache();
    vi.unstubAllEnvs();
  });

  describe('environment secrets provider', () => {
    it('should read secrets from environment variables', async () => {
      vi.stubEnv('MS365_MCP_CLIENT_ID', 'test-client-id');
      vi.stubEnv('MS365_MCP_TENANT_ID', 'test-tenant-id');
      vi.stubEnv('MS365_MCP_CLIENT_SECRET', 'test-client-secret');
      vi.stubEnv('MS365_MCP_KEYVAULT_URL', '');

      const secrets = await getSecrets();

      expect(secrets.clientId).toBe('test-client-id');
      expect(secrets.tenantId).toBe('test-tenant-id');
      expect(secrets.clientSecret).toBe('test-client-secret');
    });

    it('should default tenantId to common when not set', async () => {
      vi.stubEnv('MS365_MCP_CLIENT_ID', 'test-client-id');
      vi.stubEnv('MS365_MCP_TENANT_ID', '');
      vi.stubEnv('MS365_MCP_KEYVAULT_URL', '');

      const secrets = await getSecrets();

      expect(secrets.tenantId).toBe('common');
    });

    it('should cache secrets after first call', async () => {
      vi.stubEnv('MS365_MCP_CLIENT_ID', 'first-client-id');
      vi.stubEnv('MS365_MCP_KEYVAULT_URL', '');

      const secrets1 = await getSecrets();
      expect(secrets1.clientId).toBe('first-client-id');

      vi.stubEnv('MS365_MCP_CLIENT_ID', 'second-client-id');

      const secrets2 = await getSecrets();
      expect(secrets2.clientId).toBe('first-client-id');
    });

    it('should return fresh secrets after cache clear', async () => {
      vi.stubEnv('MS365_MCP_CLIENT_ID', 'first-client-id');
      vi.stubEnv('MS365_MCP_KEYVAULT_URL', '');

      await getSecrets();
      clearSecretsCache();

      vi.stubEnv('MS365_MCP_CLIENT_ID', 'second-client-id');

      const secrets = await getSecrets();
      expect(secrets.clientId).toBe('second-client-id');
    });
  });

  describe('MS365_MCP_REQUIRE_OWN_APP', () => {
    beforeEach(() => {
      vi.stubEnv('MS365_MCP_KEYVAULT_URL', '');
      vi.stubEnv('MS365_MCP_CLOUD_TYPE', '');
    });

    it('keeps the built-in client ID and /common when the flag is off', async () => {
      vi.stubEnv('MS365_MCP_REQUIRE_OWN_APP', '');
      vi.stubEnv('MS365_MCP_CLIENT_ID', '');
      vi.stubEnv('MS365_MCP_TENANT_ID', '');

      const secrets = await getSecrets();

      expect(secrets.clientId).toBe(DEFAULT_CLIENT_IDS.global);
      expect(secrets.tenantId).toBe('common');
    });

    it('refuses an unset client ID', async () => {
      vi.stubEnv('MS365_MCP_REQUIRE_OWN_APP', 'true');
      vi.stubEnv('MS365_MCP_CLIENT_ID', '');
      vi.stubEnv('MS365_MCP_TENANT_ID', '11111111-2222-4333-8444-555555555555');

      await expect(getSecrets()).rejects.toThrow(/MS365_MCP_CLIENT_ID/);
    });

    it('refuses a built-in client ID set explicitly, in any case', async () => {
      vi.stubEnv('MS365_MCP_REQUIRE_OWN_APP', 'true');
      vi.stubEnv('MS365_MCP_CLIENT_ID', DEFAULT_CLIENT_IDS.global!.toUpperCase());
      vi.stubEnv('MS365_MCP_TENANT_ID', '11111111-2222-4333-8444-555555555555');

      await expect(getSecrets()).rejects.toThrow(/built-in client IDs are refused/);
    });

    it.each(['', 'common', 'organizations', 'Consumers'])(
      'refuses the tenant %j',
      async (tenant) => {
        vi.stubEnv('MS365_MCP_REQUIRE_OWN_APP', 'true');
        vi.stubEnv('MS365_MCP_CLIENT_ID', 'own-client-id');
        vi.stubEnv('MS365_MCP_TENANT_ID', tenant);

        await expect(getSecrets()).rejects.toThrow(/MS365_MCP_TENANT_ID/);
      }
    );

    it('does not cache a refused configuration', async () => {
      vi.stubEnv('MS365_MCP_REQUIRE_OWN_APP', 'true');
      vi.stubEnv('MS365_MCP_CLIENT_ID', '');
      vi.stubEnv('MS365_MCP_TENANT_ID', '11111111-2222-4333-8444-555555555555');
      await expect(getSecrets()).rejects.toThrow();

      vi.stubEnv('MS365_MCP_CLIENT_ID', 'own-client-id');
      const secrets = await getSecrets();
      expect(secrets.clientId).toBe('own-client-id');
    });

    it('accepts an app registration of your own in a real tenant', async () => {
      vi.stubEnv('MS365_MCP_REQUIRE_OWN_APP', 'true');
      vi.stubEnv('MS365_MCP_CLIENT_ID', 'own-client-id');
      vi.stubEnv('MS365_MCP_TENANT_ID', '11111111-2222-4333-8444-555555555555');

      const secrets = await getSecrets();

      expect(secrets.clientId).toBe('own-client-id');
      expect(secrets.tenantId).toBe('11111111-2222-4333-8444-555555555555');
    });
  });

  describe('assertOwnAppRegistration', () => {
    it('ignores the configuration when the flag is not exactly "true"', () => {
      expect(() =>
        assertOwnAppRegistration(
          { clientId: DEFAULT_CLIENT_IDS.global!, tenantId: 'common', cloudType: 'global' },
          { MS365_MCP_REQUIRE_OWN_APP: '1' }
        )
      ).not.toThrow();
    });

    it('refuses the China built-in client ID too', () => {
      expect(() =>
        assertOwnAppRegistration(
          {
            clientId: DEFAULT_CLIENT_IDS.china!,
            tenantId: '11111111-2222-4333-8444-555555555555',
            cloudType: 'china',
          },
          { MS365_MCP_REQUIRE_OWN_APP: 'true' }
        )
      ).toThrow(/built-in client IDs are refused/);
    });
  });
});
