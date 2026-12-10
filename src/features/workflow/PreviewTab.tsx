import { Alert, Button, Group } from '@mantine/core';
import { useEffect, useState } from 'react';
import { contextLabel, ROLE } from '../../core';
import { GroupPreview } from './GroupPreview';
import { FAMILY_LABEL, FLOW_STEPS } from './model';
import { orientedViewport } from './orientation';
import { readPreviewSnapshot, type PreviewPanel } from './previewSession';
import { SelectedPreview } from './SelectedPreview';
import classes from './Workflow.module.scss';

export function PreviewTab({panel}: {panel: PreviewPanel}) {
  const [initial] = useState(readPreviewSnapshot);
  const [snapshot, setSnapshot] = useState(initial?.snapshot);
  useEffect(() => {
    if (!initial?.channel) return;
    const channel = new BroadcastChannel(initial.channel);
    channel.onmessage = event => {
      if (event.data && typeof event.data === 'object') setSnapshot(event.data);
    };
    channel.postMessage('request');
    return () => channel.close();
  }, [initial]);
  const [zoom, setZoom] = useState<'fit' | 'actual'>('fit');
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
  return (
    <div className={classes.previewTab} data-theme={scheme}>
      <Group justify="space-between">
        <div className={classes.previewTabHeading}>
          <h1>{heading}</h1>
          <p className={classes.muted}>{contextLabel(step.ctx)} / {FAMILY_LABEL[step.family]} / {step.device.w} px</p>
        </div>
        <Button variant="default" onClick={()=>setZoom(zoom==='fit'?'actual':'fit')}>{zoom==='fit'?'%100 göster':'Çerçeveye sığdır'}</Button>
      </Group>
      {panel==='role'
        ? <SelectedPreview step={step} decisions={decisions} id={role} zoom={zoom} scheme={scheme} orientation={orientation}
            placement={placement} mode={mode ?? snapshot.mode} onModeChange={setMode}/>
        : <GroupPreview device={step.device} zoom={zoom} decisions={decisions} ctx={step.ctx} roles={step.roles}
            selected={role} width={step.device.w} viewportWidth={viewport.width} viewportHeight={viewport.height}
            landscape={viewport.landscape} scheme={scheme}/>}
    </div>
  );
}
