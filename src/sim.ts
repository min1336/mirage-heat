/**
 * Public surface of the simulation for tests and tooling.
 * Everything here is DOM-free and deterministic for a given seed.
 */
export { Rng, hashSeed } from './core/rng';
export * as M from './core/math';
export { buildCity, CITY_GRID, CITY_SPACING, CITY_ROAD, nodePos, blockAt, districtAt, streetName, isOnRoad, randomRoadPoint, snapToRoad } from './world/city';
export { StaticIndex } from './world/collision';
export { Vehicle, CAR_SPECS, specByKey, collideVehicles, steerToward } from './game/vehicle';
export { createTraffic, createPeds, updatePeds, pedPosition, TRAFFIC_COLORS } from './world/traffic';
export { Cop, updateCop, planRoadblock, COP_SPEC } from './game/police';
export { MissionRunner, buildRunPlan, RUN_MISSIONS } from './game/missions';
export { Director } from './game/director';
export { PersonaEngine } from './ai/dialogue';
export { llmLine, DEFAULT_LLM } from './ai/llm';
export { World } from './game/world';
export { rankFor, loadSave, writeSave, DEFAULT_SAVE } from './game/progress';
export type * from './types';
