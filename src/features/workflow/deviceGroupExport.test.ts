import {expect, it} from 'vitest';
import {defaultDecisions, resolveAt} from '../../core';
import {buildDeviceGroupExport} from './deviceGroupExport';
import {evaluateDecision, lockDecision} from './engine';
import {FLOW_STEPS, decisionStatus, decisionsForStep, emptyFlow, parseFlow, reviewKey} from './model';
import {importTransferScope} from './transferScope';

it('restores one device from an older group report and isolates its HTML values from SaaS inheritance', () => {
  const decisions = defaultDecisions();
  const html = FLOW_STEPS.find(s => s.ctx === 'html' && s.device.id === 'm320')!;
  const saas = FLOW_STEPS.find(s => s.ctx === 'admin' && s.device.id === 'm320')!;
  const other = FLOW_STEPS.find(s => s.ctx === 'html' && s.device.id === 'm360')!;
  const before = lockDecision(emptyFlow(), decisions, html, 'h1', {size:35,mode:'static'});
  const notes = {[reviewKey(other,'h1')]:'360 notu'};
  const report = buildDeviceGroupExport(emptyFlow(), decisions, {}, 'mobile','html','m320');
  const device = report.contexts.html.devices[0];
  const older = {...report, contexts:{html:{devices:[
    {...device, roles:{h1:{...device.roles.h1,fontSizePx:34,status:'approved',approvedAt:'2026-12-10T16:19:32.084Z'}}},
    {...device, id:'m360',widthPx:360},
  ]}}};
  const imported = importTransferScope(older, decisions, before, notes, {ctx:'html', family:'mobile',deviceId:'m320'});
  const flow = parseFlow(JSON.parse(JSON.stringify(imported.flow)));
  expect(decisionStatus(flow, decisions, html, 'h1')).toBe('approved');
  expect(flow.reviews[reviewKey(html,'h1')].at).toBe('2026-12-10T16:19:32.084Z');
  for (const step of [saas, other]) {
    const previous = resolveAt(decisionsForStep(before,decisions,step),step.ctx,'h1',step.device.w);
    expect(resolveAt(decisionsForStep(flow,decisions,step),step.ctx,'h1',step.device.w)).toEqual(previous);
    expect(evaluateDecision(flow,decisions,step,'h1').sources).toEqual(evaluateDecision(before,decisions,step,'h1').sources);
    expect(decisionStatus(flow,decisions,step,'h1')).toBe(decisionStatus(before,decisions,step,'h1'));
  }
  expect(imported.notes).toEqual(notes);
  expect(Object.keys(flow.deviceImports!)).toEqual([reviewKey(html,'h1')]);
});
