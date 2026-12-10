import { Alert, Group, SegmentedControl } from '@mantine/core';
import { useEffect, useState } from 'react';
import { contextLabel, ROLE } from '../../core';
import { GroupPreview } from './GroupPreview';
import { FAMILY_LABEL, FLOW_STEPS } from './model';
import { orientedViewport } from './orientation';
import { readPreviewSnapshot, type PreviewPanel } from './previewSession';
import { previewModes, previewPlacements, SelectedPreview } from './SelectedPreview';
import classes from './Workflow.module.scss';

export function PreviewTab({panel}: {panel: PreviewPanel}) {
  const [initial] = useState(readPreviewSnapshot);
  const [snapshot, setSnapshot] = useState(initial?.snapshot);
  useEffect(() => {
    if (!initial?.channel) return;
    const channel = new BroadcastChannel(initial.channel);
    const viewer = crypto.randomUUID();
    const subscribe = () => channel.postMessage({type:'subscribe', viewer});
    const unsubscribe = () => channel.postMessage({type:'unsubscribe', viewer});
    channel.onmessage = ({data}) => {
      if (data === 'publisher-ready') subscribe();
      else if (data?.stepKey) setSnapshot(data);
    };
    window.addEventListener('pageshow', subscribe);
    window.addEventListener('pagehide', unsubscribe);
    subscribe();
    return () => {
      window.removeEventListener('pageshow', subscribe);
      window.removeEventListener('pagehide', unsubscribe);
      unsubscribe();
      channel.close();
    };
  }, [initial]);
  const [localPlacement, setLocalPlacement] = useState<string>();
  const [mode, setMode] = useState<string>();
  const step = FLOW_STEPS.find(item => item.key === snapshot?.stepKey);
  const heading = panel==='role' ? ROLE[snapshot?.role ?? '']?.label : step?.label;
  useEffect(() => {
    if (heading) document.title = `${heading} · GenUX önizleme`;
  }, [heading]);
  if (!step || !snapshot || !step.roles.includes(snapshot.role) || !snapshot.decisions?.contexts?.[step.ctx]) {
    return <div className={classes.previewTab}><Alert title="Önizleme bulunamadı">Önizlemeyi karar akışı ekranından yeniden aç.</Alert></div>;
  }
  const {decisions, role, scheme, orientation, placement} = snapshot;
  const viewport = orientedViewport(step.device, orientation);
  const activeMode = mode ?? snapshot.mode;
  return (
    <div className={classes.previewTab} data-theme={scheme}>
      <header className={classes.previewTabToolbar}>
        <div className={classes.previewTabHeading}>
          <h1>{heading}</h1>
          <p className={classes.muted}>{contextLabel(step.ctx)} / {FAMILY_LABEL[step.family]} / {viewport.width} × {viewport.height} px</p>
        </div>
        {panel==='role' && <Group className={classes.previewTabOptions} gap="sm">
          <SegmentedControl aria-label="Kullanım konumu" value={activeMode==='content' ? localPlacement ?? placement : ''}
            onChange={value=>{setLocalPlacement(value);setMode('content');}}
            data={previewPlacements}/>
          <SegmentedControl aria-label="Seçili ekran görünümü" value={activeMode} onChange={setMode}
            data={previewModes}/>
        </Group>}
      </header>
      {panel==='role'
        ? <SelectedPreview step={step} decisions={decisions} id={role} zoom="actual" scheme={scheme} orientation={orientation}
            placement={localPlacement ?? placement} mode={activeMode} framed={false}/>
        : <GroupPreview device={step.device} zoom="actual" decisions={decisions} ctx={step.ctx} roles={step.roles}
            selected={role} width={step.device.w} viewportWidth={viewport.width} viewportHeight={viewport.height}
            landscape={viewport.landscape} scheme={scheme} framed={false}/>}
    </div>
  );
}
