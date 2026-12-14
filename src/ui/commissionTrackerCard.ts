import { checkSelectionMatchesCommission } from '../domain/economyTransactions.ts';
import type {
  BlueprintDef,
  ColorDef,
  CommissionDef,
  MaterialDef,
  PartSelection
} from '../domain/types.ts';

export function buildCommissionTrackerCard(params: {
  commission: CommissionDef;
  blueprintId: string;
  selections: Record<string, PartSelection>;
  blueprintsById: Record<string, BlueprintDef>;
  materialsById: Record<string, MaterialDef>;
  colorsById: Record<string, ColorDef>;
  onClear?: () => void;
  onJumpToBlueprint?: (blueprintId: string) => void;
}): HTMLElement {
  const {
    commission,
    blueprintId,
    selections,
    blueprintsById,
    materialsById,
    colorsById,
    onClear,
    onJumpToBlueprint
  } = params;

  const match = checkSelectionMatchesCommission(
    blueprintId,
    selections,
    commission,
    blueprintsById,
    materialsById,
    colorsById
  );

  const box = document.createElement('div');
  box.className = 'info-box';
  box.style.background = match.matches ? '#eaf0e5' : '#fbf4e6';
  box.style.borderColor = match.matches ? '#5c7053' : '#c1a36d';

  const header = document.createElement('div');
  header.style.display = 'flex';
  header.style.justifyContent = 'space-between';
  header.style.alignItems = 'center';
  header.style.gap = '6px';
  header.innerHTML = `<h3 style="margin:0;">진행 의뢰: ${commission.title}</h3>
    <span class="status-tag ${match.matches ? 'ok' : ''}">${match.matches ? '사양 일치 ✓' : `${commission.rewardGold} G`}</span>`;
  box.append(header);

  const list = document.createElement('div');
  list.className = 'req-list';
  list.style.marginTop = '6px';
  for (const chk of match.checks) {
    const row = document.createElement('div');
    row.className = chk.ok ? 'req-row' : 'req-row is-short';
    row.style.padding = '4px 7px';
    row.style.fontSize = '0.78rem';
    row.innerHTML = `<span>${chk.label}</span><span class="status-tag ${chk.ok ? 'ok' : 'short'}">${chk.ok ? '✓' : '미일치'}</span>`;
    list.append(row);
  }
  box.append(list);

  if (onJumpToBlueprint || onClear) {
    const row = document.createElement('div');
    row.className = 'option-row';
    row.style.marginTop = '8px';

    if (onJumpToBlueprint) {
      const goBtn = document.createElement('button');
      goBtn.type = 'button';
      goBtn.className = 'btn btn-primary';
      goBtn.style.minHeight = '34px';
      goBtn.style.fontSize = '0.8rem';
      goBtn.textContent = '의뢰 도안 제작하기';
      goBtn.addEventListener('click', () =>
        onJumpToBlueprint(commission.blueprintId)
      );
      row.append(goBtn);
    }

    if (onClear) {
      const clearBtn = document.createElement('button');
      clearBtn.type = 'button';
      clearBtn.className = 'btn btn-secondary';
      clearBtn.style.minHeight = '34px';
      clearBtn.style.fontSize = '0.8rem';
      clearBtn.textContent = '목표 해제';
      clearBtn.addEventListener('click', onClear);
      row.append(clearBtn);
    }

    box.append(row);
  }

  return box;
}
