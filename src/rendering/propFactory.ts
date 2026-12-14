import * as THREE from 'three';
import type { MaterialFactory } from './materialFactory.ts';

export interface NeighborConnections {
  north: boolean;
  east: boolean;
  south: boolean;
  west: boolean;
}

export interface BuiltPropModel {
  root: THREE.Group;
  dispose: () => void;
}

/**
 * 디오라마용 소품(나무·화분·벤치·울타리)과 지형 모듈(돌길)을 공통 재질로 생성한다.
 */
export function buildPropOrTerrainModel(
  blueprintId: string,
  materialFactory: MaterialFactory,
  connections: NeighborConnections = {
    north: false,
    east: false,
    south: false,
    west: false
  }
): BuiltPropModel {
  const geometries: THREE.BufferGeometry[] = [];
  const track = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };

  const root = new THREE.Group();
  root.name = blueprintId;

  const woodMat = materialFactory.getCraftMaterial('wood_balsa', '#a98a67');
  const darkWoodMat = materialFactory.getCraftMaterial('wood_balsa', '#7e6247');
  const clayMat = materialFactory.getCraftMaterial('clay_matte', '#c48d79');
  const foliageMat = materialFactory.getCraftMaterial(
    'foliage_sponge',
    '#7e986c'
  );
  const stoneMat = materialFactory.getCraftMaterial('clay_matte', '#b6aca0');
  const stoneDarkMat = materialFactory.getCraftMaterial(
    'paper_kraft',
    '#8f8578'
  );

  if (blueprintId === 'tree') {
    const trunk = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.055, 0.075, 0.36, 7)),
      darkWoodMat
    );
    trunk.position.y = 0.18;
    trunk.castShadow = true;

    const crown1 = new THREE.Mesh(
      track(new THREE.DodecahedronGeometry(0.22, 0)),
      foliageMat
    );
    crown1.position.set(0, 0.44, 0);
    crown1.castShadow = true;

    const crown2 = new THREE.Mesh(
      track(new THREE.DodecahedronGeometry(0.15, 0)),
      foliageMat
    );
    crown2.position.set(0.09, 0.56, 0.05);
    crown2.castShadow = true;

    root.add(trunk, crown1, crown2);
  } else if (blueprintId === 'flowerpot') {
    const pot = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.11, 0.08, 0.14, 8)),
      clayMat
    );
    pot.position.y = 0.07;
    pot.castShadow = true;

    const bush = new THREE.Mesh(
      track(new THREE.DodecahedronGeometry(0.11, 0)),
      foliageMat
    );
    bush.position.y = 0.18;
    bush.castShadow = true;

    const flowerMat = materialFactory.getCraftMaterial('paper_card', '#f2d388');
    const flower = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.05, 0.05, 0.05)),
      flowerMat
    );
    flower.position.set(0.03, 0.27, 0.02);

    root.add(pot, bush, flower);
  } else if (blueprintId === 'bench') {
    const seat = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.42, 0.035, 0.16)),
      woodMat
    );
    seat.position.y = 0.12;
    seat.castShadow = true;

    const back = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.42, 0.14, 0.03)),
      woodMat
    );
    back.position.set(0, 0.2, -0.065);
    back.castShadow = true;

    for (const lx of [-0.16, 0.16]) {
      const leg = new THREE.Mesh(
        track(new THREE.BoxGeometry(0.04, 0.12, 0.14)),
        darkWoodMat
      );
      leg.position.set(lx, 0.06, 0);
      leg.castShadow = true;
      root.add(leg);
    }
    root.add(seat, back);
  } else if (blueprintId === 'fence_wood') {
    // 중심 기둥 + 수평 레일 (기본 가로 + 인접 셀 연결 확장)
    const centerPost = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.07, 0.26, 0.07)),
      darkWoodMat
    );
    centerPost.position.y = 0.13;
    centerPost.castShadow = true;
    root.add(centerPost);

    const addRail = (lenX: number, lenZ: number, ox: number, oz: number) => {
      for (const ry of [0.09, 0.19]) {
        const rail = new THREE.Mesh(
          track(new THREE.BoxGeometry(lenX, 0.032, lenZ)),
          woodMat
        );
        rail.position.set(ox, ry, oz);
        rail.castShadow = true;
        root.add(rail);
      }
    };

    const hasNS = connections.north || connections.south;
    const hasEW = connections.east || connections.west;
    if (!hasNS && !hasEW) {
      // 기본 단일 울타리
      for (const px of [-0.24, 0.24]) {
        const post = new THREE.Mesh(
          track(new THREE.BoxGeometry(0.06, 0.24, 0.06)),
          darkWoodMat
        );
        post.position.set(px, 0.12, 0);
        post.castShadow = true;
        root.add(post);
      }
      addRail(0.54, 0.035, 0, 0);
    } else {
      if (connections.east) addRail(0.34, 0.035, 0.17, 0);
      if (connections.west) addRail(0.34, 0.035, -0.17, 0);
      if (connections.south) addRail(0.035, 0.34, 0, 0.17);
      if (connections.north) addRail(0.035, 0.34, 0, -0.17);
    }
  } else if (blueprintId === 'road_stone') {
    // 종이/점토 기반 돌길 타일 + 인접 셀 연결 암(arm)
    const baseTile = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.64, 0.025, 0.64)),
      stoneDarkMat
    );
    baseTile.position.y = 0.012;
    baseTile.receiveShadow = true;
    root.add(baseTile);

    const centerStone = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.42, 0.036, 0.42)),
      stoneMat
    );
    centerStone.position.y = 0.02;
    centerStone.receiveShadow = true;
    root.add(centerStone);

    const addArm = (w: number, d: number, ox: number, oz: number) => {
      const arm = new THREE.Mesh(
        track(new THREE.BoxGeometry(w, 0.035, d)),
        stoneMat
      );
      arm.position.set(ox, 0.02, oz);
      arm.receiveShadow = true;
      root.add(arm);
    };

    if (connections.north) addArm(0.4, 0.16, 0, -0.26);
    if (connections.south) addArm(0.4, 0.16, 0, 0.26);
    if (connections.east) addArm(0.16, 0.4, 0.26, 0);
    if (connections.west) addArm(0.16, 0.4, -0.26, 0);
  } else if (blueprintId === 'streetlamp') {
    const ironMat = materialFactory.getCraftMaterial('clay_matte', '#4e4842');
    const glowMat = materialFactory.getCraftMaterial('paper_card', '#f7e5ab');

    const plinth = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.065, 0.085, 0.08, 8)),
      ironMat
    );
    plinth.position.y = 0.04;
    plinth.castShadow = true;

    const pole = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.025, 0.036, 0.56, 8)),
      ironMat
    );
    pole.position.y = 0.34;
    pole.castShadow = true;

    const arm = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.16, 0.028, 0.028)),
      ironMat
    );
    arm.position.set(0.07, 0.61, 0);
    arm.castShadow = true;

    const lantern = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.065, 0.05, 0.11, 6)),
      glowMat
    );
    lantern.position.set(0.13, 0.54, 0);

    const cap = new THREE.Mesh(
      track(new THREE.ConeGeometry(0.085, 0.055, 6)),
      ironMat
    );
    cap.position.set(0.13, 0.62, 0);
    cap.castShadow = true;

    root.add(plinth, pole, arm, lantern, cap);
  } else if (blueprintId === 'outdoor_table') {
    const linenMat = materialFactory.getCraftMaterial('fabric_linen', '#ebe3d3');
    const cupMat = materialFactory.getCraftMaterial('clay_matte', '#f4efe6');

    const pedestal = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.032, 0.065, 0.18, 8)),
      darkWoodMat
    );
    pedestal.position.y = 0.09;
    pedestal.castShadow = true;

    const tableTop = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.19, 0.19, 0.028, 10)),
      woodMat
    );
    tableTop.position.y = 0.19;
    tableTop.castShadow = true;

    const cloth = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.22, 0.014, 0.14)),
      linenMat
    );
    cloth.position.y = 0.21;

    const cup = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.028, 0.022, 0.036, 8)),
      cupMat
    );
    cup.position.set(-0.04, 0.23, 0.01);

    root.add(pedestal, tableTop, cloth, cup);

    for (const sx of [-0.24, 0.24]) {
      const stoolLeg = new THREE.Mesh(
        track(new THREE.CylinderGeometry(0.02, 0.03, 0.11, 6)),
        darkWoodMat
      );
      stoolLeg.position.set(sx, 0.055, 0);
      stoolLeg.castShadow = true;

      const stoolSeat = new THREE.Mesh(
        track(new THREE.CylinderGeometry(0.065, 0.065, 0.022, 8)),
        woodMat
      );
      stoolSeat.position.set(sx, 0.12, 0);
      stoolSeat.castShadow = true;

      root.add(stoolLeg, stoolSeat);
    }
  }

  return {
    root,
    dispose: () => {
      for (const g of geometries) {
        g.dispose();
      }
    }
  };
}
