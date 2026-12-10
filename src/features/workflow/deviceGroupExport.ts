import { CONTEXTS, DEVICE_GROUP_FORMAT, FONT_STACK, ROLE, resolveAt, sizeAt, type ContextId, type Decisions } from '../../core';
import { FAMILY_LABEL, FLOW_STEPS, WORKFLOW_DEVICES, decisionStatus, decisionsForStep, reviewKey, type Family, type FlowState } from './model';

export function buildDeviceGroupExport(flow: FlowState, decisions: Decisions, notes: Record<string, string>, family: Family, context: ContextId, deviceId: string) {
  const devices = WORKFLOW_DEVICES.filter(item => item.family === family && item.device.id === deviceId);
  const steps = FLOW_STEPS.filter(step => step.family === family && step.ctx === context);
  const contexts = Object.fromEntries(CONTEXTS.filter(({id}) => id === context).map(({id: ctx, name}) => [ctx, {
    label: name,
    devices: devices.map(({device}) => {
      const roles = Object.fromEntries(steps.filter(step => step.ctx === ctx && step.device.id === device.id).flatMap(step => {
        const effective = decisionsForStep(flow, decisions, step);
        return step.roles.map(role => {
          const key = reviewKey(step, role);
          const values = resolveAt(effective, ctx, role, device.w);
          const status = decisionStatus(flow, decisions, step, role);
          const approval = flow.reviews[key];
          return [role, {
            label: ROLE[role].label,
            group: step.label,
            fontSizePx: Math.round(sizeAt(values, effective.contexts[ctx].settings, role, device.w)),
            fontFamily: values.ff,
            fontWeight: values.w,
            fontStyle: values.fst,
            lineHeight: values.lh,
            letterSpacingEm: values.ls,
            wordSpacingEm: values.ws,
            color: values.c,
            textTransform: values.tt,
            textDecoration: values.td,
            numeric: values.num,
            textAlign: values.ta,
            textWrap: values.wrap,
            maxWidthCh: values.mw || null,
            lineClamp: values.clamp || null,
            spaceBeforeEm: values.mt,
            spaceAfterEm: values.mb,
            status,
            ...(notes[key] !== undefined && {note: notes[key]}),
            ...(approval && status === 'approved' && {approvedAt: approval.at, approvalReason: approval.reason, review: approval}),
          }] as const;
        });
      }));
      return {id: device.id, label: device.name, widthPx: device.w, heightPx: device.h, roles};
    }),
  }]));
  return {
    format: DEVICE_GROUP_FORMAT,
    version: 1,
    exportedAt: new Date().toISOString(),
    family,
    familyLabel: FAMILY_LABEL[family],
    fonts: FONT_STACK,
    contexts,
  };
}
