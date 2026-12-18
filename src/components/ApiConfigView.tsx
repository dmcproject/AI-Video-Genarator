import {
  AlertCircle,
  CheckCircle2,
  KeyRound,
  Lock,
  Save,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '../lib/apiClient.ts';
import type { SecretConfigStatus, SecretProviderId } from '../shared/types.ts';

interface ApiConfigViewProps {
  isSignedIn: boolean;
  isAdmin: boolean;
  onSignIn: () => void;
  onSecretsUpdated: () => void;
}

export function ApiConfigView({
  isSignedIn,
  isAdmin,
  onSignIn,
  onSecretsUpdated,
}: ApiConfigViewProps) {
  const [secrets, setSecrets] = useState<SecretConfigStatus[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [draftValues, setDraftValues] = useState<Record<string, Record<string, string>>>({});
  const [savingProvider, setSavingProvider] = useState<SecretProviderId | null>(null);
  const [confirmClearId, setConfirmClearId] = useState<SecretProviderId | null>(null);

  const loadSecrets = useCallback(async () => {
    if (!isSignedIn || !isAdmin) return;
    setIsLoading(true);
    setError(null);
    try {
      const res = await apiFetch('/api/admin/secrets');
      const data = (await res.json()) as { secrets?: SecretConfigStatus[]; message?: string };
      if (!res.ok || !data.secrets) {
        setError(data.message || 'Unable to load API credential configuration.');
        return;
      }
      setSecrets(data.secrets);
    } catch {
      setError('Network error loading encrypted API credential status.');
    } finally {
      setIsLoading(false);
    }
  }, [isSignedIn, isAdmin]);

  useEffect(() => {
    void loadSecrets();
  }, [loadSecrets]);

  const handleFieldChange = (providerId: SecretProviderId, key: string, value: string) => {
    setDraftValues((prev) => ({
      ...prev,
      [providerId]: {
        ...(prev[providerId] ?? {}),
        [key]: value,
      },
    }));
  };

  const handleSaveSecret = async (item: SecretConfigStatus) => {
    setError(null);
    setSuccessMsg(null);
    const fields = draftValues[item.providerId] ?? {};
    const isKlingJwt =
      item.providerId === 'kling' && (fields.accessKey ?? '').trim().split('.').length === 3;
    const hasMissing = item.fields.some(
      (f) => !(f.optional && isKlingJwt) && !(fields[f.key] ?? '').trim()
    );
    if (hasMissing) {
      setError(
        item.providerId === 'kling'
          ? 'Please enter both Kling Access Key and Kling Secret Key (both are shown once when you click + Create Key on app.klingai.com/global/dev/api-key).'
          : `Please fill in all required credential fields for ${item.label}.`
      );
      return;
    }

    setSavingProvider(item.providerId);
    try {
      const res = await apiFetch(`/api/admin/secrets/${item.providerId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fields }),
      });
      const data = (await res.json()) as { status?: SecretConfigStatus; message?: string };
      if (!res.ok || !data.status) {
        setError(data.message || 'Failed to save encrypted credential.');
        return;
      }

      setSecrets((prev) =>
        prev.map((s) => (s.providerId === item.providerId ? data.status! : s))
      );
      setDraftValues((prev) => ({ ...prev, [item.providerId]: {} }));
      setSuccessMsg(
        `Saved ${item.label} securely into server-side encrypted vault (${data.status.maskedPreview ?? 'masked'}).`
      );
      onSecretsUpdated();
    } catch {
      setError('Network error saving encrypted credential.');
    } finally {
      setSavingProvider(null);
    }
  };

  const handleClearSecret = async (providerId: SecretProviderId) => {
    setError(null);
    setSuccessMsg(null);
    setSavingProvider(providerId);
    try {
      const res = await apiFetch(`/api/admin/secrets/${providerId}`, {
        method: 'DELETE',
      });
      const data = (await res.json()) as { status?: SecretConfigStatus; message?: string };
      if (!res.ok || !data.status) {
        setError(data.message || 'Failed to clear stored credential.');
        return;
      }
      setSecrets((prev) => prev.map((s) => (s.providerId === providerId ? data.status! : s)));
      setConfirmClearId(null);
      setSuccessMsg('Stored vault credential removed.');
      onSecretsUpdated();
    } catch {
      setError('Network error removing credential.');
    } finally {
      setSavingProvider(null);
    }
  };

  if (!isSignedIn) {
    return (
      <div className="rounded-2xl border border-white/[0.08] bg-[#0B0F1A] py-16 px-6 text-center space-y-4 max-w-2xl mx-auto">
        <Lock className="w-8 h-8 text-sky-400 mx-auto" />
        <h2 className="font-display text-lg font-semibold text-white">
          Administrator Sign-In Required
        </h2>
        <p className="text-sm text-slate-400">
          API credentials are protected by server-side AES-256-GCM encryption and require administrator authentication.
        </p>
        <button
          type="button"
          onClick={onSignIn}
          className="px-5 py-2.5 rounded-xl text-sm font-semibold text-white bg-gradient-to-r from-sky-500 via-indigo-600 to-violet-600 hover:from-sky-400 hover:to-violet-500"
        >
          Sign In with Google
        </button>
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="rounded-2xl border border-rose-500/25 bg-[#0B0F1A] py-16 px-6 text-center space-y-3 max-w-2xl mx-auto">
        <ShieldAlert className="w-9 h-9 text-rose-400 mx-auto" />
        <h2 className="font-display text-lg font-semibold text-white">
          Administrator Access Only
        </h2>
        <p className="text-sm text-slate-400">
          Your account is signed in with Creator permissions. Only designated studio administrators can inspect or update provider API keys.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-5xl">
      <section className="rounded-2xl border border-white/[0.08] bg-[#0B0F1A] p-5 sm:p-6 space-y-2">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 text-sky-400" />
          <h2 className="font-display text-lg font-semibold text-white">
            Encrypted Server API Configuration
          </h2>
        </div>
        <p className="text-xs text-slate-400 leading-relaxed">
          Credentials entered here are transmitted over HTTPS, encrypted at rest on the server vault using AES-256-GCM, and never returned to the browser or stored in localStorage. Only masked key previews are displayed after saving.
        </p>
      </section>

      {error && (
        <div className="flex items-start gap-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 p-3.5 text-xs text-rose-200">
          <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {successMsg && (
        <div className="flex items-start gap-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 p-3.5 text-xs text-emerald-200">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
          <span>{successMsg}</span>
        </div>
      )}

      {isLoading ? (
        <div className="space-y-4">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="h-32 rounded-2xl border border-white/[0.08] bg-[#0B0F1A] animate-pulse"
            />
          ))}
        </div>
      ) : (
        <div className="space-y-4">
          {secrets.map((item) => {
            const draft = draftValues[item.providerId] ?? {};
            const isSaving = savingProvider === item.providerId;
            return (
              <section
                key={item.providerId}
                className="rounded-2xl border border-white/[0.08] bg-[#0B0F1A] p-5 space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <KeyRound className="w-4 h-4 text-sky-400 shrink-0" />
                      <h3 className="font-display text-base font-semibold text-white">
                        {item.label}
                      </h3>
                    </div>
                    <p className="text-xs text-slate-400">
                      {item.configured ? (
                        <span className="text-emerald-400">
                          Configured ({item.source === 'env' ? 'Environment Variable' : 'Encrypted Vault'})
                          {item.maskedPreview ? ` · ${item.maskedPreview}` : ''}
                        </span>
                      ) : (
                        <span className="text-amber-400">Not configured</span>
                      )}
                    </p>
                  </div>

                  {item.source === 'vault' && (
                    <div className="flex items-center gap-2 shrink-0">
                      {confirmClearId === item.providerId ? (
                        <>
                          <button
                            type="button"
                            onClick={() => setConfirmClearId(null)}
                            className="px-2.5 py-1.5 rounded-lg text-xs text-slate-300 bg-white/[0.06]"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={isSaving}
                            onClick={() => void handleClearSecret(item.providerId)}
                            className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-white bg-rose-600 hover:bg-rose-500 disabled:opacity-50"
                          >
                            Confirm Clear
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmClearId(item.providerId)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs text-slate-400 hover:text-rose-400 hover:bg-rose-500/10"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Clear Vault Key</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {item.fields.map((field) => (
                    <div key={field.key} className={item.fields.length === 1 ? 'sm:col-span-2' : ''}>
                      <label
                        htmlFor={`secret-${item.providerId}-${field.key}`}
                        className="block text-xs text-slate-400 mb-1"
                      >
                        {field.label}
                      </label>
                      <input
                        id={`secret-${item.providerId}-${field.key}`}
                        type="password"
                        autoComplete="off"
                        value={draft[field.key] ?? ''}
                        onChange={(e) =>
                          handleFieldChange(item.providerId, field.key, e.target.value)
                        }
                        placeholder={
                          item.configured
                            ? `Enter new key to rotate (${item.maskedPreview ?? 'saved'})`
                            : field.placeholder
                        }
                        className="w-full px-3.5 py-2.5 rounded-xl bg-[#060911] border border-white/[0.1] text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-sky-500 font-mono"
                      />
                    </div>
                  ))}
                </div>

                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={() => void handleSaveSecret(item)}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold text-white bg-gradient-to-r from-sky-500 to-indigo-600 hover:from-sky-400 hover:to-indigo-500 disabled:opacity-50"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{isSaving ? 'Encrypting & Saving…' : 'Save Encrypted Key'}</span>
                  </button>
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
