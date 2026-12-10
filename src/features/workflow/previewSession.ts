import { useEffect, useRef } from 'react';
import type { Decisions, Theme } from '../../core';
import type { Orientation } from './orientation';

export type PreviewPanel = 'role' | 'group';

export interface PreviewSnapshot {
  decisions: Decisions;
  stepKey: string;
  role: string;
  scheme: Theme;
  orientation: Orientation;
  placement: string;
  mode: string;
}

const snapshotKey = 'genux-preview-snapshot';

export function usePreviewTabs(snapshot: PreviewSnapshot) {
  const channel = useRef<BroadcastChannel>(null);
  const tabs = useRef<Window[]>([]);
  const latest = useRef(snapshot);
  latest.current = snapshot;

  useEffect(() => {
    tabs.current = tabs.current.filter(tab => !tab.closed);
    if (!tabs.current.length) {
      channel.current?.close();
      channel.current = null;
    }
    channel.current?.postMessage(snapshot);
  }, [snapshot]);
  useEffect(() => () => {
    channel.current?.close();
    channel.current = null;
  }, []);

  return (panel: PreviewPanel) => {
    const tab = window.open('about:blank', '_blank');
    if (!tab) return false;
    try {
      const url = new URL(import.meta.env.BASE_URL, window.location.origin);
      url.searchParams.set('preview', panel);
      if (!channel.current) {
        const connection = new BroadcastChannel(`genux-preview-${crypto.randomUUID()}`);
        connection.onmessage = event => {
          if (event.data === 'request') connection.postMessage(latest.current);
        };
        channel.current = connection;
      }
      tab.sessionStorage.setItem(snapshotKey, JSON.stringify({snapshot, channel:channel.current.name}));
      tab.opener = null;
      tab.location.replace(url);
      tabs.current.push(tab);
      return true;
    } catch {
      tab.close();
      return false;
    }
  };
}

export function readPreviewSnapshot(): {snapshot: PreviewSnapshot; channel: string} | null {
  try {
    return JSON.parse(sessionStorage.getItem(snapshotKey) ?? 'null');
  } catch {
    return null;
  }
}
