import { readFileSync } from 'node:fs';
import path from 'node:path';

import {
  APP_INFO_NOT_CONFIGURED,
  APP_INFO_UNAVAILABLE,
  collectionEnabledFromSetting,
  resolveAppInformation,
  resolveUpdateChannel,
} from '@/lib/app-information';
import { el } from '@/i18n/translations/el';
import { en } from '@/i18n/translations/en';

const root = path.join(__dirname, '../../../..');

function source(relativePath: string): string {
  return readFileSync(path.join(root, relativePath), 'utf8');
}

describe('app information identity', () => {
  it('uses installed native version and build instead of app.json values', () => {
    const resolved = resolveAppInformation({
      appOwnership: null,
      nativeApplicationVersion: '1.0',
      nativeBuildVersion: '16',
      platformIosBuildNumber: '16',
      updatesChannel: 'staging-bridge-hive-test',
      supabaseUrl: 'https://egtpiprwqgmkogthkmew.supabase.co',
      paymentsMode: 'staging',
      collectionEnabled: false,
    });

    expect(resolved.runtimeKind).toBe('installed');
    expect(resolved.versionValue).toBe('1.0');
    expect(resolved.buildValue).toBe('16');
    expect(resolved.channelValue).toBe('staging-bridge-hive-test');
    expect(resolved.backendEnvironment).toBe('Bridge-Hive-Test');
    expect(resolved.backendHost).toBe('egtpiprwqgmkogthkmew.supabase.co');
    expect(resolved.paymentModeValue).toBe('staging');
    expect(resolved.collectionValue).toBe('Off');
  });

  it('labels Expo Go as Expo Go and does not present the host build as BridgeHive', () => {
    const resolved = resolveAppInformation({
      appOwnership: 'expo',
      expoGoConfigPresent: true,
      nativeApplicationVersion: '2.32.19',
      nativeBuildVersion: '1017756',
      updatesChannel: null,
      supabaseUrl: 'https://egtpiprwqgmkogthkmew.supabase.co',
      paymentsMode: 'staging',
      collectionEnabled: false,
    });

    expect(resolved.runtimeLabel).toBe('Expo Go');
    expect(resolved.versionValue).toContain('Expo Go host, not BridgeHive');
    expect(resolved.buildValue).toContain('Expo Go host, not BridgeHive');
    expect(resolved.buildValue).not.toBe('1');
    expect(resolved.channelValue).toBe(APP_INFO_UNAVAILABLE);
  });

  it('does not treat executionEnvironment bare as the release channel', () => {
    expect(
      resolveUpdateChannel({
        runtimeKind: 'installed',
        updatesChannel: null,
      }),
    ).toBe(APP_INFO_NOT_CONFIGURED);
    expect(
      resolveUpdateChannel({
        runtimeKind: 'installed',
        updatesChannel: 'bare',
      }),
    ).toBe('bare');
    const resolved = resolveAppInformation({
      appOwnership: null,
      nativeApplicationVersion: '1.0',
      nativeBuildVersion: '16',
      updatesChannel: null,
    });
    expect(resolved.channelValue).toBe(APP_INFO_NOT_CONFIGURED);
    expect(resolved.channelValue).not.toBe('bare');
  });

  it('shows backend host and payment mode without keys, separate from collection', () => {
    const resolved = resolveAppInformation({
      nativeApplicationVersion: '1.0',
      nativeBuildVersion: '18',
      updatesChannel: 'production',
      supabaseUrl: 'https://hfnymqjrbppculcofaag.supabase.co',
      paymentsMode: 'live',
      collectionEnabled: false,
    });

    expect(resolved.backendEnvironment).toBe('Bridge-Hive production');
    expect(resolved.backendHost).toBe('hfnymqjrbppculcofaag.supabase.co');
    expect(resolved.paymentModeValue).toBe('live');
    expect(resolved.collectionValue).toBe('Off');
    expect(JSON.stringify(resolved)).not.toMatch(/pk_|sk_|eyJ/);
  });

  it('reads collection from the platform setting without inventing a status', () => {
    expect(collectionEnabledFromSetting({ enabled: false })).toBe(false);
    expect(collectionEnabledFromSetting({ enabled: true })).toBe(true);
    expect(collectionEnabledFromSetting({})).toBeNull();
    expect(
      resolveAppInformation({ collectionEnabled: null }).collectionValue,
    ).toBe(APP_INFO_UNAVAILABLE);
  });

  it('wires the screen to native APIs and keeps Expo Go / collection copy distinct', () => {
    const screen = source(
      'apps/worker-mobile/app/(tabs)/profile/app-information.tsx',
    );
    expect(screen).toContain("from 'expo-application'");
    expect(screen).toContain('Application.nativeApplicationVersion');
    expect(screen).toContain('Application.nativeBuildVersion');
    expect(screen).toContain('Updates.channel');
    expect(screen).not.toContain('Constants.expoConfig?.ios?.buildNumber');
    expect(screen).not.toContain('Constants.executionEnvironment');
    expect(en.profile.appInfoExpoGoBadge).toBe('Not a BridgeHive install');
    expect(en.profile.appInfoFootnote).toMatch(/Payment mode is not automatic collection/);
    expect(el.profile.appInfoRuntime).toBeTruthy();
    expect(el.profile.appInfoCollection).toBeTruthy();
  });
});
