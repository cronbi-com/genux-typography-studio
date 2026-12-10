import { useEffect, useRef, useState } from 'react';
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
const publisherKey = 'genux-preview-publisher';

function readPublisherChannel() {
  try {
    return sessionStorage.getItem(publisherKey);
  } catch {
    return null;
  }
}

export function usePreviewTabs(snapshot: PreviewSnapshot, ready: boolean) {
  const [channelName, setChannelName] = useState(readPublisherChannel);
  const channel = useRef<BroadcastChannel>(null);
  const viewers = useRef(new Set<string>());
  const latest = useRef(snapshot);
  latest.current = snapshot;

  useEffect(() => {
    if (!channelName || !ready) return;
    const connection = new BroadcastChannel(channelName);
    channel.current = connection;
    connection.onmessage = ({data}) => {
      if (typeof data?.viewer !== 'string') return;
      if (data.type === 'subscribe') {
        viewers.current.add(data.viewer);
        connection.postMessage(latest.current);
      } else if (data.type === 'unsubscribe') {
        viewers.current.delete(data.viewer);
      }
    };
    // A new editor document must reconnect previews that are already open.
    connection.postMessage('publisher-ready');
    return () => {
      connection.close();
      channel.current = null;
      viewers.current.clear();
    };
  }, [channelName, ready]);

  useEffect(() => {
    if (viewers.current.size) channel.current?.postMessage(snapshot);
  }, [snapshot]);

  return (panel: PreviewPanel) => {
    const tab = window.open('about:blank', '_blank');
    if (!tab) return false;
    try {
      const url = new URL(import.meta.env.BASE_URL, window.location.origin);
      url.searchParams.set('preview', panel);
      const name = channelName ?? `genux-preview-${crypto.randomUUID()}`;
      tab.sessionStorage.removeItem(publisherKey);
      tab.sessionStorage.setItem(snapshotKey, JSON.stringify({snapshot, channel:name}));
      sessionStorage.setItem(publisherKey, name);
      setChannelName(name);
      tab.opener = null;
      tab.location.replace(url);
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
