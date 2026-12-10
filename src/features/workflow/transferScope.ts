import {
  CONTEXT_IDS, DEVICE_GROUP_FORMAT, EXPORT_KEYS, PROPS, enforceRole, eqProp, isObj, resolveAt, sizeAt,
  type ContextId, type Decisions, type RoleOverrides,
} from '../../core';
import { lockDecision } from './engine';
import { decisionsForStep, FAMILY_LABEL, FLOW_STEPS, reviewKey, type Family, type FlowState } from './model';
import { prepareWorkflowImport } from './persistence';

export interface TransferScope { ctx: ContextId; family: Family }

export const transferScopes = CONTEXT_IDS.flatMap(ctx =>
  (Object.keys(FAMILY_LABEL) as Family[]).map(family => ({ctx, family})),
);

export function chooseScope(scopes: TransferScope[], preferred: TransferScope) {
  return scopes.find(scope => scope.ctx === preferred.ctx && scope.family === preferred.family)
    ?? scopes.find(scope => scope.ctx === preferred.ctx)
    ?? scopes[0];
}

function reportContexts(data: Record<string, unknown>) {
  if (data.version !== 1 || !isObj(data.contexts) || typeof data.family !== 'string' || !Object.hasOwn(FAMILY_LABEL, data.family)) {
    throw new Error('Cihaz grubu JSON biçimi tanınmadı.');
  }
  return data.contexts;
}

function reportDevices(context: unknown): unknown[] {
  return isObj(context) && Array.isArray(context.devices) ? context.devices : [];
}

export function availableTransferScopes(data: unknown, current: TransferScope) {
  if (!isObj(data)) throw new Error('JSON nesnesi bekleniyordu.');
  if (data.format === DEVICE_GROUP_FORMAT) {
    const contexts = reportContexts(data);
    return transferScopes.filter(({ctx, family}) => family === data.family && reportDevices(contexts[ctx]).length > 0);
  }
  const contexts = data.contexts;
  return transferScopes.filter(({ctx}) => isObj(contexts) ? isObj(contexts[ctx]) : ctx === current.ctx && isObj(data.roles));
}

const staticSize = (size: number) => ({
  size, max:size, mode:'static' as const, sizes:null, gr:1,
});

function reportRole(raw: unknown): RoleOverrides | undefined {
  if (!isObj(raw) || typeof raw.fontSizePx !== 'number' || !Number.isFinite(raw.fontSizePx)) return undefined;
  const fields = Object.entries(EXPORT_KEYS).flatMap(([prop, label]) =>
    prop !== 'gr' && Object.hasOwn(raw, label) ? [[prop, raw[label] ?? 0]] : [],
  );
  return {
    ...Object.fromEntries(fields),
    ...staticSize(raw.fontSizePx),
    ...(isObj(raw.color) && {c:raw.color as unknown as RoleOverrides['c']}),
  };
}

/** Import resolved typography into the exact workflow profiles. Shared core settings stay local. */
export function importTransferScope(data: unknown, decisions: Decisions, flow: FlowState, notes: Record<string, string>, scope: TransferScope) {
  if (!isObj(data)) throw new Error('JSON nesnesi bekleniyordu.');
  const steps = FLOW_STEPS.filter(step => step.ctx === scope.ctx && step.family === scope.family);
  const report = data.format === DEVICE_GROUP_FORMAT;
  const contexts = report ? reportContexts(data) : data.contexts;
  const context = isObj(contexts) ? contexts[scope.ctx] : undefined;
  const devices = report ? reportDevices(context) : [];
  const sourceRoles = isObj(context) ? context.roles : data.roles;
  const incoming = report ? undefined : prepareWorkflowImport(
    data, decisions, {...flow, cursor:steps[0]?.key ?? flow.cursor}, notes, true,
  );
  if (report && data.family !== scope.family) throw new Error('Dosyada seçilen cihaz grubu yok.');

  const nextNotes = {...notes};
  let nextFlow = flow;
  let imported = 0;
  for (const step of steps) {
    const device = devices.find(device => isObj(device) && device.id === step.device.id && device.widthPx === step.device.w);
    const deviceRoles = isObj(device) && isObj(device.roles) ? device.roles : undefined;
    const effective = incoming && decisionsForStep(incoming.flow, incoming.decisions, step);
    const local = decisionsForStep(flow, decisions, step);
    for (const role of step.roles) {
      const key = reviewKey(step, role);
      const raw = deviceRoles?.[role];
      let patch = reportRole(raw);
      if (effective && incoming && ((isObj(sourceRoles) && isObj(sourceRoles[role])) || incoming.flow.profiles?.[key])) {
        const values = resolveAt(effective, step.ctx, role, step.device.w);
        patch = {...values, ...staticSize(Math.round(sizeAt(values, effective.contexts[step.ctx].settings, role, step.device.w)))};
      }
      if (!patch) continue;
      const current = resolveAt(local, step.ctx, role, step.device.w);
      const displayed = {...current, ...staticSize(Math.round(sizeAt(current, local.contexts[step.ctx].settings, role, step.device.w)))};
      const importedRole = enforceRole(role, {...current, ...patch});
      if (PROPS.some(prop => !eqProp(prop, displayed[prop], importedRole[prop]))) {
        nextFlow = lockDecision(nextFlow, decisions, step, role, patch);
      }
      const note = isObj(raw) ? raw.note : incoming?.notes[key];
      if (typeof note === 'string') nextNotes[key] = note;
      imported++;
    }
  }
  if (!imported) throw new Error('Dosyada seçilen kapsam için aktarılabilir karar yok.');
  const current = FLOW_STEPS.find(step => step.key === flow.cursor);
  if (current?.ctx !== scope.ctx || current.family !== scope.family) {
    nextFlow = {...nextFlow, cursor:steps[0].key, role:steps[0].roles[0]};
  }
  return {flow:nextFlow, notes:nextNotes, imported};
}
