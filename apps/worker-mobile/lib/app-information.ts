import {
  BRIDGE_HIVE_PRODUCTION_SUPABASE_REF,
  BRIDGE_HIVE_TEST_SUPABASE_REF,
  parseStripePaymentsMode,
} from '@bridge-hive/domain';

export const APP_INFO_UNAVAILABLE = 'Unavailable';
export const APP_INFO_NOT_CONFIGURED = 'Not configured';

export type AppInfoRuntimeKind = 'expo-go' | 'installed';

export type AppInformationRuntimeInput = {
  appOwnership?: string | null;
  expoGoConfigPresent?: boolean;
  nativeApplicationVersion?: string | null;
  nativeBuildVersion?: string | null;
  platformIosBuildNumber?: string | null;
  platformAndroidVersionCode?: string | number | null;
  updatesChannel?: string | null;
  updatesModuleAvailable?: boolean;
  supabaseUrl?: string | null;
  paymentsMode?: string | null;
  collectionEnabled?: boolean | null;
};

export type ResolvedAppInformation = {
  runtimeKind: AppInfoRuntimeKind;
  runtimeLabel: string;
  versionLabel: string;
  versionValue: string;
  buildLabel: string;
  buildValue: string;
  channelValue: string;
  backendHost: string;
  backendEnvironment: string;
  paymentModeValue: string;
  collectionValue: string;
};

function trimOrNull(value: string | number | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const trimmed = String(value).trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function isExpoGoRuntime(input: {
  appOwnership?: string | null;
  expoGoConfigPresent?: boolean;
}): boolean {
  return input.appOwnership === 'expo' || input.expoGoConfigPresent === true;
}

export function resolveNativeBuildVersion(input: {
  nativeBuildVersion?: string | null;
  platformIosBuildNumber?: string | null;
  platformAndroidVersionCode?: string | number | null;
}): string | null {
  return (
    trimOrNull(input.nativeBuildVersion) ??
    trimOrNull(input.platformIosBuildNumber) ??
    trimOrNull(input.platformAndroidVersionCode)
  );
}

export function resolveUpdateChannel(input: {
  runtimeKind: AppInfoRuntimeKind;
  updatesChannel?: string | null;
  updatesModuleAvailable?: boolean;
}): string {
  if (input.updatesModuleAvailable === false) return APP_INFO_UNAVAILABLE;
  const channel = trimOrNull(input.updatesChannel);
  if (channel) return channel;
  if (input.runtimeKind === 'expo-go') return APP_INFO_UNAVAILABLE;
  return APP_INFO_NOT_CONFIGURED;
}

export function resolveSupabaseBackend(url: string | null | undefined): {
  host: string;
  environment: string;
} {
  const trimmed = url?.trim() ?? '';
  if (!trimmed) {
    return { host: APP_INFO_UNAVAILABLE, environment: APP_INFO_UNAVAILABLE };
  }
  let host = '';
  try {
    host = new URL(trimmed).hostname;
  } catch {
    return { host: APP_INFO_UNAVAILABLE, environment: APP_INFO_UNAVAILABLE };
  }
  if (!host) {
    return { host: APP_INFO_UNAVAILABLE, environment: APP_INFO_UNAVAILABLE };
  }
  if (host.includes(BRIDGE_HIVE_TEST_SUPABASE_REF)) {
    return { host, environment: 'Bridge-Hive-Test' };
  }
  if (host.includes(BRIDGE_HIVE_PRODUCTION_SUPABASE_REF)) {
    return { host, environment: 'Bridge-Hive production' };
  }
  return { host, environment: 'Unrecognized host' };
}

export function resolvePaymentModeLabel(mode: string | null | undefined): string {
  const parsed = parseStripePaymentsMode(mode);
  if (parsed === 'sandbox') return 'sandbox';
  if (parsed === 'staging') return 'staging';
  return 'live';
}

export function resolveCollectionLabel(
  enabled: boolean | null | undefined,
): string {
  if (enabled === true) return 'On';
  if (enabled === false) return 'Off';
  return APP_INFO_UNAVAILABLE;
}

export function collectionEnabledFromSetting(
  valueJson: unknown,
): boolean | null {
  if (!valueJson || typeof valueJson !== 'object') return null;
  const enabled = (valueJson as { enabled?: unknown }).enabled;
  if (enabled === true) return true;
  if (enabled === false) return false;
  return null;
}

export function resolveAppInformation(
  input: AppInformationRuntimeInput,
): ResolvedAppInformation {
  const expoGo = isExpoGoRuntime(input);
  const runtimeKind: AppInfoRuntimeKind = expoGo ? 'expo-go' : 'installed';
  const nativeVersion = trimOrNull(input.nativeApplicationVersion);
  const nativeBuild = resolveNativeBuildVersion(input);
  const backend = resolveSupabaseBackend(input.supabaseUrl);

  if (expoGo) {
    return {
      runtimeKind,
      runtimeLabel: 'Expo Go',
      versionLabel: 'Expo Go host version',
      versionValue: nativeVersion
        ? `${nativeVersion} (Expo Go host, not BridgeHive)`
        : 'Expo Go host, not a BridgeHive install',
      buildLabel: 'Expo Go host build',
      buildValue: nativeBuild
        ? `${nativeBuild} (Expo Go host, not BridgeHive)`
        : 'Not a BridgeHive native build',
      channelValue: resolveUpdateChannel({
        runtimeKind,
        updatesChannel: input.updatesChannel,
        updatesModuleAvailable: input.updatesModuleAvailable,
      }),
      backendHost: backend.host,
      backendEnvironment: backend.environment,
      paymentModeValue: resolvePaymentModeLabel(input.paymentsMode),
      collectionValue: resolveCollectionLabel(input.collectionEnabled),
    };
  }

  return {
    runtimeKind,
    runtimeLabel: 'Installed BridgeHive app',
    versionLabel: 'Version',
    versionValue: nativeVersion ?? APP_INFO_UNAVAILABLE,
    buildLabel: 'Build',
    buildValue: nativeBuild ?? APP_INFO_UNAVAILABLE,
    channelValue: resolveUpdateChannel({
      runtimeKind,
      updatesChannel: input.updatesChannel,
      updatesModuleAvailable: input.updatesModuleAvailable,
    }),
    backendHost: backend.host,
    backendEnvironment: backend.environment,
    paymentModeValue: resolvePaymentModeLabel(input.paymentsMode),
    collectionValue: resolveCollectionLabel(input.collectionEnabled),
  };
}
