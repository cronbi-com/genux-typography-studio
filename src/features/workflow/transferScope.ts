import {
  CONTEXT_IDS, DEVICE_GROUP_FORMAT, EXPORT_KEYS, PROPS, enforceRole, eqProp, isObj, resolveAt, sizeAt,
  type ContextId, type Decisions, type RoleOverrides,
} from '../../core';
import { lockDecision } from './engine';
import { approve, decisionsForStep, isReviewed, parseFlow, FAMILY_LABEL, FLOW_STEPS, reviewKey, type Family, type FlowState, type FlowStep } from './model';
import { prepareWorkflowImport } from './persistence';

export interface TransferScope { ctx: ContextId; family: Family; deviceId?: string }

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
    return transferScopes.filter(scope => scope.family === data.family).flatMap(scope =>
      reportDevices(contexts[scope.ctx]).flatMap(device => isObj(device) && typeof device.id === 'string' &&
        FLOW_STEPS.some(step => step.ctx === scope.ctx && step.family === scope.family && step.device.id === device.id && step.device.w === device.widthPx)
          ? [{...scope, deviceId:device.id}] : []));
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

function importDeviceReport(data: Record<string, unknown>, decisions: Decisions, flow: FlowState, notes: Record<string,string>, scope: TransferScope, steps: FlowStep[]) {
  const contexts = reportContexts(data);
  const device = reportDevices(contexts[scope.ctx]).find(item => isObj(item) && item.id === scope.deviceId && item.widthPx === steps[0]?.device.w);
  if (data.family !== scope.family || !isObj(device) || !isObj(device.roles)) throw new Error('Dosyada seçilen ürün ve cihaz yok.');

  const profiles = {...flow.profiles}, reviews = {...flow.reviews}, entries = {...flow.engine?.entries};
  const deviceImports = {...flow.deviceImports}, nextNotes = {...notes};
  const approvals: {step:FlowStep; role:string; at:Date; reason?:string}[] = [];
  const sourceReviews: Record<string,unknown> = {};
  let imported = 0;
  for (const step of steps) {
    const local = decisionsForStep(flow, decisions, step);
    for (const role of step.roles) {
      const raw = device.roles[role], patch = reportRole(raw);
      if (!isObj(raw) || !patch) continue;
      const key = reviewKey(step, role);
      const oldImport = flow.deviceImports?.[key];
      const inheritedProfile = oldImport ? oldImport.inheritedProfile : flow.profiles?.[key];
      const status = raw.status === 'auto' || raw.status === 'draft' || raw.status === 'stale' ? raw.status : 'manual';
      deviceImports[key] = {status, ...(scope.ctx === 'html' && inheritedProfile && {inheritedProfile})};
      profiles[key] = enforceRole(role, {...resolveAt(local, scope.ctx, role, step.device.w), ...patch});
      delete entries[key];
      delete reviews[key];
      if (typeof raw.note === 'string') nextNotes[key] = raw.note;
      else delete nextNotes[key];
      if (raw.status === 'approved') {
        if (typeof raw.approvedAt !== 'string' || !Number.isFinite(Date.parse(raw.approvedAt))) throw new Error('Onay tarihi eksik veya geçersiz: ' + role);
        if (raw.review !== undefined) sourceReviews[key] = raw.review;
        deviceImports[key].reviewAt = new Date(raw.approvedAt).toISOString();
        approvals.push({step, role, at:new Date(raw.approvedAt), reason:typeof raw.approvalReason === 'string' ? raw.approvalReason : undefined});
      }
      imported++;
    }
  }
  if (!imported) throw new Error('Dosyada bu cihaz için aktarılabilir karar yok.');
  const validated = parseFlow({version:1, reviews:sourceReviews}).reviews;
  for (const [key, raw] of Object.entries(sourceReviews)) {
    const review = validated[key];
    if (!review || !isObj(raw)) throw new Error('Dosyadaki onay kaydı geçersiz.');
    // Preserve the original scaling inputs; the report rounds the displayed size to a pixel.
    const {size, max, mode, sizes, gr, em} = review.values;
    const values = {...review.values, ...profiles[key], size, max, mode, sizes, gr, em};
    if (!PROPS.every(prop => eqProp(prop, values[prop], review.values[prop]))) throw new Error('Tipografi değerleri onay kaydıyla eşleşmiyor.');
    profiles[key] = values;
    reviews[key] = review;
  }
  let nextFlow: FlowState = {...flow, profiles, reviews, deviceImports, engine:{version:1, entries}};
  // Validate approvals after every role is in place so heading relationships use the imported values.
  for (const {step, role, at, reason} of approvals) {
    const key = reviewKey(step, role);
    if (validated[key]) {
      const source = validated[key];
      const shown = device.roles[role];
      const effective = decisionsForStep(nextFlow, decisions, step);
      const px = Math.round(sizeAt(resolveAt(effective, step.ctx, role, step.device.w), effective.contexts[step.ctx].settings, role, step.device.w));
      if (!isObj(shown) || shown.fontSizePx !== px || px !== source.appliedFontSizePx || source.at !== at.toISOString()) throw new Error(role + ' onayı cihaz değerleriyle eşleşmiyor.');
      if (isReviewed(nextFlow, decisions, step, role)) continue;
    }
    const before = nextFlow;
    nextFlow = approve(nextFlow, decisions, step, role, at, {reason});
    if (nextFlow === before || !isReviewed(nextFlow, decisions, step, role)) throw new Error(role + ' onayı mevcut tipografi kurallarına uymuyor.');
  }
  return {flow:nextFlow, notes:nextNotes, imported};
}

/** Import resolved typography into the exact workflow profiles. Shared core settings stay local. */
export function importTransferScope(data: unknown, decisions: Decisions, flow: FlowState, notes: Record<string, string>, scope: TransferScope) {
  if (!isObj(data)) throw new Error('JSON nesnesi bekleniyordu.');
  const steps = FLOW_STEPS.filter(step => step.ctx === scope.ctx && step.family === scope.family && (!scope.deviceId || step.device.id === scope.deviceId));
  if (data.format === DEVICE_GROUP_FORMAT) return importDeviceReport(data, decisions, flow, notes, scope, steps);
  const context = isObj(data.contexts) ? data.contexts[scope.ctx] : undefined;
  const sourceRoles = isObj(context) ? context.roles : data.roles;
  const incoming = prepareWorkflowImport(data, decisions, {...flow, cursor:steps[0]?.key ?? flow.cursor}, notes, true);

  const nextNotes = {...notes};
  let nextFlow = flow;
  let imported = 0;
  for (const step of steps) {
    const effective = decisionsForStep(incoming.flow, incoming.decisions, step);
    const local = decisionsForStep(flow, decisions, step);
    for (const role of step.roles) {
      const key = reviewKey(step, role);
      if (!(isObj(sourceRoles) && isObj(sourceRoles[role])) && !incoming.flow.profiles?.[key]) continue;
      const values = resolveAt(effective, step.ctx, role, step.device.w);
      const patch = {...values, ...staticSize(Math.round(sizeAt(values, effective.contexts[step.ctx].settings, role, step.device.w)))};
      const current = resolveAt(local, step.ctx, role, step.device.w);
      const displayed = {...current, ...staticSize(Math.round(sizeAt(current, local.contexts[step.ctx].settings, role, step.device.w)))};
      const importedRole = enforceRole(role, {...current, ...patch});
      if (PROPS.some(prop => !eqProp(prop, displayed[prop], importedRole[prop]))) {
        nextFlow = lockDecision(nextFlow, decisions, step, role, patch);
      }
      const note = incoming.notes[key];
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
