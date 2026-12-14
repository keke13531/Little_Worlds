import { P0_TEST_CONFIG } from '../config/testConfig.ts';
import { BLUEPRINTS_BY_ID } from '../data/blueprints.ts';
import { isSafeNonNegativeInt } from '../domain/craftRules.ts';
import { createInitialCommissionsState } from '../domain/craftTransactions.ts';
import type { SaveState } from '../domain/types.ts';

export const SAVE_STORAGE_KEY = 'little_worlds_p0_save_v1';
export const CURRENT_SCHEMA_VERSION = 5;

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export type LoadSaveResult =
  | { status: 'empty' }
  | { status: 'ok'; state: SaveState }
  | { status: 'corrupted'; message: string };

export type WriteSaveResult =
  | { ok: true }
  | { ok: false; reason: 'stale_tab' | 'storage_error'; message: string };

function isRecord(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

function validateCommonCore(raw: Record<string, unknown>): boolean {
  if (!isSafeNonNegativeInt(raw['revision']) || (raw['revision'] as number) < 1) {
    return false;
  }
  if (!isSafeNonNegativeInt(raw['gold'])) return false;
  if (!isSafeNonNegativeInt(raw['reputation'])) return false;

  if (!isRecord(raw['inventory'])) return false;
  for (const qty of Object.values(raw['inventory'])) {
    if (!isSafeNonNegativeInt(qty)) return false;
  }

  if (!Array.isArray(raw['unlockedBlueprintIds'])) return false;
  if (!Array.isArray(raw['masteredBlueprintIds'])) return false;
  if (!isRecord(raw['items']) || !isRecord(raw['collection'])) return false;
  if (!isRecord(raw['workshop']) || !isRecord(raw['settings'])) return false;

  const session = raw['craftSession'];
  if (session !== null) {
    if (!isRecord(session)) return false;
    if (
      typeof session['id'] !== 'string' ||
      typeof session['blueprintId'] !== 'string'
    ) {
      return false;
    }
    if (!isRecord(session['reserved'])) return false;
    for (const [matId, resQty] of Object.entries(session['reserved'])) {
      if (!isSafeNonNegativeInt(resQty)) return false;
      const owned = (raw['inventory'] as Record<string, unknown>)[matId];
      if (!isSafeNonNegativeInt(owned) || owned < resQty) {
        return false;
      }
    }
  }

  return true;
}

export function validateSaveStateShape(raw: unknown): raw is SaveState {
  if (!isRecord(raw)) return false;
  if (raw['schemaVersion'] !== CURRENT_SCHEMA_VERSION) return false;
  if (!validateCommonCore(raw)) return false;
  if (!isRecord(raw['commissions'])) return false;
  if (!isRecord(raw['placements'])) return false;
  if (!Array.isArray(raw['customColors'])) return false;
  if (!Array.isArray(raw['customMaterials'])) return false;
  if (!Array.isArray(raw['savedScenes'])) return false;
  if (!Array.isArray(raw['claimedExhibitionIds'])) return false;
  if (typeof raw['onboardingDismissed'] !== 'boolean') return false;
  return true;
}

/**
 * 저장 스키마 버전 마이그레이션: v1~v4 저장을 v5(감상 장면·전시 보상·사운드 설정 포함)로 유실 없이 업그레이드한다.
 */
export function migrateSaveData(raw: unknown): SaveState | null {
  if (!isRecord(raw)) return null;

  const ver = raw['schemaVersion'];
  if (ver === 1 || ver === 2 || ver === 3 || ver === 4) {
    if (!validateCommonCore(raw)) return null;
    if (ver >= 2 && !isRecord(raw['commissions'])) return null;
    if (ver >= 3 && !isRecord(raw['placements'])) return null;
    if (ver === 4 && (!Array.isArray(raw['customColors']) || !Array.isArray(raw['customMaterials']))) {
      return null;
    }

    const legacy = raw as unknown as SaveState;
    const mergedInventory = { ...legacy.inventory };
    for (const [matId, starterQty] of Object.entries(
      P0_TEST_CONFIG.initialInventorySufficient
    )) {
      if (mergedInventory[matId] === undefined) {
        mergedInventory[matId] = starterQty;
      }
    }

    const upgradedItems: SaveState['items'] = {};
    for (const [itemId, item] of Object.entries(legacy.items)) {
      const bp = BLUEPRINTS_BY_ID[item.blueprintId];
      const fallbackPrice =
        (bp?.baseSalePrice ?? 290) +
        (item.finishSelections?.finishOptionId ? 20 : 0);
      upgradedItems[itemId] = {
        ...item,
        salePrice:
          typeof item.salePrice === 'number' ? item.salePrice : fallbackPrice
      };
    }

    const upgradedCollection: SaveState['collection'] = {};
    for (const [k, rec] of Object.entries(legacy.collection)) {
      upgradedCollection[k] = {
        ...rec,
        kind: rec.kind ?? 'blueprint'
      };
    }

    const defaults = createInitialCommissionsState();
    const existingComms = isRecord(raw['commissions'])
      ? legacy.commissions
      : {};
    const mergedSettings = {
      ...P0_TEST_CONFIG.defaultSettings,
      ...legacy.settings
    };

    return {
      ...legacy,
      schemaVersion: CURRENT_SCHEMA_VERSION,
      gold: ver === 1 && legacy.gold === 0 ? P0_TEST_CONFIG.initialGold : legacy.gold,
      inventory: mergedInventory,
      items: upgradedItems,
      collection: upgradedCollection,
      commissions: { ...defaults, ...existingComms },
      activeCommissionId:
        typeof raw['activeCommissionId'] === 'string'
          ? raw['activeCommissionId']
          : null,
      placements: isRecord(raw['placements']) ? legacy.placements : {},
      customColors: Array.isArray(raw['customColors'])
        ? legacy.customColors
        : [],
      customMaterials: Array.isArray(raw['customMaterials'])
        ? legacy.customMaterials
        : [],
      savedScenes: Array.isArray(raw['savedScenes']) ? legacy.savedScenes : [],
      claimedExhibitionIds: Array.isArray(raw['claimedExhibitionIds'])
        ? legacy.claimedExhibitionIds
        : [],
      settings: mergedSettings,
      onboardingDismissed:
        typeof raw['onboardingDismissed'] === 'boolean'
          ? raw['onboardingDismissed']
          : false
    };
  }

  if (ver === CURRENT_SCHEMA_VERSION) {
    if (!validateSaveStateShape(raw)) return null;
    const state = raw as SaveState;
    const defaults = createInitialCommissionsState();
    return {
      ...state,
      settings: {
        ...P0_TEST_CONFIG.defaultSettings,
        ...state.settings
      },
      activeCommissionId:
        typeof raw['activeCommissionId'] === 'string'
          ? raw['activeCommissionId']
          : null,
      commissions: { ...defaults, ...state.commissions }
    };
  }

  return null;
}

export function loadSaveState(storage: StorageLike): LoadSaveResult {
  let rawText: string | null = null;
  try {
    rawText = storage.getItem(SAVE_STORAGE_KEY);
  } catch {
    return {
      status: 'corrupted',
      message: '브라우저 저장소에 접근할 수 없습니다.'
    };
  }

  if (rawText === null) {
    return { status: 'empty' };
  }

  try {
    const parsed: unknown = JSON.parse(rawText);
    const migrated = migrateSaveData(parsed);
    if (!migrated) {
      return {
        status: 'corrupted',
        message: '저장 데이터 형식이 손상되었거나 지원하지 않는 버전입니다.'
      };
    }
    return { status: 'ok', state: migrated };
  } catch {
    return {
      status: 'corrupted',
      message: '저장 데이터를 읽는 중 JSON 파싱 오류가 발생했습니다.'
    };
  }
}

export function persistSaveState(
  storage: StorageLike,
  nextState: SaveState,
  previousKnownRevision: number
): WriteSaveResult {
  if (!validateSaveStateShape(nextState)) {
    return {
      ok: false,
      reason: 'storage_error',
      message: '저장 데이터 무결성 검증에 실패해 기록하지 않았습니다.'
    };
  }

  try {
    const existingRaw = storage.getItem(SAVE_STORAGE_KEY);
    if (existingRaw !== null) {
      const parsed: unknown = JSON.parse(existingRaw);
      if (isRecord(parsed) && isSafeNonNegativeInt(parsed['revision'])) {
        if ((parsed['revision'] as number) > previousKnownRevision) {
          return {
            ok: false,
            reason: 'stale_tab',
            message:
              '다른 탭에서 더 최신 상태가 저장되어 현재 탭의 덮어쓰기를 차단했습니다. 새로고침하여 최신 상태를 불러오세요.'
          };
        }
      }
    }
  } catch {
    return {
      ok: false,
      reason: 'storage_error',
      message: '기존 저장 데이터가 손상된 상태여서 자동으로 덮어쓰지 않았습니다.'
    };
  }

  try {
    const json = JSON.stringify(nextState);
    storage.setItem(SAVE_STORAGE_KEY, json);
    return { ok: true };
  } catch (err) {
    const detail = err instanceof Error ? err.message : '저장 공간 오류';
    return {
      ok: false,
      reason: 'storage_error',
      message: `저장에 실패했습니다 (${detail}). 기존 상태는 메모리에 유지됩니다.`
    };
  }
}

export function clearSaveState(storage: StorageLike): boolean {
  try {
    storage.removeItem(SAVE_STORAGE_KEY);
    return true;
  } catch {
    return false;
  }
}
