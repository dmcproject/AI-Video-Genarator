import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { SECRET_PROVIDER_DEFINITIONS } from '../src/shared/models.ts';
import type { ProviderId, SecretConfigStatus, SecretProviderId } from '../src/shared/types.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const VAULT_FILE = path.resolve(DATA_DIR, 'secrets.enc.json');
const VAULT_KEY_FILE = path.resolve(DATA_DIR, '.vault.key');
const PROVIDER_STATE_FILE = path.resolve(DATA_DIR, 'providers.json');

interface EncryptedPayload {
  iv: string;
  tag: string;
  ciphertext: string;
}

type SecretFieldsMap = Record<string, string>;

interface VaultStore {
  secrets: Partial<Record<SecretProviderId, { fields: SecretFieldsMap; updatedAt: string }>>;
}

interface ProviderEnabledStore {
  enabled: Partial<Record<ProviderId, boolean>>;
}

function ensureDataDir(): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

function getVaultMasterKey(): Buffer {
  const envSecret = (process.env.PROVIDER_VAULT_SECRET ?? '').trim();
  if (envSecret) {
    return crypto.scryptSync(envSecret, 'ai-video-studio-vault-salt', 32);
  }
  ensureDataDir();
  if (fs.existsSync(VAULT_KEY_FILE)) {
    const hex = fs.readFileSync(VAULT_KEY_FILE, 'utf-8').trim();
    if (/^[0-9a-f]{64}$/i.test(hex)) {
      return Buffer.from(hex, 'hex');
    }
  }
  const fresh = crypto.randomBytes(32);
  fs.writeFileSync(VAULT_KEY_FILE, fresh.toString('hex'), { mode: 0o600 });
  return fresh;
}

function readVault(): VaultStore {
  ensureDataDir();
  if (!fs.existsSync(VAULT_FILE)) return { secrets: {} };
  try {
    const raw = JSON.parse(fs.readFileSync(VAULT_FILE, 'utf-8')) as EncryptedPayload;
    const key = getVaultMasterKey();
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(raw.iv, 'base64'));
    decipher.setAuthTag(Buffer.from(raw.tag, 'base64'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(raw.ciphertext, 'base64')),
      decipher.final(),
    ]).toString('utf-8');
    const parsed = JSON.parse(decrypted) as VaultStore;
    return { secrets: parsed.secrets ?? {} };
  } catch {
    return { secrets: {} };
  }
}

function writeVault(store: VaultStore): void {
  ensureDataDir();
  const key = getVaultMasterKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const plaintext = Buffer.from(JSON.stringify(store), 'utf-8');
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  const payload: EncryptedPayload = {
    iv: iv.toString('base64'),
    tag: tag.toString('base64'),
    ciphertext: ciphertext.toString('base64'),
  };
  const tmpFile = `${VAULT_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(payload), { mode: 0o600 });
  fs.renameSync(tmpFile, VAULT_FILE);
}

export function maskSecretValue(val: string): string {
  const trimmed = val.trim();
  if (!trimmed) return '';
  if (trimmed.length <= 8) return '••••';
  return `${trimmed.slice(0, 4)}••••${trimmed.slice(-4)}`;
}

function getEnvSecretsForProvider(providerId: SecretProviderId): SecretFieldsMap | null {
  switch (providerId) {
    case 'gemini':
    case 'google-veo': {
      const apiKey = (process.env.GEMINI_API_KEY ?? '').trim();
      return apiKey ? { apiKey } : null;
    }
    case 'kling': {
      const apiKey = (process.env.KLING_API_KEY ?? '').trim();
      const accessKey = (process.env.KLING_ACCESS_KEY ?? apiKey).trim();
      const secretKey = (process.env.KLING_SECRET_KEY ?? '').trim();
      if (!accessKey) return null;
      if (accessKey.split('.').length === 3) {
        return secretKey ? { accessKey, secretKey } : { accessKey };
      }
      return secretKey ? { accessKey, secretKey } : null;
    }
    case 'runway': {
      const apiKey = (process.env.RUNWAY_API_KEY ?? '').trim();
      return apiKey ? { apiKey } : null;
    }
    case 'luma': {
      const apiKey = (process.env.LUMA_API_KEY ?? '').trim();
      return apiKey ? { apiKey } : null;
    }
    case 'pika': {
      const apiKey = (process.env.PIKA_API_KEY ?? '').trim();
      return apiKey ? { apiKey } : null;
    }
    case 'huggingface': {
      const apiKey = (process.env.HUGGINGFACE_API_KEY ?? '').trim();
      return apiKey ? { apiKey } : null;
    }
    default:
      return null;
  }
}

export function resolveProviderCredentials(
  providerId: SecretProviderId
): { source: 'env' | 'vault' | 'none'; fields: SecretFieldsMap } {
  const vault = readVault();
  const vaultEntry = vault.secrets[providerId];
  if (vaultEntry && Object.values(vaultEntry.fields).some((v) => v.trim().length > 0)) {
    return { source: 'vault', fields: vaultEntry.fields };
  }
  const envFields = getEnvSecretsForProvider(providerId);
  if (envFields) {
    return { source: 'env', fields: envFields };
  }
  // If google-veo has no separate override, check gemini vault entry
  if (providerId === 'google-veo') {
    const geminiVault = vault.secrets.gemini;
    if (geminiVault?.fields.apiKey) {
      return { source: 'vault', fields: geminiVault.fields };
    }
  }
  return { source: 'none', fields: {} };
}

export function saveProviderSecret(
  providerId: SecretProviderId,
  fields: SecretFieldsMap
): SecretConfigStatus {
  const def = SECRET_PROVIDER_DEFINITIONS.find((d) => d.providerId === providerId);
  if (!def) {
    throw new Error('Unknown provider ID');
  }
  const cleaned: SecretFieldsMap = {};
  for (const fieldDef of def.fields) {
    const val = (fields[fieldDef.key] ?? '').trim();
    if (!val) {
      if (
        providerId === 'kling' &&
        fieldDef.key === 'secretKey' &&
        (cleaned.accessKey ?? '').split('.').length === 3
      ) {
        continue;
      }
      throw new Error(
        providerId === 'kling' && fieldDef.key === 'secretKey'
          ? 'Kling Secret Key is required together with your Kling Access Key.'
          : `${fieldDef.label} is required.`
      );
    }
    if (val.length > 512) {
      throw new Error(`${fieldDef.label} exceeds maximum length.`);
    }
    cleaned[fieldDef.key] = val;
  }

  const vault = readVault();
  const updatedAt = new Date().toISOString();
  vault.secrets[providerId] = { fields: cleaned, updatedAt };
  writeVault(vault);

  return getSingleSecretStatus(providerId);
}

export function clearProviderSecret(providerId: SecretProviderId): SecretConfigStatus {
  const vault = readVault();
  delete vault.secrets[providerId];
  writeVault(vault);
  return getSingleSecretStatus(providerId);
}

export function getSingleSecretStatus(providerId: SecretProviderId): SecretConfigStatus {
  const def = SECRET_PROVIDER_DEFINITIONS.find((d) => d.providerId === providerId)!;
  const vault = readVault();
  const vaultEntry = vault.secrets[providerId];
  const resolved = resolveProviderCredentials(providerId);
  const firstVal = Object.values(resolved.fields)[0] ?? '';

  return {
    providerId,
    label: def.label,
    configured: resolved.source !== 'none',
    source: resolved.source,
    maskedPreview: firstVal ? maskSecretValue(firstVal) : null,
    updatedAt: vaultEntry?.updatedAt,
    fields: def.fields,
  };
}

export function listSecretStatuses(): SecretConfigStatus[] {
  return SECRET_PROVIDER_DEFINITIONS.map((d) => getSingleSecretStatus(d.providerId));
}

export function readProviderEnabledMap(): Record<ProviderId, boolean> {
  const defaults: Record<ProviderId, boolean> = {
    'google-veo': true,
    kling: true,
    runway: true,
    luma: true,
    pika: true,
    huggingface: true,
  };
  ensureDataDir();
  if (!fs.existsSync(PROVIDER_STATE_FILE)) return defaults;
  try {
    const parsed = JSON.parse(
      fs.readFileSync(PROVIDER_STATE_FILE, 'utf-8')
    ) as ProviderEnabledStore;
    return { ...defaults, ...(parsed.enabled ?? {}) };
  } catch {
    return defaults;
  }
}

export function setProviderEnabledState(providerId: ProviderId, enabled: boolean): Record<ProviderId, boolean> {
  const current = readProviderEnabledMap();
  current[providerId] = enabled;
  ensureDataDir();
  const tmpFile = `${PROVIDER_STATE_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify({ enabled: current }, null, 2), 'utf-8');
  fs.renameSync(tmpFile, PROVIDER_STATE_FILE);
  return current;
}
