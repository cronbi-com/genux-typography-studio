import { SegmentedControl } from '@mantine/core';
import { lazy, Suspense, type ReactNode } from 'react';
import { resolveAt, type Decisions, type Theme } from '../../core';
import { DeviceStage } from '../canvas/DeviceStage';
import { canvasVars } from '../canvas/canvasVars';
import { DeviceLineTests } from './DeviceLineTests';
import type { FlowStep } from './model';
import { orientedViewport, type Orientation } from './orientation';
import classes from './Workflow.module.scss';

const Examples = lazy(() => import('./Examples').then(module => ({default:module.Examples})));
export const previewPlacements = [{value:'page',label:'Sayfa'},{value:'card',label:'Bileşen / kart'},{value:'row',label:'Detay satırı'}];
export const previewModes = [{value:'content',label:'İçerik'},{value:'tests',label:'Satır testleri'}];

export function SelectedPreview({step, decisions, id, scheme, orientation, placement, mode, onModeChange, zoom, action, framed=true}: {
  step: FlowStep;
  decisions: Decisions;
  id: string;
  scheme: Theme;
  orientation: Orientation;
  placement: string;
  mode: string;
  onModeChange?: (mode: string) => void;
  zoom: 'fit' | 'actual';
  action?: ReactNode;
  framed?: boolean;
}) {
  const viewport = orientedViewport(step.device, orientation);
  const width = step.device.w;
  const settings = decisions.contexts[step.ctx].settings;
  const values = resolveAt(decisions, step.ctx, id, width);
  const content = (
    <div className={classes.previewScreen} style={canvasVars(scheme)} data-theme={scheme}>
      {onModeChange && <div className={classes.screenToolbar}>
        <SegmentedControl className={classes.screenMode} fullWidth aria-label="Seçili ekran görünümü" value={mode}
          onChange={onModeChange} data={previewModes}/>
      </div>}
      {mode==='content'
        ? <Suspense fallback={<p>Örnek yükleniyor…</p>}><Examples decisions={decisions} ctx={step.ctx} id={id} width={width} scheme={scheme} placement={placement}/></Suspense>
        : <><DeviceLineTests id={id} r={values} settings={settings} width={width} scheme={scheme} variant="compact"/>
            <DeviceLineTests id={id} r={values} settings={settings} width={width} scheme={scheme} variant="matrix"/></>}
    </div>
  );
  return (
    <section aria-label="Ekran 1 · Seçili element">
      {action}
      {framed ? (
        <div className={classes.deviceStage}>
          <DeviceStage device={step.device} width={viewport.width} height={viewport.height} theme={scheme} zoom={zoom}
            landscape={viewport.landscape} label={step.family==='tv'?'TV · mantıksal CSS genişliği':undefined}>
            {content}
          </DeviceStage>
        </div>
      ) : (
        <div className={classes.directViewport}>
          <div className={classes.directPreview} style={{...canvasVars(scheme),width:viewport.width,minHeight:viewport.height}}>
            {content}
          </div>
        </div>
      )}
    </section>
  );
}
